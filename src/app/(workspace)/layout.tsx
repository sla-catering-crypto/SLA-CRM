import { AppShell } from "@/components/app-shell";
import { requireOwner } from "@/lib/auth/owner";
import { redirect } from "next/navigation";

export default async function WorkspaceLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) redirect("/login");
  const { profile } = await requireOwner();
  return <AppShell identityKey={profile.id} displayName={profile.display_name}>{children}</AppShell>;
}
