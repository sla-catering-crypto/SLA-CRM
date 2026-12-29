import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.redirect(new URL("/login?error=recovery", request.url));
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL("/login?error=recovery", request.url));
  const next = request.nextUrl.searchParams.get("next");
  const invitationId = request.nextUrl.searchParams.get("invitation");
  const invitationUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const destination = next === "reset-password"
    ? "/reset-password"
    : next === "accept-invitation" && invitationId && invitationUuid.test(invitationId)
      ? `/auth/accept-invitation?invitation=${encodeURIComponent(invitationId)}`
      : "/mfa";
  return NextResponse.redirect(new URL(destination, request.url));
}
