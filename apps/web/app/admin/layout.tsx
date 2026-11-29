import { after } from "next/server";
import { AppShell } from "@/components/app/shell";
import { requireAdmin } from "@/lib/auth/guards";
import { maybeRunMaintenance } from "@/services/maintenance";

/** Administrator area. Access is verified on the server for every request. */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const ctx = await requireAdmin();
  after(() => maybeRunMaintenance());
  return (
    <AppShell variant="admin" user={{ name: ctx.profile.fullName ?? "", email: ctx.profile.email, isAdmin: true }} org={null}>
      {children}
    </AppShell>
  );
}
