import Link from "next/link";
import { AuthForm } from "@/features/auth/auth-form";
import { requestPasswordReset } from "@/lib/auth/actions";

export default function ForgotPasswordPage() {
  return <main id="main-content" className="auth-page"><section className="auth-card">
    <h1>Recover your account</h1>
    <p>Enter your account email. A recovery link will be sent if the account exists.</p>
    <AuthForm action={requestPasswordReset} mode="forgot" />
    <Link href="/login">Back to sign in</Link>
  </section></main>;
}
