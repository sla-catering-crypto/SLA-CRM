import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { InvitationSetupForm } from "@/features/auth/invitation-setup-form";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function SetupPasswordPage({ searchParams }: Readonly<{ searchParams: Promise<{ invitation?: string }> }>) {
  const { invitation } = await searchParams;
  if (!invitation || !uuidPattern.test(invitation)) redirect("/login?error=invitation");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.email) redirect("/login?error=invitation");
  return <main id="main-content" className="auth-page"><section className="auth-card">
    <p className="auth-eyebrow">Sri Lakshmi Ammavari Catering Services</p><h1>Set your password</h1>
    <p>Choose a password with at least 12 characters. The administrator cannot view or set it for you.</p>
    <InvitationSetupForm invitationId={invitation} />
  </section></main>;
}
