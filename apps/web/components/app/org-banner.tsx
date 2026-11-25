import Link from "next/link";
import { Ban, Clock, FlaskConical } from "lucide-react";
import type { OrganizationSummary } from "@/lib/auth";

/** Verification and demo-data banners shown across the application. */
export function OrgBanner({ org }: { org: OrganizationSummary }) {
  return (
    <>
      {org.status === "pending" && (
        <div className="border-b border-warning/20 bg-warning-50">
          <div className="mx-auto flex max-w-7xl items-start gap-3 px-4 py-2.5 text-sm text-ink sm:px-6 lg:px-8">
            <Clock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
            <p>
              <strong>Pending verification.</strong>{" "}
              {org.kind === "business"
                ? "You can prepare listings, record waste, upload demand data and run forecasts. Publishing food and sending offers unlock once an administrator verifies your organization."
                : "You can set up your receiving capabilities now. Browsing and requesting food unlock once an administrator verifies your organization."}
            </p>
          </div>
        </div>
      )}
      {(org.status === "rejected" || org.status === "suspended") && (
        <div className="border-b border-danger/20 bg-danger-50">
          <div className="mx-auto flex max-w-7xl items-start gap-3 px-4 py-2.5 text-sm text-ink sm:px-6 lg:px-8">
            <Ban className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />
            <p>
              <strong>{org.status === "suspended" ? "Organization suspended." : "Verification not approved."}</strong>{" "}
              {org.statusReason ? `Reason: ${org.statusReason} ` : ""}
              You can view your records but cannot exchange food. <Link href="/app/settings" className="font-medium underline">Contact the platform team</Link> by reporting an issue.
            </p>
          </div>
        </div>
      )}
      {org.isDemo && (
        <div className="border-b border-line bg-lime-50">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2 text-xs text-forest sm:px-6 lg:px-8">
            <FlaskConical className="size-3.5 shrink-0" aria-hidden />
            <p>Demo organization. Every listing, donation, forecast and figure shown here is synthetic demonstration data — not real activity.</p>
          </div>
        </div>
      )}
    </>
  );
}
