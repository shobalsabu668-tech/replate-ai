"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Download, FileSpreadsheet, Loader2, Play, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { addObservationAction, runForecastAction } from "@/app/actions/operations";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FOOD_CATEGORIES, QUANTITY_UNITS } from "@/lib/domain/constants";

interface ImportSummary {
  datasetId: string | null;
  imported: number;
  rejected: number;
  errors: { row: number; column?: string; message: string }[];
  warnings: { row: number; message: string }[];
  missingColumns: string[];
  dateStart: string | null;
  dateEnd: string | null;
  menuItems: number;
  missingOptionalValues: Record<string, number>;
  replaced: number;
}

export function CsvUpload() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    setSummary(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch("/api/demand/import", { method: "POST", body });
      const json = await res.json();
      if (!json.ok) setError(json.error ?? "Upload failed.");
      else {
        setSummary(json.summary);
        if (json.summary.imported > 0) {
          toast.success(`${json.summary.imported} rows imported.`);
          router.refresh();
        }
      }
    } catch {
      setError("Upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const missing = summary ? Object.entries(summary.missingOptionalValues).filter(([, n]) => n > 0) : [];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <label className="flex min-w-0 cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line px-3 py-2.5 text-sm hover:border-emerald/50">
          <FileSpreadsheet className="size-5 text-emerald" aria-hidden />
          <span className="min-w-0 truncate text-ink-muted">{file ? file.name : "Choose a .csv file (max 2 MB, 10,000 rows)"}</span>
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setSummary(null); setError(null); }} />
        </label>
        <Button onClick={upload} disabled={!file || busy} className="h-10 w-full sm:w-auto sm:self-start">
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Upload className="size-4" aria-hidden />} Validate & import
        </Button>
      </div>
      <a href="/api/demand/template" className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-emerald-700 hover:underline">
        <Download className="size-3.5" aria-hidden /> Download the CSV template
      </a>
      {error && <p role="alert" className="rounded-md border border-danger/20 bg-danger-50 px-3 py-2 text-sm text-danger">{error}</p>}
      {summary && (
        <div className="rounded-lg border border-line bg-canvas p-3 text-sm" role="status">
          {summary.missingColumns.length > 0 ? (
            <p className="text-danger">Missing required columns: {summary.missingColumns.join(", ")}. Nothing was imported.</p>
          ) : (
            <p className="text-ink">
              <strong>{summary.imported}</strong> rows imported{summary.replaced > 0 && <> ({summary.replaced} replaced existing rows)</>}{summary.rejected > 0 && <>, <strong className="text-danger">{summary.rejected}</strong> rejected</>}
              {summary.dateStart && ` · ${summary.dateStart} → ${summary.dateEnd} · ${summary.menuItems} menu item${summary.menuItems === 1 ? "" : "s"}`}
            </p>
          )}
          {summary.warnings.map((w) => <p key={w.message} className="mt-1 text-xs text-warning">{w.message}</p>)}
          {missing.length > 0 && <p className="mt-1 text-xs text-ink-muted">Missing optional values: {missing.map(([k, n]) => `${k} (${n})`).join(", ")}.</p>}
          {summary.errors.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-xs font-medium text-ink">Show {summary.errors.length} validation error{summary.errors.length === 1 ? "" : "s"}{summary.errors.length >= 100 ? " (first 100)" : ""}</summary>
              <div className="relative mt-2 max-h-56 overflow-auto rounded border border-line bg-card">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-canvas"><tr><th className="px-2 py-1.5">Row</th><th className="px-2 py-1.5">Column</th><th className="px-2 py-1.5">Problem</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {summary.errors.map((e, i) => (
                      <tr key={i}><td className="px-2 py-1 tabular">{e.row || "file"}</td><td className="px-2 py-1">{e.column ?? "—"}</td><td className="px-2 py-1">{e.message}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

export function AddObservationDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [form, setForm] = useState(() => ({
    observedOn: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
    menuItem: "",
    category: "prepared_meals",
    quantityPrepared: "",
    quantityServed: "",
    quantityDiscarded: "",
    unit: "portions",
    expectedCustomers: "",
    actualCustomers: "",
    isHoliday: false,
    specialEvent: "",
  }));
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const err = (k: string) => errors[k]?.[0];
  const save = () =>
    startTransition(async () => {
      const result = await addObservationAction(form);
      if (result.ok) {
        toast.success("Observation saved.");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(result.error);
        setErrors(result.fieldErrors ?? {});
      }
    });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-9"><Plus className="size-4" aria-hidden /> Add a day</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Record a day of demand</DialogTitle>
          <DialogDescription>One menu item, one date. Demand is the quantity served or sold.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date" error={err("observedOn")}>{(p) => <Input {...p} type="date" value={form.observedOn} onChange={(e) => set({ observedOn: e.target.value })} className="h-10" />}</Field>
          <Field label="Menu item" error={err("menuItem")}>{(p) => <Input {...p} value={form.menuItem} onChange={(e) => set({ menuItem: e.target.value })} className="h-10" />}</Field>
          <Field label="Category">{(p) => (
            <Select value={form.category} onValueChange={(v) => set({ category: v })}>
              <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{FOOD_CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
            </Select>
          )}</Field>
          <Field label="Unit">{(p) => (
            <Select value={form.unit} onValueChange={(v) => set({ unit: v })}>
              <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{QUANTITY_UNITS.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}</SelectContent>
            </Select>
          )}</Field>
          <Field label="Prepared" error={err("quantityPrepared")}>{(p) => <Input {...p} inputMode="decimal" value={form.quantityPrepared} onChange={(e) => set({ quantityPrepared: e.target.value })} className="h-10" />}</Field>
          <Field label="Served / sold" error={err("quantityServed")}>{(p) => <Input {...p} inputMode="decimal" value={form.quantityServed} onChange={(e) => set({ quantityServed: e.target.value })} className="h-10" />}</Field>
          <Field label="Discarded (optional)" error={err("quantityDiscarded")}>{(p) => <Input {...p} inputMode="decimal" value={form.quantityDiscarded} onChange={(e) => set({ quantityDiscarded: e.target.value })} className="h-10" />}</Field>
          <Field label="Expected customers (optional)" error={err("expectedCustomers")}>{(p) => <Input {...p} inputMode="numeric" value={form.expectedCustomers} onChange={(e) => set({ expectedCustomers: e.target.value })} className="h-10" />}</Field>
          <Field label="Special event (optional)">{(p) => <Input {...p} value={form.specialEvent} onChange={(e) => set({ specialEvent: e.target.value })} className="h-10" />}</Field>
          <label className="mt-6 flex items-center gap-2 text-sm text-ink"><Checkbox checked={form.isHoliday} onCheckedChange={(v) => set({ isHoliday: v === true })} /> Public holiday</label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
          <Button onClick={save} disabled={pending}>{pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RunForecast({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [horizon, setHorizon] = useState("7");
  const [service, setService] = useState("0.8");
  const run = () =>
    startTransition(async () => {
      const result = await runForecastAction({ horizonDays: horizon, serviceLevel: service });
      if (result.ok) {
        if (result.data.notice) toast.warning(result.data.notice);
        else toast.success(result.data.status === "insufficient_data" ? "Forecast generated with the baseline — not enough history to evaluate accuracy." : "Model trained, evaluated and forecasts generated.");
        router.refresh();
      } else toast.error(result.error);
    });
  return (
    <div className="flex flex-col gap-2">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <Field label="Horizon" className="sm:w-36">
        {(p) => (
          <Select value={horizon} onValueChange={setHorizon}>
            <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{[1, 3, 5, 7].map((h) => <SelectItem key={h} value={String(h)}>{h} day{h === 1 ? "" : "s"}</SelectItem>)}</SelectContent>
          </Select>
        )}
      </Field>
      <Field label="Service level" className="sm:w-44">
        {(p) => (
          <Select value={service} onValueChange={setService}>
            <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{["0.5", "0.7", "0.8", "0.9", "0.95"].map((s) => <SelectItem key={s} value={s}>{Math.round(Number(s) * 100)}%</SelectItem>)}</SelectContent>
          </Select>
        )}
      </Field>
      <Button onClick={run} disabled={pending || disabled} className="h-10">
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />} {pending ? "Training & forecasting…" : "Train & forecast"}
      </Button>
    </div>
    <p className="text-xs text-ink-muted">Service level: the share of held-out days on which the recommended buffer would have covered actual demand.</p>
    </div>
  );
}
