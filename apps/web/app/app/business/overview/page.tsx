import type { Metadata } from "next";
import Link from "next/link";
import {
  AlarmClock,
  ArrowRight,
  ClipboardList,
  HandHeart,
  Leaf,
  Package,
  PackagePlus,
  Sparkles,
  TrendingUp,
  Trash2,
} from "lucide-react";
import { EmptyState, Notice, PageHeader, Section, StatCard } from "@/components/common/layout";
import { BasisBadge, DonationStatusBadge, ListingStatusBadge } from "@/components/common/status";
import { Button } from "@/components/ui/button";
import { requireOrgKind } from "@/lib/auth/guards";
import { formatDate, formatDateTime, formatRelative } from "@/lib/domain/time";
import { formatQuantity, formatTotals, round } from "@/lib/domain/units";
import { businessOverview } from "@/services/dashboard";
import { requestNow } from "@/lib/request-time";

export const metadata: Metadata = { title: "Business overview" };

export default async function BusinessOverviewPage(props: PageProps<"/app/business/overview">) {
  const ctx = await requireOrgKind("business");
  const sp = await props.searchParams;
  const tz = ctx.organization.timezone;
  const data = await businessOverview(ctx);
  const now = requestNow();
  const forecastTotals = data.tomorrowForecast.reduce(
    (acc, f) => {
      const key = f.unit === "portions" ? "portions" : "kg";
      acc.demand[key] += f.predictedDemand;
      acc.recommended[key] += f.recommendedPreparation;
      return acc;
    },
    { demand: { kg: 0, portions: 0 }, recommended: { kg: 0, portions: 0 } },
  );
  const forecastSynthetic = data.tomorrowForecast.some((f) => f.isSyntheticData);
  const r = (t: { kg: number; portions: number }) => ({ kg: round(t.kg, 1), portions: round(t.portions, 0) });

  return (
    <>
      <PageHeader
        title={`Good to see you${ctx.profile.fullName ? `, ${ctx.profile.fullName.split(" ")[0]}` : ""}`}
        description={`${ctx.organization.name} · today's surplus, donations, waste and tomorrow's preparation plan.`}
        actions={
          <>
            <Button asChild variant="outline" className="h-9">
              <Link href="/app/business/waste-logs?new=1"><Trash2 className="size-4" aria-hidden /> Record waste</Link>
            </Button>
            <Button asChild className="h-9">
              <Link href="/app/business/surplus/new"><PackagePlus className="size-4" aria-hidden /> Add surplus food</Link>
            </Button>
          </>
        }
      />

      {sp.welcome === "1" && (
        <Notice tone="success" className="mb-6" title="Your organization has been created">
          While verification is pending you can record waste, upload demand history and run forecasts. You&apos;ll be notified when an administrator verifies your organization.
        </Notice>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Surplus listed today"
          value={formatTotals(r(data.listedToday), "Nothing yet")}
          sub={`${data.listedToday.count} listing${data.listedToday.count === 1 ? "" : "s"} · ${data.openListings} open now`}
          icon={Package}
          basis="recorded"
          href="/app/business/surplus?status=open"
        />
        <StatCard
          label="Redistributed this month"
          value={formatTotals(r(data.redistributedMonth), "0 kg")}
          sub={`${data.redistributedMonth.count} completed donation${data.redistributedMonth.count === 1 ? "" : "s"}`}
          icon={Leaf}
          basis="verified"
          emphasis
          href="/app/business/analytics"
        />
        <StatCard
          label="Outstanding donations"
          value={data.outstanding.count}
          sub={data.outstanding.count ? formatTotals(r(data.outstanding)) + " awaiting handover" : "None in progress"}
          icon={HandHeart}
          basis="recorded"
          href="/app/business/donations?tab=active"
        />
        <StatCard
          label="Recorded waste (7 days)"
          value={formatTotals(r(data.waste7d), "0 kg")}
          sub={`${data.waste7d.count} waste log${data.waste7d.count === 1 ? "" : "s"}`}
          icon={ClipboardList}
          basis="recorded"
          href="/app/business/waste-logs"
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Section
          title={`Preparation plan for ${formatDate(data.tomorrow)}`}
          description="Predict AI forecast for tomorrow and the recommended preparation per menu item."
          actions={
            <>
              {forecastSynthetic && <BasisBadge basis="synthetic" />}
              <BasisBadge basis="estimated" />
              <Button asChild variant="ghost" className="h-8">
                <Link href="/app/business/forecasts">View forecast <ArrowRight className="size-4" aria-hidden /></Link>
              </Button>
            </>
          }
          bodyClassName="p-0"
        >
          {data.tomorrowForecast.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={TrendingUp}
                title="No forecast for tomorrow yet"
                description="Upload historical demand data (or load the synthetic demo dataset) and run a forecast."
                action={<Button asChild className="h-9"><Link href="/app/business/forecasts">Open forecasting</Link></Button>}
              />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-4 border-b border-line px-5 py-4 sm:grid-cols-3">
                <div>
                  <p className="text-xs text-ink-muted">Forecast demand</p>
                  <p className="mt-1 text-lg font-semibold text-ink">{formatTotals(r(forecastTotals.demand))}</p>
                </div>
                <div>
                  <p className="text-xs text-ink-muted">Recommended preparation</p>
                  <p className="mt-1 text-lg font-semibold text-emerald-700">{formatTotals(r(forecastTotals.recommended))}</p>
                </div>
                <div className="hidden sm:block">
                  <p className="text-xs text-ink-muted">Model</p>
                  <p className="mt-1 text-sm font-medium text-ink">{data.tomorrowForecast[0].algorithm.replace(/_/g, " ")}</p>
                </div>
              </div>
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead className="text-left text-xs text-ink-muted">
                    <tr>
                      <th scope="col" className="px-5 py-2.5 font-medium">Menu item</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Forecast</th>
                      <th scope="col" className="px-3 py-2.5 text-right font-medium">Prepare</th>
                      <th scope="col" className="px-5 py-2.5 text-right font-medium">Usually</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.tomorrowForecast.map((f) => (
                      <tr key={f.menuItem}>
                        <td className="px-5 py-2.5 font-medium text-ink">{f.menuItem}</td>
                        <td className="px-3 py-2.5 text-right tabular text-ink-muted">{formatQuantity(round(f.predictedDemand, 1), f.unit)}</td>
                        <td className="px-3 py-2.5 text-right tabular font-semibold text-ink">{formatQuantity(f.recommendedPreparation, f.unit)}</td>
                        <td className="px-5 py-2.5 text-right tabular text-ink-muted">{f.typicalPreparation === null ? "—" : formatQuantity(round(f.typicalPreparation, 1), f.unit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Section>

        <Section title="Upcoming collection deadlines" description="Open listings and donations due in the next 24 hours." bodyClassName="p-0">
          {data.deadlines.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={AlarmClock} title="Nothing due in the next 24 hours" />
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {data.deadlines.map((d) => (
                <li key={`${d.kind}-${d.id}`}>
                  <Link href={d.href} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/60">
                    <AlarmClock className="size-4 shrink-0 text-warning" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{d.title}</p>
                      <p className="text-xs text-ink-muted">
                        {d.kind === "donation" ? "Donation" : "Listing"} · {new Date(d.deadline).getTime() < now.getTime() ? <span className="font-medium text-danger">overdue since {formatDateTime(d.deadline, tz)}</span> : <>due {formatDateTime(d.deadline, tz)} ({formatRelative(d.deadline, now)})</>}
                      </p>
                    </div>
                    {d.kind === "donation" ? <DonationStatusBadge status={d.status} /> : <ListingStatusBadge status={d.status} />}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Section title="Recent activity" description="Listings, offers, requests and pickups across your organization." bodyClassName="p-0">
          {data.activity.length === 0 ? (
            <div className="p-5">
              <EmptyState icon={Package} title="No activity yet" description="Add your first surplus listing to get started." />
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {data.activity.map((a, i) => (
                <li key={i}>
                  <Link href={a.href} className="flex items-start gap-3 px-5 py-3 hover:bg-muted/60">
                    <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-emerald" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{a.title}</p>
                      <p className="truncate text-xs capitalize text-ink-muted">{a.detail}</p>
                    </div>
                    <time className="shrink-0 text-xs text-ink-muted" dateTime={new Date(a.at).toISOString()}>{formatRelative(new Date(a.at), now)}</time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Quick actions">
          <div className="grid gap-2">
            {[
              { href: "/app/business/surplus/new", icon: PackagePlus, label: "Add surplus food", hint: "List food for verified recipients" },
              { href: "/app/business/waste-logs?new=1", icon: Trash2, label: "Record daily waste", hint: "Log discarded food with a reason" },
              { href: "/app/business/forecasts", icon: TrendingUp, label: "View forecast", hint: "Tomorrow's preparation plan" },
              { href: "/app/business/donations", icon: HandHeart, label: "Manage donations", hint: "Requests, offers and pickups" },
              { href: "/app/assistant", icon: Sparkles, label: "Ask the AI Analyst", hint: "Questions about your own data" },
            ].map((q) => (
              <Link key={q.href} href={q.href} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2.5 hover:border-emerald/40 hover:bg-emerald-50/40">
                <span className="grid size-8 place-items-center rounded-md bg-emerald-50 text-emerald-700">
                  <q.icon className="size-4" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-ink">{q.label}</span>
                  <span className="block text-xs text-ink-muted">{q.hint}</span>
                </span>
                <ArrowRight className="size-4 text-ink-muted" aria-hidden />
              </Link>
            ))}
          </div>
        </Section>
      </div>
    </>
  );
}
