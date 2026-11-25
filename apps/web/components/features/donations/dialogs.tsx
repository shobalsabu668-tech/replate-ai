"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarClock, Check, Flag, HandHeart, Loader2, PackageCheck, Send, X } from "lucide-react";
import { toast } from "sonner";
import {
  confirmHandoverAction,
  createOfferAction,
  createRequestAction,
  respondToOfferAction,
  schedulePickupAction,
} from "@/app/actions/donations";
import { reportIssueAction } from "@/app/actions/organization";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { REPORT_CATEGORIES } from "@/lib/domain/constants";
import type { ActionResult } from "@/lib/errors";

type ButtonProps = React.ComponentProps<typeof Button>;

function useActionDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const run = <T,>(fn: () => Promise<ActionResult<T>>, success?: string | ((data: T) => string), after?: (data: T) => void) =>
    startTransition(async () => {
      setError(null);
      setFieldErrors({});
      const result = await fn();
      if (result.ok) {
        toast.success(typeof success === "function" ? success(result.data) : (success ?? result.message ?? "Done"));
        setOpen(false);
        after?.(result.data);
        router.refresh();
      } else {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
      }
    });
  return { open, setOpen, pending, error, fieldErrors, run };
}

function ErrorText({ message }: { message: string | null }) {
  return message ? <p role="alert" className="rounded-md border border-danger/20 bg-danger-50 px-3 py-2 text-sm text-danger">{message}</p> : null;
}

const unitLabel = (unit: string) => (unit === "portions" ? "portions" : unit);

// ---------------------------------------------------------------------------
export function SendOfferDialog({
  listingId,
  recipientId,
  recipientName,
  maxQuantity,
  suggestedQuantity,
  unit,
  matchScore,
  disabled,
  ...buttonProps
}: Omit<ButtonProps, "onClick"> & {
  listingId: string;
  recipientId: string;
  recipientName: string;
  maxQuantity: number;
  suggestedQuantity: number;
  unit: string;
  matchScore: number | null;
}) {
  const d = useActionDialog();
  const [quantity, setQuantity] = useState(String(suggestedQuantity));
  const [message, setMessage] = useState("");
  return (
    <Dialog open={d.open} onOpenChange={d.setOpen}>
      <DialogTrigger asChild>
        <Button {...buttonProps} disabled={disabled}>
          <Send className="size-4" aria-hidden /> Send offer
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Offer food to {recipientName}</DialogTitle>
          <DialogDescription>
            They will be notified and can accept or decline. Nothing is transferred until they accept, and the handover is confirmed by both of you.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <ErrorText message={d.error} />
          <Field label={`Quantity (${unitLabel(unit)})`} description={`Up to ${maxQuantity}. Suggested from their remaining capacity today.`} error={d.fieldErrors.quantity?.[0]}>
            {(p) => <Input {...p} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="h-10" />}
          </Field>
          <Field label="Message (optional)" error={d.fieldErrors.message?.[0]}>
            {(p) => <Textarea {...p} rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. Please bring insulated boxes." />}
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => d.setOpen(false)} disabled={d.pending}>Cancel</Button>
          <Button onClick={() => d.run(() => createOfferAction({ listingId, recipientId, quantity, message, matchScore: matchScore ?? undefined }))} disabled={d.pending}>
            {d.pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Send offer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
export function RequestFoodDialog({
  listingId,
  title,
  maxQuantity,
  suggestedQuantity,
  unit,
  matchScore,
  ...buttonProps
}: Omit<ButtonProps, "onClick"> & { listingId: string; title: string; maxQuantity: number; suggestedQuantity: number; unit: string; matchScore: number | null }) {
  const d = useActionDialog();
  const [quantity, setQuantity] = useState(String(suggestedQuantity));
  const [message, setMessage] = useState("");
  return (
    <Dialog open={d.open} onOpenChange={d.setOpen}>
      <DialogTrigger asChild>
        <Button {...buttonProps}>
          <HandHeart className="size-4" aria-hidden /> Request this food
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request: {title}</DialogTitle>
          <DialogDescription>The business will be notified and can accept or decline your request.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <ErrorText message={d.error} />
          <Field label={`Quantity (${unitLabel(unit)})`} description={`Available: ${maxQuantity}.`} error={d.fieldErrors.quantity?.[0]}>
            {(p) => <Input {...p} inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="h-10" />}
          </Field>
          <Field label="Message (optional)" error={d.fieldErrors.message?.[0]}>
            {(p) => <Textarea {...p} rows={2} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. We can collect after 6 pm." />}
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => d.setOpen(false)} disabled={d.pending}>Cancel</Button>
          <Button onClick={() => d.run(() => createRequestAction({ listingId, quantity, message, matchScore: matchScore ?? undefined }))} disabled={d.pending}>
            {d.pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
/** Accept (optionally a partial quantity) or decline a pending offer/request. */
export function RespondButtons({ offerId, quantity, unit, kind, size = "sm" }: { offerId: string; quantity: number; unit: string; kind: "offer" | "request"; size?: "sm" | "default" }) {
  const router = useRouter();
  const accept = useActionDialog();
  const decline = useActionDialog();
  const [qty, setQty] = useState(String(quantity));
  const [note, setNote] = useState("");
  return (
    <div className="flex flex-wrap gap-2">
      <Dialog open={accept.open} onOpenChange={accept.setOpen}>
        <DialogTrigger asChild>
          <Button size={size} className={size === "sm" ? "h-8" : "h-9"}><Check className="size-4" aria-hidden /> Accept</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Accept this {kind}</DialogTitle>
            <DialogDescription>
              Accepting commits the quantity to this donation. If you accept less than offered, the remainder is relisted automatically.
            </DialogDescription>
          </DialogHeader>
          <ErrorText message={accept.error} />
          <Field label={`Quantity to accept (${unitLabel(unit)})`} description={`Up to ${quantity}.`} error={accept.fieldErrors.quantity?.[0]}>
            {(p) => <Input {...p} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className="h-10" />}
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => accept.setOpen(false)} disabled={accept.pending}>Cancel</Button>
            <Button
              disabled={accept.pending}
              onClick={() =>
                accept.run(
                  () => respondToOfferAction({ offerId, accept: true, quantity: qty }),
                  "Accepted. Next step: schedule the pickup.",
                  (data) => data?.donationId && router.push(`/app/donations/${data.donationId}`),
                )
              }
            >
              {accept.pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Accept
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={decline.open} onOpenChange={decline.setOpen}>
        <DialogTrigger asChild>
          <Button size={size} variant="outline" className={size === "sm" ? "h-8" : "h-9"}><X className="size-4" aria-hidden /> Decline</Button>
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline this {kind}</DialogTitle>
            <DialogDescription>The other organization will be notified. A short note helps them plan.</DialogDescription>
          </DialogHeader>
          <ErrorText message={decline.error} />
          <Field label="Note (optional)">
            {(p) => <Textarea {...p} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => decline.setOpen(false)} disabled={decline.pending}>Cancel</Button>
            <Button variant="destructive" disabled={decline.pending} onClick={() => decline.run(() => respondToOfferAction({ offerId, accept: false, note }), "Declined.")}>
              {decline.pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Decline
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------
export function SchedulePickupDialog({
  donationId,
  defaultValue,
  min,
  max,
  rescheduling,
  timezone,
}: {
  donationId: string;
  defaultValue: string;
  min: string;
  max: string;
  rescheduling: boolean;
  timezone: string;
}) {
  const d = useActionDialog();
  const [pickupAt, setPickupAt] = useState(defaultValue);
  const [notes, setNotes] = useState("");
  return (
    <Dialog open={d.open} onOpenChange={d.setOpen}>
      <DialogTrigger asChild>
        <Button variant={rescheduling ? "outline" : "default"} className="h-9">
          <CalendarClock className="size-4" aria-hidden /> {rescheduling ? "Reschedule pickup" : "Schedule pickup"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{rescheduling ? "Reschedule the pickup" : "Schedule the pickup"}</DialogTitle>
          <DialogDescription>Choose a time before the collection deadline. Times are in {timezone}.</DialogDescription>
        </DialogHeader>
        <ErrorText message={d.error} />
        <Field label="Pickup time" error={d.fieldErrors.pickupAt?.[0]}>
          {(p) => <Input {...p} type="datetime-local" min={min} max={max} value={pickupAt} onChange={(e) => setPickupAt(e.target.value)} className="h-10" />}
        </Field>
        <Field label="Notes (optional)">
          {(p) => <Textarea {...p} rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Vehicle, contact on arrival, entrance…" />}
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => d.setOpen(false)} disabled={d.pending}>Cancel</Button>
          <Button disabled={d.pending} onClick={() => d.run(() => schedulePickupAction({ donationId, pickupAt, notes }))}>
            {d.pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Save pickup time
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
export function ConfirmHandoverDialog({ donationId, quantity, unit, party }: { donationId: string; quantity: number; unit: string; party: "business" | "recipient" }) {
  const d = useActionDialog();
  const [qty, setQty] = useState(String(quantity));
  const [note, setNote] = useState("");
  const differs = Number(qty) !== quantity;
  return (
    <Dialog open={d.open} onOpenChange={d.setOpen}>
      <DialogTrigger asChild>
        <Button className="h-9">
          <PackageCheck className="size-4" aria-hidden /> {party === "recipient" ? "Confirm collection" : "Confirm handover"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{party === "recipient" ? "Confirm what you collected" : "Confirm what you handed over"}</DialogTitle>
          <DialogDescription>
            Both organizations confirm independently. The donation is counted as redistributed only when both have confirmed, using the lower of the two quantities.
          </DialogDescription>
        </DialogHeader>
        <ErrorText message={d.error} />
        <Field label={`Quantity (${unitLabel(unit)})`} description={`Agreed: ${quantity}.`} error={d.fieldErrors.quantity?.[0]}>
          {(p) => <Input {...p} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} className="h-10" />}
        </Field>
        <Field label={differs ? "Explain the difference" : "Notes (optional)"}>
          {(p) => <Textarea {...p} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={differs ? "e.g. Two trays were damaged in transit." : ""} />}
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => d.setOpen(false)} disabled={d.pending}>Cancel</Button>
          <Button
            disabled={d.pending || (differs && note.trim().length < 3)}
            onClick={() =>
              d.run(
                () => confirmHandoverAction({ donationId, quantity: qty, note }),
                (data) => (data.result === "completed" ? "Donation completed and recorded as redistributed." : "Confirmed. Waiting for the other organization to confirm."),
              )
            }
          >
            {d.pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
export function ReportIssueDialog({
  subjectType,
  subjectId,
  label = "Report a problem",
  variant = "ghost",
}: {
  subjectType: "listing" | "donation" | "organization" | "platform";
  subjectId?: string;
  label?: string;
  variant?: ButtonProps["variant"];
}) {
  const d = useActionDialog();
  const [category, setCategory] = useState<string>(subjectType === "donation" ? "no_show" : "other");
  const [description, setDescription] = useState("");
  return (
    <Dialog open={d.open} onOpenChange={d.setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} className="h-9 text-ink-muted">
          <Flag className="size-4" aria-hidden /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Report a problem</DialogTitle>
          <DialogDescription>Reports go to platform administrators. For urgent food-safety concerns, also contact the other organization directly.</DialogDescription>
        </DialogHeader>
        <ErrorText message={d.error} />
        <Field label="Category">
          {(p) => (
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{REPORT_CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
            </Select>
          )}
        </Field>
        <Field label="What happened?" description="At least 10 characters." error={d.fieldErrors.description?.[0]}>
          {(p) => <Textarea {...p} rows={4} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => d.setOpen(false)} disabled={d.pending}>Cancel</Button>
          <Button disabled={d.pending || description.trim().length < 10} onClick={() => d.run(() => reportIssueAction({ subjectType, subjectId, category, description }))}>
            {d.pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Submit report
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
