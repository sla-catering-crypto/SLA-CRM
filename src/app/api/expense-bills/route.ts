import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSameOriginRequest, readBoundedFormData } from "@/lib/security/request-boundaries";

export const runtime = "nodejs";
const MAX_FILE_SIZE = 10 * 1024 * 1024;

function detectedType(bytes: Uint8Array): { mime: string; extension: string } | null {
  if (bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return { mime: "image/png", extension: "png" };
  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return { mime: "image/jpeg", extension: "jpg" };
  if (bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return { mime: "image/webp", extension: "webp" };
  if (bytes.length >= 5 && new TextDecoder("ascii").decode(bytes.slice(0, 5)) === "%PDF-") return { mime: "application/pdf", extension: "pdf" };
  return null;
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ ok: false, message: "This upload must come from the SLA CRM application." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ ok: false, message: "Sign in to upload a bill." }, { status: 401 });
  const { data: profile, error: profileError } = await supabase.from("profiles").select("id,role_code,active").eq("id", auth.user.id).maybeSingle();
  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (profileError || !profile?.active || profile.role_code !== "super_admin" || assuranceError || assurance?.currentLevel !== "aal2") {
    return NextResponse.json({ ok: false, message: "An active Super Admin MFA session is required." }, { status: 403 });
  }
  const form = await readBoundedFormData(request, MAX_FILE_SIZE + 64 * 1024);
  if (!form.ok) return NextResponse.json({ ok: false, message: form.reason === "too_large" ? "Each bill must be no larger than 10 MB." : "Choose a valid bill file." }, { status: form.reason === "too_large" ? 413 : 400, headers: { "Cache-Control": "no-store" } });
  const file = form.value.get("file");
  const expenseId = form.value.get("expenseId");
  const replaceId = form.value.get("replaceId");
  if (!(file instanceof File) || typeof expenseId !== "string" || !/^[0-9a-f-]{36}$/i.test(expenseId)) {
    return NextResponse.json({ ok: false, message: "Choose a bill and an existing expense." }, { status: 400 });
  }
  if (file.size < 1 || file.size > MAX_FILE_SIZE) return NextResponse.json({ ok: false, message: "Each bill must be between one byte and 10 MB." }, { status: 413 });
  if (typeof replaceId === "string" && replaceId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(replaceId)) {
    return NextResponse.json({ ok: false, message: "Choose a valid existing bill revision to replace." }, { status: 400 });
  }
  if (typeof replaceId === "string" && replaceId) {
    const { data: allowed, error: permissionError } = await supabase.rpc("has_permission", { p_permission_code: "attachments.replace" });
    if (permissionError || allowed !== true) return NextResponse.json({ ok: false, message: "Super Admin attachment replacement permission is required." }, { status: 403 });
  }
  const { data: existing, error: expenseError } = await supabase.from("expenses").select("id").eq("id", expenseId).maybeSingle();
  if (expenseError || !existing) return NextResponse.json({ ok: false, message: "The expense is unavailable." }, { status: 404 });
  const { count, error: countError } = await supabase.from("expense_attachments").select("id", { count: "exact", head: true }).eq("expense_id", expenseId);
  if (countError || ((count ?? 0) >= 5 && !replaceId)) return NextResponse.json({ ok: false, message: "This expense already has five bills or attachment access is unavailable." }, { status: 409 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectedType(bytes);
  if (!detected || detected.mime !== file.type) return NextResponse.json({ ok: false, message: "The file content does not match an allowed JPEG, PNG, WebP or PDF type." }, { status: 415 });
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const { data: duplicate, error: duplicateError } = await supabase.from("expense_attachments").select("id,object_path").eq("expense_id", expenseId).eq("content_sha256", sha256).maybeSingle();
  if (!duplicateError && duplicate) return NextResponse.json({ ok: true, path: duplicate.object_path, attachmentId: duplicate.id, sha256, duplicate: true });
  const path = `${auth.user.id}/${expenseId}/${randomUUID()}.${detected.extension}`;
  const { error: uploadError } = await supabase.storage.from("sla-private-bills").upload(path, bytes, { contentType: detected.mime, upsert: false });
  if (uploadError) return NextResponse.json({ ok: false, message: "Private bill upload failed. Verify the Phase 5 Storage policy." }, { status: 503 });
  const metadata = { expenseId, path, name: file.name, mime: detected.mime, size: file.size, sha256 };
  const requestHash = createHash("sha256").update(JSON.stringify(metadata)).digest("hex");
  const { data, error } = await supabase.rpc("register_expense_attachment", {
    p_expense_id: expenseId, p_object_path: path, p_original_name: file.name, p_mime_type: detected.mime,
    p_byte_size: file.size, p_sha256: sha256, p_replaces: typeof replaceId === "string" && replaceId ? replaceId : null, p_request_key: randomUUID(), p_request_hash: requestHash,
  });
  if (error || !data?.attachment_id) {
    await supabase.storage.from("sla-private-bills").remove([path]);
    return NextResponse.json({ ok: false, message: error?.message?.includes("locked") ? "Bill uploads are locked until hosted Phase 3.14 and Phase 4 acceptance pass." : "The bill could not be attached to this expense." }, { status: 409 });
  }
  return NextResponse.json({ ok: true, path, attachmentId: data.attachment_id, sha256 }, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
