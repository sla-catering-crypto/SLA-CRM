import { logout } from "@/lib/auth/actions";

export default function AccessDeniedPage() {
  return <main id="main-content" className="auth-page"><section className="auth-card">
    <h1>Access unavailable</h1>
    <p>Your account does not have an active owner profile. Contact the administrator.</p>
    <form action={logout}><button type="submit" className="cds--btn cds--btn--primary">Sign out</button></form>
  </section></main>;
}
