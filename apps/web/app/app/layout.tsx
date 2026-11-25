import { after } from "next/server";
import { OrgBanner } from "@/components/app/org-banner";
import { AppShell } from "@/components/app/shell";
import { requireOrganization } from "@/lib/auth/guards";
import { maybeRunMaintenance } from "@/services/maintenance";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const ctx = await requireOrganization("/app");
  // Lazily expire stale listings/offers after the response is sent.
  after(() => maybeRunMaintenance());
  return (
    <AppShell
      variant={ctx.organization.kind}
      user={{ name: ctx.profile.fullName ?? "", email: ctx.profile.email, isAdmin: ctx.profile.isPlatformAdmin }}
      org={{ name: ctx.organization.name, kind: ctx.organization.kind, status: ctx.organization.status, isDemo: ctx.organization.isDemo }}
      banner={<OrgBanner org={ctx.organization} />}
    >
      {children}
    </AppShell>
  );
}
