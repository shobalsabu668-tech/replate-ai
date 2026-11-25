import { AppShell } from "@/components/app/shell";
import { requireAdmin } from "@/lib/auth/guards";

/** Administrator area. Access is verified on the server for every request. */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const ctx = await requireAdmin();
  return (
    <AppShell variant="admin" user={{ name: ctx.profile.fullName ?? "", email: ctx.profile.email, isAdmin: true }} org={null}>
      {children}
    </AppShell>
  );
}
