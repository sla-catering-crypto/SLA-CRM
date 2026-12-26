import { redirect } from "next/navigation";
import { AuthForm } from "@/features/auth/auth-form";
import { updatePassword } from "@/lib/auth/actions";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function ResetPasswordPage() {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/forgot-password");
  return <main id="main-content" className="auth-page"><section className="auth-card">
    <h1>Set a new password</h1>
    <p>Choose at least 12 characters. You will sign in again afterward.</p>
    <AuthForm action={updatePassword} mode="reset" />
  </section></main>;
}
