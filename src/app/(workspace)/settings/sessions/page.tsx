import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { SessionControls } from "@/features/users/session-controls";
import { requireActiveProfile } from "@/lib/auth/owner";

export default async function SessionsPage() {
  const { supabase, user, profile } = await requireActiveProfile();
  const { data: session } = await supabase.auth.getSession();
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return <PageContainer className="user-management-page"><div className="content-column">
    <PageHeader title="Session security" current="Sessions" description="Review this browser's authenticated session and revoke other sessions for your account." />
    <section className="form-section"><div className="form-section__heading"><h2>Current browser session</h2></div>
      <dl className="user-profile-details"><div><dt>Signed in as</dt><dd>{profile.display_name} · {user.email}</dd></div><div><dt>Authentication assurance</dt><dd>{assurance?.currentLevel ?? "Unavailable"}</dd></div><div><dt>Session expires</dt><dd>{session?.session?.expires_at ? new Date(session.session.expires_at * 1000).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "Unavailable"}</dd></div></dl>
    </section>
    <section className="form-section"><div className="form-section__heading"><h2>Other sessions</h2></div>
      {assurance?.currentLevel !== "aal2" ? <InlineNotification kind="warning" lowContrast hideCloseButton title="MFA verification required" subtitle="Reauthenticate with an authenticator factor before signing out other sessions." /> : <SessionControls />}
    </section>
  </div></PageContainer>;
}
