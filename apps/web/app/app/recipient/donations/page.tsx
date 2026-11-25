import type { Metadata } from "next";
import { PageHeader } from "@/components/common/layout";
import { DonationList, OfferList, TabLinks } from "@/components/features/donations/lists";
import { requireOrgKind } from "@/lib/auth/guards";
import { listDonations, listOffers } from "@/services/donations";

export const metadata: Metadata = { title: "Donations & pickups" };

export default async function RecipientDonationsPage(props: PageProps<"/app/recipient/donations">) {
  const ctx = await requireOrgKind("recipient");
  const sp = await props.searchParams;
  const tab = typeof sp.tab === "string" ? sp.tab : "offers";
  const tz = ctx.organization.timezone;
  const [offers, active, completed, cancelled] = await Promise.all([
    listOffers(ctx, { status: "all", limit: 200 }),
    listDonations(ctx, { status: "active" }),
    listDonations(ctx, { status: "completed", limit: 100 }),
    listDonations(ctx, { status: "cancelled", limit: 100 }),
  ]);
  const incoming = offers.filter((o) => o.direction === "offer" && o.status === "pending");
  const requests = offers.filter((o) => o.direction === "request");
  const history = offers.filter((o) => o.direction === "offer" && o.status !== "pending");

  return (
    <>
      <PageHeader title="Donations & pickups" description="Offers from businesses, your requests, pickups to collect and food you have received." />
      <TabLinks
        base="/app/recipient/donations"
        active={tab}
        tabs={[
          { key: "offers", label: "Offers for you", count: incoming.length },
          { key: "requests", label: "Your requests", count: requests.filter((r) => r.status === "pending").length },
          { key: "active", label: "Pickups", count: active.length },
          { key: "completed", label: "Received" },
          { key: "cancelled", label: "Cancelled" },
        ]}
      />
      {tab === "offers" && (
        <div className="flex flex-col gap-6">
          <OfferList offers={incoming} viewer="recipient" timezone={tz} emptyTitle="No offers are waiting for you." />
          {history.length > 0 && (
            <div>
              <h2 className="mb-2 text-sm font-semibold text-ink">Earlier offers</h2>
              <OfferList offers={history.slice(0, 30)} viewer="recipient" timezone={tz} emptyTitle="" />
            </div>
          )}
        </div>
      )}
      {tab === "requests" && <OfferList offers={requests} viewer="recipient" timezone={tz} emptyTitle="You haven't requested any food yet." />}
      {tab === "active" && <DonationList donations={active} viewer="recipient" timezone={tz} emptyTitle="No pickups in progress." />}
      {tab === "completed" && <DonationList donations={completed} viewer="recipient" timezone={tz} emptyTitle="No food received yet." />}
      {tab === "cancelled" && <DonationList donations={cancelled} viewer="recipient" timezone={tz} emptyTitle="No cancelled donations." />}
    </>
  );
}
