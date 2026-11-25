import type { Metadata } from "next";
import { PageHeader } from "@/components/common/layout";
import { DonationList, OfferList, TabLinks } from "@/components/features/donations/lists";
import { requireOrgKind } from "@/lib/auth/guards";
import { listDonations, listOffers } from "@/services/donations";

export const metadata: Metadata = { title: "Donations" };

export default async function BusinessDonationsPage(props: PageProps<"/app/business/donations">) {
  const ctx = await requireOrgKind("business");
  const sp = await props.searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "requests";
  const tz = ctx.organization.timezone;
  const [offers, active, completed, cancelled] = await Promise.all([
    listOffers(ctx, { status: "all", limit: 200 }),
    listDonations(ctx, { status: "active" }),
    listDonations(ctx, { status: "completed", limit: 100 }),
    listDonations(ctx, { status: "cancelled", limit: 100 }),
  ]);
  const requests = offers.filter((o) => o.direction === "request" && o.status === "pending");
  const sent = offers.filter((o) => o.direction === "offer");
  const history = offers.filter((o) => o.direction === "request" && o.status !== "pending");

  return (
    <>
      <PageHeader title="Donations" description="Requests from recipients, offers you have sent, and every donation from acceptance to verified handover." />
      <TabLinks
        base="/app/business/donations"
        active={tab}
        tabs={[
          { key: "requests", label: "Requests to review", count: requests.length },
          { key: "offers", label: "Offers sent", count: sent.filter((o) => o.status === "pending").length },
          { key: "active", label: "In progress", count: active.length },
          { key: "completed", label: "Completed" },
          { key: "cancelled", label: "Cancelled" },
        ]}
      />
      {tab === "requests" && (
        <div className="flex flex-col gap-6">
          <OfferList offers={requests} viewer="business" timezone={tz} emptyTitle="No requests are waiting for your response." />
          {history.length > 0 && (
            <div>
              <h2 className="mb-2 text-sm font-semibold text-ink">Earlier requests</h2>
              <OfferList offers={history.slice(0, 30)} viewer="business" timezone={tz} emptyTitle="" />
            </div>
          )}
        </div>
      )}
      {tab === "offers" && <OfferList offers={sent} viewer="business" timezone={tz} emptyTitle="You haven't sent any offers yet. Open a listing to see recommended recipients." />}
      {tab === "active" && <DonationList donations={active} viewer="business" timezone={tz} emptyTitle="No donations in progress." />}
      {tab === "completed" && <DonationList donations={completed} viewer="business" timezone={tz} emptyTitle="No completed donations yet." />}
      {tab === "cancelled" && <DonationList donations={cancelled} viewer="business" timezone={tz} emptyTitle="No cancelled donations." />}
    </>
  );
}
