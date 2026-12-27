import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return NextResponse.json({ message: "Sign in to view this bill." }, { status: 401 });
  const { data: profile, error: profileError } = await supabase.from("profiles").select("id,role_code,active").eq("id", auth.user.id).maybeSingle();
  const { data: assurance, error: assuranceError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (profileError || !profile?.active || profile.role_code !== "super_admin" || assuranceError || assurance?.currentLevel !== "aal2") return NextResponse.json({ message: "An active Super Admin MFA session is required." }, { status: 403 });
  const { data: attachment, error } = await supabase.from("expense_attachments").select("bucket_id,object_path,original_name,mime_type").eq("id", id).maybeSingle();
  if (error || !attachment) return NextResponse.json({ message: "Bill not found." }, { status: 404 });
  const download = new URL(_request.url).searchParams.get("download") === "1";
  const { data: signed, error: signedError } = await supabase.storage.from(attachment.bucket_id).createSignedUrl(attachment.object_path, 60, { download: download ? attachment.original_name : false });
  if (signedError || !signed?.signedUrl) return NextResponse.json({ message: "Bill preview could not be created." }, { status: 503 });
  const response = NextResponse.redirect(signed.signedUrl, { status: 302 });
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
