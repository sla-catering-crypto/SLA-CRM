import Link from "next/link";

export default function NotFound() {
  return (
    <main className="app-error-page" role="main">
      <h1>Page not found</h1>
      <p>The requested SLA CRM page does not exist or is no longer available.</p>
      <Link href="/" className="cds--btn cds--btn--primary">Go to dashboard</Link>
    </main>
  );
}
