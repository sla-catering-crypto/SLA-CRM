import Link from "next/link";
import { redirect } from "next/navigation";
import { InlineNotification } from "@carbon/react";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function AcceptInvitationPage({ searchParams }: Readonly<{ searchParams: Promise<{ invitation?: string }> }>) {
  const { invitation } = await searchParams;
  if (!invitation || !uuidPattern.test(invitation)) redirect("/login?error=invitation");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user?.email) redirect("/login?error=invitation");
  return <main id="main-content" className="auth-page"><section className="auth-card">
    <p className="auth-eyebrow">Sri Lakshmi Ammavari Catering Services</p><h1>Accept your invitation</h1>
    <p>Signed in as <strong>{data.user.email}</strong>. Set a password to activate the invited profile.</p>
    <InlineNotification kind="info" lowContrast hideCloseButton title="The invitation is identity-bound" subtitle="Your profile activates only when Supabase Auth confirms the same invited email and the database invitation is still pending." />
    <Link className="cds--btn cds--btn--primary" href={`/auth/setup-password?invitation=${encodeURIComponent(invitation)}`}>Continue to password setup</Link>
  </section></main>;
}
