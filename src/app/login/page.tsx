import Link from "next/link";
import { AuthForm } from "@/features/auth/auth-form";
import { login } from "@/lib/auth/actions";

export default function LoginPage() {
  return <main id="main-content" className="auth-page"><section className="auth-card">
    <p className="auth-eyebrow">Sri Lakshmi Ammavari Catering Services</p>
    <h1>SLA CRM sign in</h1>
    <p>Sign in with an account invited by the Super Admin.</p>
    <AuthForm action={login} mode="login" />
    <Link href="/forgot-password">Forgot password?</Link>
  </section></main>;
}
