/**
 * Listing lifecycle — mirror of private.listing_status_transitions.
 * The database enforces these transitions (trigger food_listings_guard); this
 * module drives the UI and is verified against the database by an
 * integration test.
 */
export const LISTING_STATUSES = [
  "draft",
  "available",
  "reserved",
  "accepted",
  "pickup_scheduled",
  "handover_pending",
  "completed",
  "expired",
  "cancelled",
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const LISTING_TRANSITIONS: Record<ListingStatus, readonly ListingStatus[]> = {
  draft: ["available", "cancelled"],
  available: ["reserved", "accepted", "expired", "cancelled"],
  reserved: ["available", "accepted", "expired", "cancelled"],
  accepted: ["pickup_scheduled", "available", "expired", "cancelled"],
  pickup_scheduled: ["handover_pending", "available", "expired", "cancelled"],
  handover_pending: ["completed", "cancelled"],
  completed: [],
  expired: [],
  cancelled: [],
};

export function canTransitionListing(from: ListingStatus, to: ListingStatus): boolean {
  return LISTING_TRANSITIONS[from].includes(to);
}

export const LISTING_STATUS_META: Record<
  ListingStatus,
  { label: string; tone: "neutral" | "info" | "success" | "warning" | "danger" | "brand"; description: string }
> = {
  draft: { label: "Draft", tone: "neutral", description: "Not yet visible to recipients." },
  available: { label: "Available", tone: "brand", description: "Visible to eligible, verified recipients." },
  reserved: { label: "Reserved", tone: "info", description: "An offer or request is awaiting a response." },
  accepted: { label: "Accepted", tone: "info", description: "A recipient has accepted. Pickup needs scheduling." },
  pickup_scheduled: { label: "Pickup scheduled", tone: "info", description: "Collection time agreed." },
  handover_pending: {
    label: "Handover pending",
    tone: "warning",
    description: "One party has confirmed the handover; waiting for the other.",
  },
  completed: { label: "Completed", tone: "success", description: "Handover confirmed by both organizations." },
  expired: { label: "Expired", tone: "danger", description: "The collection deadline passed before collection." },
  cancelled: { label: "Cancelled", tone: "neutral", description: "Withdrawn by the business or an administrator." },
};

/** Listing states in which the business may still edit content. */
export function isListingEditable(status: ListingStatus): boolean {
  return status === "draft" || status === "available";
}

/** Open = discoverable by recipients and able to receive offers/requests. */
export function isListingOpen(status: ListingStatus, deadline: Date, now: Date = new Date()): boolean {
  return (status === "available" || status === "reserved") && deadline.getTime() > now.getTime();
}

export function isListingCancellable(status: ListingStatus): boolean {
  return status === "draft" || status === "available" || status === "reserved";
}

export function isTerminalListing(status: ListingStatus): boolean {
  return LISTING_TRANSITIONS[status].length === 0;
}
