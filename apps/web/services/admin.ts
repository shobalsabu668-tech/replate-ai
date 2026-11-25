import "server-only";
import type { AppContext } from "@/lib/auth";
import { withUser } from "@/lib/db";
import type { MatchWeights } from "@/lib/domain/matching/types";
import { parseWeights } from "@/lib/domain/matching/weights";

/**
 * Administrator queries. Reads rely on the admin RLS policies
 * (private.is_admin()); writes go through api.admin_* functions which re-check
 * administrator status in the database.
 */
const like = (q?: string) => (q?.trim() ? `%${q.trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%` : null);

export async function listOrganizations(ctx: AppContext, opts: { status?: string; kind?: string; q?: string; page?: number }) {
  const page = Math.max(1, opts.page ?? 1);
  const size = 25;
  const search = like(opts.q);
  return withUser(ctx.user.id, async (tx) => {
    const rows = await tx<{
      id: string; kind: string; name: string; orgType: string; city: string; status: string; isDemo: boolean;
      contactName: string; contactEmail: string; createdAt: Date; verifiedAt: Date | null; members: number;
      listings: number; donations: number; openReports: number; total: number;
    }[]>`
      select o.id, o.kind, o.name, o.org_type, o.city, o.status, o.is_demo, o.contact_name, o.contact_email, o.created_at, o.verified_at,
             (select count(*)::int from public.organization_members m where m.organization_id = o.id) as members,
             (select count(*)::int from public.food_listings l where l.organization_id = o.id) as listings,
             (select count(*)::int from public.donations d where o.id in (d.business_organization_id, d.recipient_organization_id)) as donations,
             (select count(*)::int from public.reported_issues r where r.subject_organization_id = o.id and r.status in ('open', 'investigating')) as open_reports,
             count(*) over ()::int as total
      from public.organizations o
      where true
        ${opts.status && opts.status !== "all" ? tx`and o.status = ${opts.status}` : tx``}
        ${opts.kind && opts.kind !== "all" ? tx`and o.kind = ${opts.kind}` : tx``}
        ${search ? tx`and (o.name ilike ${search} or o.city ilike ${search} or o.contact_email ilike ${search})` : tx``}
      order by (o.status = 'pending') desc, o.created_at desc
      limit ${size} offset ${(page - 1) * size}`;
    const total = rows[0]?.total ?? 0;
    return { items: rows, total, page, pageCount: Math.max(1, Math.ceil(total / size)) };
  });
}

export async function getOrganizationForAdmin(ctx: AppContext, id: string) {
  return withUser(ctx.user.id, async (tx) => {
    const [org] = await tx<Record<string, unknown>[]>`select * from public.organizations where id = ${id}`;
    if (!org) return null;
    const [history, members, capabilities] = await Promise.all([
      tx<{ action: string; fromStatus: string | null; toStatus: string; notes: string | null; createdAt: Date; actorName: string | null }[]>`
        select v.action, v.from_status, v.to_status, v.notes, v.created_at, p.full_name as actor_name
        from public.organization_verification v left join public.profiles p on p.id = v.actor_id
        where v.organization_id = ${id} order by v.created_at desc`,
      tx<{ fullName: string | null; email: string; role: string; createdAt: Date }[]>`
        select p.full_name, p.email, m.role, m.created_at
        from public.organization_members m join public.profiles p on p.id = m.user_id where m.organization_id = ${id}`,
      tx<Record<string, unknown>[]>`select * from public.recipient_capabilities where organization_id = ${id}`,
    ]);
    return { org, history, members, capabilities: capabilities[0] ?? null };
  });
}

export async function setOrganizationStatus(ctx: AppContext, id: string, status: string, notes?: string) {
  await withUser(ctx.user.id, (tx) => tx`select api.admin_set_organization_status(${id}, ${status}, ${notes ?? null})`);
}

export async function listAllListings(ctx: AppContext, opts: { status?: string; q?: string; page?: number }) {
  const page = Math.max(1, opts.page ?? 1);
  const size = 25;
  const search = like(opts.q);
  return withUser(ctx.user.id, async (tx) => {
    const rows = await tx<{
      id: string; title: string; category: string; quantity: number; unit: string; status: string; collectionDeadline: Date;
      createdAt: Date; isDemo: boolean; organizationName: string; organizationId: string; openReports: number; total: number;
    }[]>`
      select l.id, l.title, l.category, l.quantity, l.unit, l.status, l.collection_deadline, l.created_at, l.is_demo,
             o.name as organization_name, o.id as organization_id,
             (select count(*)::int from public.reported_issues r where r.subject_type = 'listing' and r.subject_id = l.id and r.status in ('open','investigating')) as open_reports,
             count(*) over ()::int as total
      from public.food_listings l join public.organizations o on o.id = l.organization_id
      where true
        ${opts.status && opts.status !== "all" ? tx`and l.status = ${opts.status}` : tx``}
        ${search ? tx`and (l.title ilike ${search} or o.name ilike ${search})` : tx``}
      order by l.created_at desc
      limit ${size} offset ${(page - 1) * size}`;
    const total = rows[0]?.total ?? 0;
    return { items: rows, total, page, pageCount: Math.max(1, Math.ceil(total / size)) };
  });
}

export async function adminCancelListing(ctx: AppContext, id: string, reason: string) {
  await withUser(ctx.user.id, (tx) => tx`select api.admin_cancel_listing(${id}, ${reason})`);
}

export async function listAllDonations(ctx: AppContext, opts: { status?: string; page?: number; flagged?: boolean }) {
  const page = Math.max(1, opts.page ?? 1);
  const size = 25;
  return withUser(ctx.user.id, async (tx) => {
    const rows = await tx<{
      id: string; status: string; quantity: number; unit: string; acceptedAt: Date; scheduledPickupAt: Date | null;
      completedAt: Date | null; cancelledAt: Date | null; cancellationReason: string | null; listingTitle: string;
      collectionDeadline: Date; businessName: string; recipientName: string; isDemo: boolean; discrepancy: number | null;
      overdue: boolean; total: number;
    }[]>`
      select d.id, d.status, d.quantity, d.unit, d.accepted_at, d.scheduled_pickup_at, d.completed_at, d.cancelled_at,
             d.cancellation_reason, d.is_demo, l.title as listing_title, l.collection_deadline,
             b.name as business_name, r.name as recipient_name, i.discrepancy,
             (d.status in ('accepted','pickup_scheduled','handover_pending') and l.collection_deadline < now()) as overdue,
             count(*) over ()::int as total
      from public.donations d
      join public.food_listings l on l.id = d.listing_id
      join public.organizations b on b.id = d.business_organization_id
      join public.organizations r on r.id = d.recipient_organization_id
      left join public.impact_records i on i.donation_id = d.id
      where true
        ${opts.status && opts.status !== "all" ? tx`and d.status = ${opts.status}` : tx``}
        ${opts.flagged ? tx`and (d.status = 'cancelled' or coalesce(i.discrepancy, 0) > 0 or (d.status in ('accepted','pickup_scheduled','handover_pending') and l.collection_deadline < now()))` : tx``}
      order by d.accepted_at desc
      limit ${size} offset ${(page - 1) * size}`;
    const total = rows[0]?.total ?? 0;
    return { items: rows, total, page, pageCount: Math.max(1, Math.ceil(total / size)) };
  });
}

export async function adminCancelDonation(ctx: AppContext, id: string, reason: string) {
  await withUser(ctx.user.id, (tx) => tx`select api.admin_cancel_donation(${id}, ${reason})`);
}

export async function listReports(ctx: AppContext, opts: { status?: string }) {
  return withUser(ctx.user.id, (tx) => tx<{
    id: string; subjectType: string; subjectId: string | null; category: string; description: string; status: string;
    resolutionNote: string | null; createdAt: Date; resolvedAt: Date | null; reporterName: string | null; reporterOrg: string | null;
    subjectOrg: string | null;
  }[]>`
    select r.id, r.subject_type, r.subject_id, r.category, r.description, r.status, r.resolution_note, r.created_at, r.resolved_at,
           p.full_name as reporter_name, ro.name as reporter_org, so.name as subject_org
    from public.reported_issues r
    left join public.profiles p on p.id = r.reporter_user_id
    left join public.organizations ro on ro.id = r.reporter_organization_id
    left join public.organizations so on so.id = r.subject_organization_id
    where true ${opts.status && opts.status !== "all" ? tx`and r.status = ${opts.status}` : tx``}
    order by (r.status in ('open', 'investigating')) desc, r.created_at desc limit 100`);
}

export async function updateReport(ctx: AppContext, id: string, status: string, note?: string) {
  await withUser(ctx.user.id, (tx) => tx`select api.admin_update_issue(${id}, ${status}, ${note ?? null})`);
}

export async function listAuditLogs(ctx: AppContext, opts: { entityType?: string; q?: string; page?: number }) {
  const page = Math.max(1, opts.page ?? 1);
  const size = 50;
  return withUser(ctx.user.id, async (tx) => {
    const rows = await tx<{
      id: number; occurredAt: Date; action: string; entityType: string; entityId: string | null; source: string;
      actorName: string | null; actorEmail: string | null; organizationName: string | null;
      oldData: Record<string, unknown> | null; newData: Record<string, unknown> | null; total: number;
    }[]>`
      select a.id, a.occurred_at, a.action, a.entity_type, a.entity_id, a.source, p.full_name as actor_name, p.email as actor_email,
             o.name as organization_name, a.old_data, a.new_data, count(*) over ()::int as total
      from public.audit_logs a
      left join public.profiles p on p.id = a.actor_user_id
      left join public.organizations o on o.id = a.organization_id
      where true
        ${opts.entityType && opts.entityType !== "all" ? tx`and a.entity_type = ${opts.entityType}` : tx``}
        ${opts.q?.trim() ? tx`and (a.entity_id = ${opts.q.trim()} or a.action ilike ${like(opts.q)})` : tx``}
      order by a.occurred_at desc
      limit ${size} offset ${(page - 1) * size}`;
    const total = rows[0]?.total ?? 0;
    return { items: rows, total, page, pageCount: Math.max(1, Math.ceil(total / size)) };
  });
}

/** Simple, explainable indicators that warrant an administrator's attention. */
export async function suspiciousActivity(ctx: AppContext) {
  return withUser(ctx.user.id, (tx) => tx<{ kind: string; organizationId: string; organizationName: string; detail: string; count: number }[]>`
    (select 'cancellations' as kind, o.id as organization_id, o.name as organization_name,
            'Involved in 3+ cancelled donations in the last 30 days' as detail, count(*)::int as count
     from public.donations d join public.organizations o on o.id in (d.business_organization_id, d.recipient_organization_id)
     where d.status = 'cancelled' and d.cancelled_at > now() - interval '30 days'
     group by o.id, o.name having count(*) >= 3)
    union all
    (select 'discrepancies', o.id, o.name, 'Handover quantity discrepancies on 2+ donations (30 days)', count(*)::int
     from public.impact_records i join public.organizations o on o.id in (i.business_organization_id, i.recipient_organization_id)
     where i.discrepancy > 0 and i.verified_at > now() - interval '30 days'
     group by o.id, o.name having count(*) >= 2)
    union all
    (select 'reports', o.id, o.name, '2+ open reports filed about this organization', count(*)::int
     from public.reported_issues r join public.organizations o on o.id = r.subject_organization_id
     where r.status in ('open', 'investigating') group by o.id, o.name having count(*) >= 2)
    union all
    (select 'expired_listings', o.id, o.name, '5+ listings expired unclaimed in the last 30 days', count(*)::int
     from public.food_listings l join public.organizations o on o.id = l.organization_id
     where l.status = 'expired' and l.status_changed_at > now() - interval '30 days'
     group by o.id, o.name having count(*) >= 5)
    order by count desc limit 20`);
}

export async function getPlatformSettings(ctx: AppContext): Promise<{ weights: MatchWeights; offerExpiryHours: number; updatedAt: Date | null }> {
  return withUser(ctx.user.id, async (tx) => {
    const rows = await tx<{ key: string; value: unknown; updatedAt: Date }[]>`select key, value, updated_at from public.platform_settings`;
    const weights = rows.find((r) => r.key === "match_weights");
    const expiry = rows.find((r) => r.key === "offer_expiry_hours");
    return {
      weights: parseWeights(weights?.value),
      offerExpiryHours: Number(expiry?.value ?? 24),
      updatedAt: weights?.updatedAt ?? null,
    };
  });
}

export async function updateSetting(ctx: AppContext, key: "match_weights" | "offer_expiry_hours", value: unknown) {
  await withUser(ctx.user.id, (tx) => tx`select api.admin_update_setting(${key}, ${tx.json(value as never)})`);
}
