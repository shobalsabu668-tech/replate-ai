"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { updateIssueAction, updateMatchWeightsAction, updateOfferExpiryAction } from "@/app/actions/admin";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { MatchWeights } from "@/lib/domain/matching/types";
import { WEIGHT_KEYS, WEIGHT_LABELS } from "@/lib/domain/matching/weights";

export function IssueUpdateForm({ issueId, status }: { issueId: string; status: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [next, setNext] = useState(status);
  const [note, setNote] = useState("");
  const save = () =>
    startTransition(async () => {
      const result = await updateIssueAction({ issueId, status: next, note });
      if (result.ok) {
        toast.success(result.message ?? "Updated.");
        setNote("");
        router.refresh();
      } else toast.error(result.error);
    });
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
      <Select value={next} onValueChange={setNext}>
        <SelectTrigger className="h-9 sm:w-40" aria-label="Report status"><SelectValue /></SelectTrigger>
        <SelectContent>{["open", "investigating", "resolved", "dismissed"].map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}</SelectContent>
      </Select>
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={1} maxLength={2000} placeholder="Resolution note (required to resolve or dismiss)" className="min-h-9 flex-1" aria-label="Resolution note" />
      <Button className="h-9" onClick={save} disabled={pending || (next === status && !note.trim())}>{pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Update</Button>
    </div>
  );
}

export function WeightsForm({ weights }: { weights: MatchWeights }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [v, setV] = useState<Record<string, string>>(Object.fromEntries(WEIGHT_KEYS.map((k) => [k, String(weights[k])])));
  const sum = WEIGHT_KEYS.reduce((a, k) => a + (Number(v[k]) || 0), 0);
  const valid = Math.abs(sum - 1) <= 0.001 && WEIGHT_KEYS.every((k) => Number(v[k]) >= 0 && Number(v[k]) <= 1);
  const save = () =>
    startTransition(async () => {
      const result = await updateMatchWeightsAction(v);
      if (result.ok) {
        toast.success(result.message ?? "Saved.");
        router.refresh();
      } else toast.error(result.error);
    });
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-5">
        {WEIGHT_KEYS.map((k) => (
          <Field key={k} label={`${WEIGHT_LABELS[k].symbol} · ${WEIGHT_LABELS[k].label}`}>
            {(p) => <Input {...p} inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className="h-10" />}
          </Field>
        ))}
      </div>
      <p className={`text-sm ${valid ? "text-ink-muted" : "text-danger"}`}>Sum: {sum.toFixed(3)} {valid ? "✓" : "— weights must be between 0 and 1 and sum to 1"}</p>
      <Button className="h-10 w-fit" onClick={save} disabled={pending || !valid}>{pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Save weights</Button>
    </div>
  );
}

export function OfferExpiryForm({ hours }: { hours: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [v, setV] = useState(String(hours));
  return (
    <div className="flex items-end gap-3">
      <Field label="Offer & request expiry (hours)" description="Always capped at the collection deadline.">{(p) => <Input {...p} inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} className="h-10 w-32" />}</Field>
      <Button
        variant="outline"
        className="mb-6 h-10"
        disabled={pending}
        onClick={() => startTransition(async () => {
          const result = await updateOfferExpiryAction({ hours: v });
          if (result.ok) { toast.success(result.message ?? "Saved."); router.refresh(); } else toast.error(result.error);
        })}
      >
        Save
      </Button>
    </div>
  );
}
