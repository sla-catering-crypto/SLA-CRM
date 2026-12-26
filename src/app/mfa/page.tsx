import { redirect } from "next/navigation";
import { MfaSetup } from "@/features/auth/mfa-setup";
import { requireOwner } from "@/lib/auth/owner";

export default async function MfaPage() {
  const { supabase } = await requireOwner({ mfa: false });
  const { data: assurance } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance?.currentLevel === "aal2") redirect("/");
  const { data: factors } = await supabase.auth.mfa.listFactors();
  return <main id="main-content" className="auth-page"><section className="auth-card">
    <h1>Verify your account</h1>
    <p>An authenticator code is required before entering the workspace.</p>
    <MfaSetup hasVerifiedFactor={Boolean(factors?.totp.some((factor) => factor.status === "verified"))} />
  </section></main>;
}
