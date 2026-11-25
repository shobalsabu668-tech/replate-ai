/**
 * Donation lifecycle — mirror of private.donation_status_transitions.
 *
 *   accepted ──► pickup_scheduled ──► handover_pending ──► completed
 *       │               │                    │
 *       └──► cancelled ◄┘                    └──► cancelled (administrator only)
 *
 * A donation is only counted as redistributed when it is `completed`, which
 * requires BOTH the business and the recipient to confirm the handover.
 */
export const DONATION_STATUSES = ["accepted", "pickup_scheduled", "handover_pending", "completed", "cancelled"] as const;
export type DonationStatus = (typeof DONATION_STATUSES)[number];

export const DONATION_TRANSITIONS: Record<DonationStatus, readonly DonationStatus[]> = {
  accepted: ["pickup_scheduled", "cancelled"],
  pickup_scheduled: ["handover_pending", "cancelled"],
  handover_pending: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export function canTransitionDonation(from: DonationStatus, to: DonationStatus): boolean {
  return DONATION_TRANSITIONS[from].includes(to);
}

export const DONATION_STATUS_META: Record<
  DonationStatus,
  { label: string; tone: "neutral" | "info" | "success" | "warning" | "danger" | "brand" }
> = {
  accepted: { label: "Accepted", tone: "info" },
  pickup_scheduled: { label: "Pickup scheduled", tone: "info" },
  handover_pending: { label: "Handover pending", tone: "warning" },
  completed: { label: "Completed", tone: "success" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export type DonationParty = "business" | "recipient";

export interface DonationActionState {
  status: DonationStatus;
  party: DonationParty;
  confirmedParties: DonationParty[];
}

/** Which workflow actions the viewing party can take right now. */
export function availableDonationActions(state: DonationActionState) {
  const { status, party, confirmedParties } = state;
  const hasConfirmed = confirmedParties.includes(party);
  return {
    canSchedule: status === "accepted" || status === "pickup_scheduled",
    canConfirmHandover: (status === "pickup_scheduled" || status === "handover_pending") && !hasConfirmed,
    canCancel: status === "accepted" || status === "pickup_scheduled",
    awaitingOtherParty: status === "handover_pending" && hasConfirmed,
  };
}

export const OFFER_STATUSES = ["pending", "accepted", "declined", "withdrawn", "expired", "superseded"] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const OFFER_STATUS_META: Record<
  OfferStatus,
  { label: string; tone: "neutral" | "info" | "success" | "warning" | "danger" | "brand" }
> = {
  pending: { label: "Pending", tone: "warning" },
  accepted: { label: "Accepted", tone: "success" },
  declined: { label: "Declined", tone: "neutral" },
  withdrawn: { label: "Withdrawn", tone: "neutral" },
  expired: { label: "Expired", tone: "danger" },
  superseded: { label: "Allocated elsewhere", tone: "neutral" },
};
