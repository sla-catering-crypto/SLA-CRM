import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isSameOriginRequest, readBoundedFormData } from "@/lib/security/request-boundaries";

export const runtime = "nodejs";

function imageExtension(type: string, bytes: Uint8Array): "png" | "jpg" | "webp" | null {
  if (type === "image/png" && bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return "png";
  if (type === "image/jpeg" && bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpg";
  if (type === "image/webp" && bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP") return "webp";
  return null;
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ ok: false, message: "This upload must come from the SLA CRM application." }, { status: 403, headers: { "Cache-Control": "no-store" } });
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ ok: false, message: "Sign in to upload a payment image." }, { status: 401 });
  const { data: profile, error: profileError } = await supabase.from("profiles").select("id, role_code, active").eq("id", auth.user.id).maybeSingle();
  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (profileError || !profile?.active || profile.role_code !== "super_admin" || assuranceError || assurance?.currentLevel !== "aal2") {
    return NextResponse.json({ ok: false, message: "An active Super Admin MFA session is required." }, { status: 403 });
  }

  const form = await readBoundedFormData(request, 5 * 1024 * 1024 + 64 * 1024);
  if (!form.ok) return NextResponse.json({ ok: false, message: form.reason === "too_large" ? "Images must be no larger than 5 MB." : "Choose a valid image file." }, { status: form.reason === "too_large" ? 413 : 400, headers: { "Cache-Control": "no-store" } });
  const file = form.value.get("file");
  const kind = form.value.get("kind");
  if (!(file instanceof File) || (kind !== "upi" && kind !== "proofs")) {
    return NextResponse.json({ ok: false, message: "Choose a valid QR or payment proof image." }, { status: 400 });
  }
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ ok: false, message: "Images must be no larger than 5 MB." }, { status: 413 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const extension = imageExtension(file.type, bytes);
  if (!extension) return NextResponse.json({ ok: false, message: "Use a genuine PNG, JPEG or WebP image." }, { status: 415 });
  const path = `${auth.user.id}/${kind}/${randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from("payment-artifacts").upload(path, bytes, { contentType: file.type, upsert: false });
  if (error) return NextResponse.json({ ok: false, message: "Private image upload failed. Check Storage migration and try again." }, { status: 503 });
  return NextResponse.json({ ok: true, path }, { headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
