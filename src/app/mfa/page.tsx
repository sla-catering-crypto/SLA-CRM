import { redirect } from "next/navigation";
import { MfaSetup } from "@/features/auth/mfa-setup";
import { requireActiveProfile } from "@/lib/auth/owner";

export default async function MfaPage() {
  const { supabase } = await requireActiveProfile();
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel === "aal2") redirect("/");
  const { data: factors } = await supabase.auth.mfa.listFactors();
  return <main id="main-content" className="auth-page"><section className="auth-card">
    <h1>Verify your account</h1>
    <p>Set up an authenticator app to protect account and security changes. The Super Admin must complete MFA before entering the workspace.</p>
    <MfaSetup hasVerifiedFactor={Boolean(factors?.totp.some((factor) => factor.status === "verified"))} />
  </section></main>;
}
