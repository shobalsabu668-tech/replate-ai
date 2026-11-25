"use server";

import { revalidatePath } from "next/cache";
import { actionOrg } from "@/lib/auth/guards";
import { parseInput, runAction } from "@/lib/actions";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  cancelDonationSchema,
  confirmHandoverSchema,
  createOfferSchema,
  createRequestSchema,
  respondOfferSchema,
  schedulePickupSchema,
  withdrawOfferSchema,
} from "@/lib/validation";
import {
  cancelDonation,
  confirmHandover,
  createOffer,
  createRequest,
  respondToOffer,
  schedulePickup,
  withdrawOffer,
} from "@/services/donations";

function revalidateAll(listingId?: string, donationId?: string | null) {
  revalidatePath("/app", "layout");
  if (listingId) revalidatePath(`/app/business/surplus/${listingId}`);
  if (donationId) revalidatePath(`/app/donations/${donationId}`);
}

export async function createOfferAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    await enforceRateLimit("mutation", ctx.user.id);
    const input = parseInput(createOfferSchema, raw);
    const id = await createOffer(ctx, input);
    revalidateAll(input.listingId);
    return { id };
  }, "Offer sent. The recipient has been notified.");
}

export async function createRequestAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg("recipient");
    await enforceRateLimit("mutation", ctx.user.id);
    const input = parseInput(createRequestSchema, raw);
    const id = await createRequest(ctx, input);
    revalidateAll(input.listingId);
    revalidatePath(`/app/recipient/listings/${input.listingId}`);
    return { id };
  }, "Request sent. The business has been notified.");
}

export async function respondToOfferAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg();
    await enforceRateLimit("mutation", ctx.user.id);
    const input = parseInput(respondOfferSchema, raw);
    const donationId = await respondToOffer(ctx, input);
    revalidateAll(undefined, donationId);
    return { donationId };
  });
}

export async function withdrawOfferAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg();
    const input = parseInput(withdrawOfferSchema, raw);
    await withdrawOffer(ctx, input);
    revalidateAll();
    return null;
  }, "Withdrawn.");
}

export async function schedulePickupAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg();
    const input = parseInput(schedulePickupSchema, raw);
    await schedulePickup(ctx, input);
    revalidateAll(undefined, input.donationId);
    return null;
  }, "Pickup scheduled. The other organization has been notified.");
}

export async function confirmHandoverAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg();
    const input = parseInput(confirmHandoverSchema, raw);
    const result = await confirmHandover(ctx, input);
    revalidateAll(undefined, input.donationId);
    return { result };
  });
}

export async function cancelDonationAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg();
    const input = parseInput(cancelDonationSchema, raw);
    await cancelDonation(ctx, input);
    revalidateAll(undefined, input.donationId);
    return null;
  }, "Donation cancelled. The other organization has been notified.");
}
