import "server-only";
import type { OrgContext } from "@/lib/auth/guards";
import { withUser } from "@/lib/db";
import { addDays, localDateString, localInputToUtc } from "@/lib/domain/time";
import { forecastForDate } from "./forecasting";
import { rankListingsForMe } from "./matching";

export interface ActivityItem {
  kind: "listing" | "offer" | "donation" | "event";
  title: string;
  detail: string;
  at: Date;
  href: string;
}

const sumKg = `coalesce(sum(case unit when 'kg' then quantity when 'g' then quantity / 1000.0 end), 0)::float8`;
const sumPortions = `coalesce(sum(case when unit = 'portions' then quantity end), 0)::float8`;

export async function businessOverview(ctx: OrgContext) {
  const org = ctx.organization.id;
  const tz = ctx.organization.timezone;
  const today = localDateString(new Date(), tz);
  const todayStart = localInputToUtc(`${today}T00:00`, tz);
  const monthStart = localInputToUtc(`${today.slice(0, 8)}01T00:00`, tz);
  const weekAgo = addDays(today, -6);
  const tomorrow = addDays(today, 1);

  const data = await withUser(ctx.user.id, async (tx) => {
    const [[listedToday], [redistributedMonth], [outstanding], [waste7d], deadlines, openListings, activity] = await Promise.all([
      tx.unsafe<{ kg: number; portions: number; count: number }[]>(
        `select ${sumKg} as kg, ${sumPortions} as portions, count(*)::int as count from public.food_listings
         where organization_id = $1 and published_at >= $2`, [org, todayStart] as never[]),
      tx<{ kg: number; portions: number; count: number }[]>`
        select coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions, count(*)::int as count
        from public.impact_records where business_organization_id = ${org} and verified_at >= ${monthStart}`,
      tx.unsafe<{ kg: number; portions: number; count: number }[]>(
        `select ${sumKg} as kg, ${sumPortions} as portions, count(*)::int as count from public.donations
         where business_organization_id = $1 and status in ('accepted', 'pickup_scheduled', 'handover_pending')`, [org] as never[]),
      tx<{ kg: number; portions: number; count: number }[]>`
        select coalesce(sum(case unit when 'kg' then quantity_discarded when 'g' then quantity_discarded / 1000.0 end), 0)::float8 as kg,
               coalesce(sum(case when unit = 'portions' then quantity_discarded end), 0)::float8 as portions, count(*)::int as count
        from public.waste_logs where organization_id = ${org} and logged_on between ${weekAgo} and ${today}`,
      tx<{ id: string; kind: string; title: string; status: string; deadline: Date; href: string }[]>`
        select l.id, 'listing' as kind, l.title, l.status, l.collection_deadline as deadline, '/app/business/surplus/' || l.id as href
        from public.food_listings l
        where l.organization_id = ${org} and l.status in ('available', 'reserved')
          and l.collection_deadline > now() and l.collection_deadline <= now() + interval '24 hours'
        union all
        select d.id, 'donation', l.title, d.status, l.collection_deadline, '/app/donations/' || d.id
        from public.donations d join public.food_listings l on l.id = d.listing_id
        where d.business_organization_id = ${org} and d.status in ('accepted', 'pickup_scheduled')
          and l.collection_deadline <= now() + interval '24 hours'
        order by deadline limit 8`,
      tx<{ count: number }[]>`
        select count(*)::int as count from public.food_listings
        where organization_id = ${org} and status in ('available', 'reserved') and collection_deadline > now()`,
      tx<ActivityItem[]>`
        (select 'listing' as kind, l.title, 'Status: ' || replace(h.to_status, '_', ' ') as detail, h.created_at as at,
                '/app/business/surplus/' || l.id as href
         from public.listing_status_history h join public.food_listings l on l.id = h.listing_id
         where l.organization_id = ${org} order by h.created_at desc limit 8)
        union all
        (select 'offer', l.title,
                case o.direction when 'request' then r.name || ' requested ' else 'Offer to ' || r.name || ' — ' end || o.status,
                coalesce(o.responded_at, o.created_at), '/app/business/surplus/' || l.id
         from public.donation_offers o join public.food_listings l on l.id = o.listing_id
         join public.organization_names r on r.id = o.recipient_organization_id
         where o.business_organization_id = ${org} order by coalesce(o.responded_at, o.created_at) desc limit 8)
        union all
        (select 'event', l.title, replace(e.event_type, '_', ' ') || ' · ' || coalesce(org.name, ''), e.created_at, '/app/donations/' || d.id
         from public.pickup_events e join public.donations d on d.id = e.donation_id
         join public.food_listings l on l.id = d.listing_id
         left join public.organization_names org on org.id = e.actor_organization_id
         where d.business_organization_id = ${org} order by e.created_at desc limit 8)
        order by at desc limit 10`,
    ]);
    return { listedToday, redistributedMonth, outstanding, waste7d, deadlines, openListings: openListings[0].count, activity };
  });

  const tomorrowForecast = await forecastForDate(ctx, tomorrow);
  return { ...data, tomorrow, tomorrowForecast };
}

export async function recipientOverview(ctx: OrgContext) {
  const org = ctx.organization.id;
  const tz = ctx.organization.timezone;
  const today = localDateString(new Date(), tz);
  const monthStart = localInputToUtc(`${today.slice(0, 8)}01T00:00`, tz);
  const [matches, data] = await Promise.all([
    rankListingsForMe(ctx, { compatibility: "eligible" }),
    withUser(ctx.user.id, async (tx) => {
      const [pendingOffers, upcoming, [completed], [receivedMonth]] = await Promise.all([
        tx<{ id: string; listingId: string; listingTitle: string; businessName: string; quantity: number; unit: string; expiresAt: Date; matchScore: number | null }[]>`
          select o.id, o.listing_id, l.title as listing_title, b.name as business_name, o.quantity, o.unit, o.expires_at, o.match_score
          from public.donation_offers o join public.food_listings l on l.id = o.listing_id
          join public.organization_names b on b.id = o.business_organization_id
          where o.recipient_organization_id = ${org} and o.status = 'pending' and o.direction = 'offer' and o.expires_at > now()
          order by o.expires_at limit 6`,
        tx<{ id: string; listingTitle: string; businessName: string; status: string; scheduledPickupAt: Date | null; deadline: Date; quantity: number; unit: string }[]>`
          select d.id, l.title as listing_title, b.name as business_name, d.status, d.scheduled_pickup_at,
                 l.collection_deadline as deadline, d.quantity, d.unit
          from public.donations d join public.food_listings l on l.id = d.listing_id
          join public.organization_names b on b.id = d.business_organization_id
          where d.recipient_organization_id = ${org} and d.status in ('accepted', 'pickup_scheduled', 'handover_pending')
          order by coalesce(d.scheduled_pickup_at, l.collection_deadline) limit 6`,
        tx<{ count: number }[]>`select count(*)::int as count from public.donations where recipient_organization_id = ${org} and status = 'completed'`,
        tx<{ kg: number; portions: number; count: number }[]>`
          select coalesce(sum(quantity_kg), 0)::float8 as kg, coalesce(sum(quantity_portions), 0)::float8 as portions, count(*)::int as count
          from public.impact_records where recipient_organization_id = ${org} and verified_at >= ${monthStart}`,
      ]);
      return { pendingOffers, upcoming, completed: completed.count, receivedMonth };
    }),
  ]);
  return { matches, ...data };
}
