"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { History, Loader2, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { createWasteLogAction, updateWasteLogAction, wasteLogHistoryAction } from "@/app/actions/operations";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { DISPOSAL_ROUTES, FOOD_CATEGORIES, QUANTITY_UNITS, WASTE_REASONS } from "@/lib/domain/constants";
import { validateWasteQuantities } from "@/lib/domain/waste";

export interface WasteFormValues {
  loggedOn: string;
  foodItem: string;
  category: string;
  quantityPrepared: string;
  quantityServed: string;
  quantityDiscarded: string;
  unit: string;
  reason: string;
  disposalRoute: string;
  notes: string;
}

export function WasteLogDialog({ mode, id, initial, today, openOnMount = false }: { mode: "create" | "edit"; id?: string; initial?: Partial<WasteFormValues>; today: string; openOnMount?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(openOnMount);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const blank: WasteFormValues = { loggedOn: today, foodItem: "", category: "prepared_meals", quantityPrepared: "", quantityServed: "", quantityDiscarded: "", unit: "kg", reason: "overproduction", disposalRoute: "not_recorded", notes: "" };
  const [v, setV] = useState<WasteFormValues>({ ...blank, ...initial });
  const set = (patch: Partial<WasteFormValues>) => setV((s) => ({ ...s, ...patch }));
  const err = (k: string) => errors[k]?.[0];
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  const live = v.quantityDiscarded ? validateWasteQuantities({ quantityPrepared: num(v.quantityPrepared), quantityServed: num(v.quantityServed), quantityDiscarded: Number(v.quantityDiscarded) }) : null;

  const save = () =>
    startTransition(async () => {
      const result = mode === "create" ? await createWasteLogAction(v) : await updateWasteLogAction(id!, v);
      if (result.ok) {
        toast.success(result.message ?? "Saved.");
        setOpen(false);
        setErrors({});
        if (mode === "create") setV(blank);
        router.refresh();
      } else {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
      }
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {mode === "create" ? (
          <Button className="h-9"><Plus className="size-4" aria-hidden /> Record waste</Button>
        ) : (
          <Button variant="ghost" size="icon-sm" aria-label="Edit waste log"><Pencil className="size-3.5" /></Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Record food waste" : "Edit waste log"}</DialogTitle>
          <DialogDescription>
            {mode === "create" ? "Quantities on one log use the same unit. Served + discarded can't exceed prepared." : "The previous values are kept in the audit trail."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date" error={err("loggedOn")}>{(p) => <Input {...p} type="date" max={today} value={v.loggedOn} onChange={(e) => set({ loggedOn: e.target.value })} className="h-10" />}</Field>
          <Field label="Food item" error={err("foodItem")}>{(p) => <Input {...p} value={v.foodItem} onChange={(e) => set({ foodItem: e.target.value })} className="h-10" />}</Field>
          <Field label="Category">{(p) => (
            <Select value={v.category} onValueChange={(c) => set({ category: c })}>
              <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{FOOD_CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
            </Select>
          )}</Field>
          <Field label="Reason">{(p) => (
            <Select value={v.reason} onValueChange={(r) => set({ reason: r })}>
              <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{WASTE_REASONS.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
            </Select>
          )}</Field>
          <Field label="Where it went" description="Animal feed, compost and anaerobic digestion keep food out of landfill. Kitchen and catering waste can't be fed to farm animals in the UK or EU." className="sm:col-span-2" error={err("disposalRoute")}>{(p) => (
            <Select value={v.disposalRoute} onValueChange={(d) => set({ disposalRoute: d })}>
              <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{DISPOSAL_ROUTES.map((d) => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}</SelectContent>
            </Select>
          )}</Field>
          <Field label="Unit">{(p) => (
            <Select value={v.unit} onValueChange={(u) => set({ unit: u })}>
              <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{QUANTITY_UNITS.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}</SelectContent>
            </Select>
          )}</Field>
          <Field label="Discarded" required error={err("quantityDiscarded") ?? (live?.field === "quantityDiscarded" ? live.message : undefined)}>
            {(p) => <Input {...p} inputMode="decimal" value={v.quantityDiscarded} onChange={(e) => set({ quantityDiscarded: e.target.value })} className="h-10" />}
          </Field>
          <Field label="Prepared (optional)" error={err("quantityPrepared") ?? (live?.field === "quantityPrepared" ? live.message : undefined)}>
            {(p) => <Input {...p} inputMode="decimal" value={v.quantityPrepared} onChange={(e) => set({ quantityPrepared: e.target.value })} className="h-10" />}
          </Field>
          <Field label="Served (optional)" error={err("quantityServed")}>
            {(p) => <Input {...p} inputMode="decimal" value={v.quantityServed} onChange={(e) => set({ quantityServed: e.target.value })} className="h-10" />}
          </Field>
          <Field label="Notes (optional)" className="sm:col-span-2">{(p) => <Textarea {...p} rows={2} maxLength={1000} value={v.notes} onChange={(e) => set({ notes: e.target.value })} />}</Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button onClick={save} disabled={pending || Boolean(live)}>{pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface HistoryEntry { action: string; occurredAt: string | Date; oldData: Record<string, unknown> | null; newData: Record<string, unknown> | null; actorName: string | null }

export function WasteHistoryDialog({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [pending, startTransition] = useTransition();
  const load = () =>
    startTransition(async () => {
      const result = await wasteLogHistoryAction(id);
      if (result.ok) setEntries(result.data as unknown as HistoryEntry[]);
      else toast.error(result.error);
    });
  const FIELDS = ["foodItem", "loggedOn", "category", "quantityPrepared", "quantityServed", "quantityDiscarded", "unit", "reason", "disposalRoute", "notes"];
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) load(); }}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="View edit history"><History className="size-3.5" /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit history</DialogTitle>
          <DialogDescription>From the database audit trail.</DialogDescription>
        </DialogHeader>
        {pending || !entries ? (
          <Loader2 className="mx-auto size-5 animate-spin text-ink-muted" aria-label="Loading" />
        ) : (
          <ol className="flex max-h-96 flex-col gap-3 overflow-y-auto">
            {entries.map((e, i) => (
              <li key={i} className="rounded-lg border border-line p-3 text-sm">
                <p className="font-medium text-ink">{e.action.endsWith("insert") ? "Created" : e.action.endsWith("update") ? "Edited" : "Deleted"} · {new Date(e.occurredAt).toLocaleString()}{e.actorName ? ` · ${e.actorName}` : ""}</p>
                {e.action.endsWith("update") && e.newData && (
                  <ul className="mt-1 text-xs text-ink-muted">
                    {Object.keys(e.newData).filter((k) => FIELDS.includes(k)).map((k) => (
                      <li key={k}>{k}: <s>{String(e.oldData?.[k] ?? "—")}</s> → <strong className="text-ink">{String(e.newData?.[k] ?? "—")}</strong></li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        )}
      </DialogContent>
    </Dialog>
  );
}
