"use server";

import { revalidatePath } from "next/cache";
import { actionAdmin } from "@/lib/auth/guards";
import { parseInput, runAction } from "@/lib/actions";
import {
  adminCancelDonationSchema,
  adminCancelListingSchema,
  adminIssueSchema,
  adminOrganizationStatusSchema,
  matchWeightsSchema,
  offerExpirySchema,
} from "@/lib/validation";
import {
  adminCancelDonation,
  adminCancelListing,
  setOrganizationStatus,
  updateReport,
  updateSetting,
} from "@/services/admin";

/**
 * Administrator actions. actionAdmin() checks the profile flag; the api.admin_*
 * database functions independently re-check private.is_admin().
 */
export async function setOrganizationStatusAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionAdmin();
    const input = parseInput(adminOrganizationStatusSchema, raw);
    await setOrganizationStatus(ctx, input.organizationId, input.status, input.notes);
    revalidatePath("/admin", "layout");
    return null;
  }, "Organization status updated and the organization notified.");
}

export async function adminCancelListingAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionAdmin();
    const input = parseInput(adminCancelListingSchema, raw);
    await adminCancelListing(ctx, input.listingId, input.reason);
    revalidatePath("/admin", "layout");
    return null;
  }, "Listing removed and the business notified.");
}

export async function adminCancelDonationAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionAdmin();
    const input = parseInput(adminCancelDonationSchema, raw);
    await adminCancelDonation(ctx, input.donationId, input.reason);
    revalidatePath("/admin", "layout");
    return null;
  }, "Donation cancelled and both organizations notified.");
}

export async function updateIssueAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionAdmin();
    const input = parseInput(adminIssueSchema, raw);
    await updateReport(ctx, input.issueId, input.status, input.note);
    revalidatePath("/admin", "layout");
    return null;
  }, "Report updated.");
}

export async function updateMatchWeightsAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionAdmin();
    const weights = parseInput(matchWeightsSchema, raw);
    await updateSetting(ctx, "match_weights", weights);
    revalidatePath("/admin/settings");
    return null;
  }, "Match AI weights updated. New rankings use them immediately.");
}

export async function updateOfferExpiryAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionAdmin();
    const { hours } = parseInput(offerExpirySchema, raw);
    await updateSetting(ctx, "offer_expiry_hours", hours);
    revalidatePath("/admin/settings");
    return null;
  }, "Offer expiry updated.");
}
