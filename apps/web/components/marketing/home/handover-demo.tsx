"use client";

import { useEffect, useId, useState } from "react";
import { Check, RotateCcw } from "lucide-react";
import { DONATION_STATUS_META, type DonationStatus } from "@/lib/domain/donation-lifecycle";
import { cn } from "@/lib/utils";
import { stageStore } from "../stage/stage-store";

const LISTED = 24;

interface Party {
  quantity: number;
  confirmed: boolean;
}

/**
 * Dual confirmation, as the app implements it (api.confirm_handover): the
 * first confirmation moves the donation to "Handover pending", the second
 * completes it, and the redistributed quantity is the lower of the two,
 * recorded once. Confirming also closes the ring on the recipient's plate.
 */
export function HandoverDemo() {
  const id = useId();
  const [business, setBusiness] = useState<Party>({ quantity: 24, confirmed: false });
  const [recipient, setRecipient] = useState<Party>({ quantity: 23, confirmed: false });

  const touched = business.confirmed || recipient.confirmed;
  useEffect(() => {
    stageStore.set({ handover: touched ? { business: business.confirmed, recipient: recipient.confirmed } : null });
  }, [touched, business.confirmed, recipient.confirmed]);
  useEffect(() => () => stageStore.set({ handover: null }), []);

  const status: DonationStatus =
    business.confirmed && recipient.confirmed ? "completed" : touched ? "handover_pending" : "pickup_scheduled";
  const verified = Math.min(business.quantity, recipient.quantity);
  const discrepancy = Math.abs(business.quantity - recipient.quantity);

  const row = (
    who: "business" | "recipient",
    party: Party,
    set: (p: Party) => void,
    copy: { org: string; field: string; action: string },
  ) => (
    <div className="grid gap-3 border-t border-porcelain/10 px-5 py-4 sm:grid-cols-[1fr_auto] sm:items-end">
      <label className="grid gap-1.5 text-sm">
        <span className="text-porcelain/60">
          <span className="text-porcelain">{copy.org}</span> · {copy.field}
        </span>
        <span className="flex items-center gap-2">
          <input
            id={`${id}-${who}`}
            type="number"
            inputMode="numeric"
            min={0}
            max={LISTED}
            value={party.quantity}
            disabled={party.confirmed}
            onChange={(e) => set({ ...party, quantity: Math.max(0, Math.min(LISTED, Number(e.target.value) || 0)) })}
            className="h-10 w-20 rounded-lg border border-porcelain/20 bg-stage-950 px-3 font-mono text-porcelain outline-none focus-visible:outline-2 focus-visible:outline-lime disabled:opacity-60"
          />
          <span className="text-porcelain/60">portions</span>
        </span>
      </label>
      <button
        type="button"
        onClick={() => set({ ...party, confirmed: true })}
        disabled={party.confirmed}
        className={cn(
          "inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime",
          party.confirmed ? "bg-lime/15 text-lime" : "bg-lime text-forest hover:bg-porcelain",
        )}
      >
        {party.confirmed ? <Check className="size-4" aria-hidden /> : null}
        {party.confirmed ? "Confirmed" : copy.action}
      </button>
    </div>
  );

  return (
    <div role="group" aria-label="Try confirming an example donation" className="mt-8 overflow-hidden rounded-[1.25rem] border border-porcelain/12 bg-stage-900 text-porcelain shadow-[0_30px_80px_-40px_rgb(0_0_0/0.8)]">
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <div>
          <p className="mk-eyebrow text-porcelain/50">Try it · example donation</p>
          <p className="mt-1.5 text-sm text-porcelain/85">Vegetable biryani · {LISTED} portions accepted by the community kitchen</p>
        </div>
        <p
          aria-live="polite"
          className={cn(
            "shrink-0 rounded-full border px-3 py-1 font-mono text-[0.7rem] uppercase tracking-wider",
            status === "completed" ? "border-lime/50 text-lime" : status === "handover_pending" ? "border-saffron/50 text-saffron" : "border-porcelain/20 text-porcelain/70",
          )}
        >
          {DONATION_STATUS_META[status].label}
        </p>
      </div>
      {row("business", business, setBusiness, { org: "Food business", field: "amount handed over", action: "Confirm handover" })}
      {row("recipient", recipient, setRecipient, { org: "Recipient", field: "amount received", action: "Confirm it arrived" })}
      <div aria-live="polite" className="border-t border-porcelain/10 bg-stage-950/40 px-5 py-4 text-sm">
        {status === "completed" ? (
          <p className="leading-relaxed">
            <span className="font-display text-2xl text-lime">{verified} portions</span>{" "}
            <span className="text-porcelain/80">rescued: confirmed by both sides, counted once.</span>
            {discrepancy > 0 && (
              <span className="mt-1 block text-porcelain/60">
                The smaller of the two numbers counts. The {discrepancy}-portion difference is kept on record.
              </span>
            )}
          </p>
        ) : (
          <p className="text-porcelain/70">
            Not counted yet.{" "}
            {touched
              ? `Waiting for the ${business.confirmed ? "recipient" : "business"} to confirm.`
              : "Food that's only posted or promised never counts as rescued."}
          </p>
        )}
        {touched && (
          <button
            type="button"
            onClick={() => {
              setBusiness({ quantity: 24, confirmed: false });
              setRecipient({ quantity: 23, confirmed: false });
            }}
            className="mt-3 inline-flex items-center gap-2 rounded-full border border-porcelain/20 px-3.5 py-1.5 text-xs text-porcelain/80 outline-none hover:border-porcelain/45 focus-visible:outline-2 focus-visible:outline-lime"
          >
            <RotateCcw className="size-3.5" aria-hidden /> Start again
          </button>
        )}
      </div>
    </div>
  );
}
