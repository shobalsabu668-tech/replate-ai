import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, CheckCircle2, Circle, Clock, Mail, MapPin, Phone, ShieldCheck, Thermometer } from "lucide-react";
import { cancelDonationAction } from "@/app/actions/donations";
import { ActionButton } from "@/components/common/action-button";
import { KeyValue, Notice, PageHeader, Section } from "@/components/common/layout";
import { BasisBadge, DonationStatusBadge, Pill } from "@/components/common/status";
import { ConfirmHandoverDialog, ReportIssueDialog, SchedulePickupDialog } from "@/components/features/donations/dialogs";
import { requireOrganization } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { formatDateTime, formatRelative, utcToLocalInput } from "@/lib/domain/time";
import { formatQuantity } from "@/lib/domain/units";
import { cn } from "@/lib/utils";
import { getDonationDetail } from "@/services/donations";
import { requestNow } from "@/lib/request-time";

export const metadata: Metadata = { title: "Donation" };

const STEPS = [
  { key: "accepted", label: "Accepted" },
  { key: "pickup_scheduled", label: "Pickup scheduled" },
  { key: "handover_pending", label: "Handover confirmation" },
  { key: "completed", label: "Completed" },
] as const;

export default async function DonationPage(props: PageProps<"/app/donations/[id]">) {
  const { id } = await props.params;
  const ctx = await requireOrganization();
  const detail = /^[0-9a-f-]{36}$/i.test(id) ? await getDonationDetail(ctx, id) : null;
  if (!detail) notFound();
  const { donation: d, listing: l, business, recipient, events, confirmations, impact, party, actions } = detail;
  const tz = ctx.organization.timezone;
  const counterparty = party === "business" ? recipient : business;
  const stepIndex = d.status === "cancelled" ? -1 : STEPS.findIndex((s) => s.key === d.status);
  const now = requestNow().getTime();
  const deadlinePassed = l.collectionDeadline.getTime() < now;
  const nowLocal = utcToLocalInput(new Date(Math.max(now, l.availableFrom.getTime()) + 15 * 60_000), tz);
  const backHref = party === "business" ? "/app/business/donations" : "/app/recipient/donations";
  const confirmed = (p: "business" | "recipient") => confirmations.find((c) => c.party === p);

  return (
    <>
      <PageHeader
        back={{ href: backHref, label: "Donations" }}
        eyebrow={<div className="flex flex-wrap items-center gap-2"><DonationStatusBadge status={d.status} />{d.isDemo && <Pill tone="brand">Demo data</Pill>}</div>}
        title={l.title}
        description={`${formatQuantity(d.quantity, d.unit)} · ${party === "business" ? `to ${recipient.name}` : `from ${business.name}`}`}
        actions={
          <>
            {actions.canCancel && (
              <ActionButton
                variant="destructive"
                className="h-9"
                action={cancelDonationAction}
                payload={{ donationId: d.id }}
                reasonKey="reason"
                confirm={{ title: "Cancel this donation?", description: "The other organization is notified. If the deadline hasn't passed, the food returns to available for other recipients.", confirmLabel: "Cancel donation", destructive: true, reason: { label: "Reason", required: true, minLength: 3 } }}
              >
                Cancel donation
              </ActionButton>
            )}
            <ReportIssueDialog subjectType="donation" subjectId={d.id} />
          </>
        }
      />

      {/* Progress */}
      <nav aria-label="Donation progress" className="mb-6 rounded-xl border border-line bg-card p-4 shadow-card">
        {d.status === "cancelled" ? (
          <p className="text-sm text-ink"><strong>Cancelled</strong> {d.cancelledAt ? formatDateTime(d.cancelledAt, tz) : ""}{d.cancellationReason ? ` — ${d.cancellationReason}` : ""}</p>
        ) : (
          <ol className="grid gap-3 sm:grid-cols-4">
            {STEPS.map((s, i) => {
              const done = i < stepIndex || d.status === "completed";
              const current = i === stepIndex && d.status !== "completed";
              return (
                <li key={s.key} className="flex items-center gap-2" aria-current={current ? "step" : undefined}>
                  {done ? <CheckCircle2 className="size-5 text-emerald" aria-hidden /> : <Circle className={cn("size-5", current ? "text-info" : "text-line")} aria-hidden />}
                  <span className={cn("text-sm", done || current ? "font-medium text-ink" : "text-ink-muted")}>{s.label}</span>
                </li>
              );
            })}
          </ol>
        )}
      </nav>

      {/* Next step */}
      {d.status !== "completed" && d.status !== "cancelled" && (
        <Section title="Next step" className="mb-6 border-emerald/30">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="text-sm text-ink">
              {d.status === "accepted" && <p>Agree a pickup time before the deadline ({formatDateTime(l.collectionDeadline, tz)}, {formatRelative(l.collectionDeadline)}).</p>}
              {d.status === "pickup_scheduled" && (
                <p>
                  Pickup scheduled for <strong>{d.scheduledPickupAt ? formatDateTime(d.scheduledPickupAt, tz) : "—"}</strong>.{" "}
                  {party === "recipient" ? "After collecting, confirm the quantity you received." : "After handing over, confirm the quantity handed over."}
                </p>
              )}
              {d.status === "handover_pending" && (actions.awaitingOtherParty ? <p>You have confirmed. Waiting for {counterparty.name} to confirm.</p> : <p>{counterparty.name} has confirmed. Please confirm the quantity to complete the donation.</p>)}
              {deadlinePassed && d.status !== "handover_pending" && <p className="mt-1 text-warning">The collection deadline has passed.</p>}
            </div>
            <div className="flex flex-wrap gap-2">
              {actions.canSchedule && !deadlinePassed && (
                <SchedulePickupDialog
                  donationId={d.id}
                  rescheduling={d.status === "pickup_scheduled"}
                  defaultValue={d.scheduledPickupAt ? utcToLocalInput(d.scheduledPickupAt, tz) : nowLocal}
                  min={utcToLocalInput(new Date(Math.max(now, l.availableFrom.getTime())), tz)}
                  max={utcToLocalInput(l.collectionDeadline, tz)}
                  timezone={tz}
                />
              )}
              {actions.canConfirmHandover && <ConfirmHandoverDialog donationId={d.id} quantity={d.quantity} unit={d.unit} party={party} />}
            </div>
          </div>
        </Section>
      )}

      {impact && (
        <Notice tone="success" icon={ShieldCheck} className="mb-6" title={`${formatQuantity(impact.quantityRedistributed, d.unit)} verified as redistributed`}>
          Both organizations confirmed the handover on {formatDateTime(impact.verifiedAt, tz)}. {impact.discrepancy > 0 ? `A discrepancy of ${formatQuantity(impact.discrepancy, d.unit)} was recorded; the lower confirmed quantity is counted.` : "Confirmed quantities matched."}
        </Notice>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-6">
          <Section title="Food and handling">
            <KeyValue
              items={[
                { label: "Quantity", value: formatQuantity(d.quantity, d.unit) },
                { label: "Category", value: labelFor("category", l.category) },
                { label: "Storage", value: <span className="flex items-center gap-1"><Thermometer className="size-3.5" aria-hidden /> {labelFor("storage", l.storageRequirement)}</span> },
                { label: "Collection deadline", value: <span className="flex items-center gap-1"><Clock className="size-3.5" aria-hidden /> {formatDateTime(l.collectionDeadline, tz)}</span> },
                { label: "Dietary", value: l.dietaryTags.length ? l.dietaryTags.map((t) => labelFor("dietary", t)).join(", ") : "None declared" },
                { label: "Allergens (declared by business)", value: l.allergens.length ? l.allergens.map((a) => labelFor("allergen", a)).join(", ") : "None of the 14 major allergens" },
              ]}
            />
            {l.ingredients && <p className="mt-4 text-sm text-ink"><span className="text-xs font-medium text-ink-muted">Ingredients</span><br />{l.ingredients}</p>}
            {l.instructions && <p className="mt-3 text-sm text-ink"><span className="text-xs font-medium text-ink-muted">Collection instructions</span><br />{l.instructions}</p>}
            <p className="mt-4 rounded-lg bg-canvas p-3 text-xs leading-relaxed text-ink-muted">
              Food information is supplied by {business.name}, which remains responsible for its accuracy and safety until handover. REPLATE AI does not verify freshness.
            </p>
          </Section>

          <Section title="Handover confirmations" description="Both organizations confirm independently.">
            <div className="grid gap-3 sm:grid-cols-2">
              {(["business", "recipient"] as const).map((p) => {
                const c = confirmed(p);
                return (
                  <div key={p} className={cn("rounded-lg border p-3", c ? "border-emerald/30 bg-emerald-50/50" : "border-dashed border-line")}>
                    <p className="text-xs font-medium uppercase tracking-wide text-ink-muted">{p === "business" ? business.name : recipient.name}</p>
                    {c ? (
                      <>
                        <p className="mt-1 text-sm font-semibold text-ink">{formatQuantity(c.confirmedQuantity, d.unit)} {p === "business" ? "handed over" : "received"}</p>
                        <p className="text-xs text-ink-muted">{formatDateTime(c.confirmedAt, tz)}{c.discrepancyNote ? ` · “${c.discrepancyNote}”` : ""}</p>
                      </>
                    ) : (
                      <p className="mt-1 text-sm text-ink-muted">Not yet confirmed</p>
                    )}
                  </div>
                );
              })}
            </div>
            {impact && <div className="mt-3"><BasisBadge basis="verified" /></div>}
          </Section>

          <Section title="Timeline">
            <ol className="relative flex flex-col gap-4 border-l border-line pl-4">
              <li className="relative">
                <span aria-hidden className="absolute -left-[1.32rem] top-1 size-2.5 rounded-full border-2 border-card bg-emerald" />
                <p className="text-sm font-medium text-ink">Accepted</p>
                <p className="text-xs text-ink-muted">{formatDateTime(d.acceptedAt, tz)}</p>
              </li>
              {events.map((e) => (
                <li key={e.id} className="relative">
                  <span aria-hidden className="absolute -left-[1.32rem] top-1 size-2.5 rounded-full border-2 border-card bg-emerald" />
                  <p className="text-sm font-medium capitalize text-ink">{e.eventType.replace(/_/g, " ")}{e.actorOrganizationId ? ` · ${e.actorOrganizationId === business.id ? business.name : recipient.name}` : ""}</p>
                  <p className="text-xs text-ink-muted">
                    {formatDateTime(e.createdAt, tz)}{e.scheduledFor ? ` · for ${formatDateTime(e.scheduledFor, tz)}` : ""}{e.notes ? ` · “${e.notes}”` : ""}
                  </p>
                </li>
              ))}
            </ol>
          </Section>
        </div>

        <div className="flex flex-col gap-6">
          <Section title={party === "business" ? "Recipient" : "Business"}>
            <p className="font-semibold text-ink">{counterparty.name}</p>
            <ul className="mt-3 flex flex-col gap-2 text-sm text-ink">
              <li className="flex gap-2"><span className="w-4"><CalendarClock className="size-4 text-ink-muted" aria-hidden /></span>{counterparty.contactName}</li>
              <li className="flex gap-2"><Mail className="size-4 text-ink-muted" aria-hidden /><a className="text-emerald-700 hover:underline" href={`mailto:${counterparty.contactEmail}`}>{counterparty.contactEmail}</a></li>
              <li className="flex gap-2"><Phone className="size-4 text-ink-muted" aria-hidden /><a className="text-emerald-700 hover:underline" href={`tel:${counterparty.contactPhone}`}>{counterparty.contactPhone}</a></li>
              {party === "recipient" && <li className="flex gap-2"><MapPin className="size-4 text-ink-muted" aria-hidden />{l.pickupAddress}</li>}
            </ul>
            <p className="mt-4 text-xs text-ink-muted">Contact details are visible only to the two organizations in this donation.</p>
          </Section>
          <Section title="Listing">
            <Link href={party === "business" ? `/app/business/surplus/${l.id}` : `/app/recipient/listings/${l.id}`} className="text-sm font-medium text-emerald-700 hover:underline">
              View the original listing
            </Link>
          </Section>
        </div>
      </div>
    </>
  );
}
