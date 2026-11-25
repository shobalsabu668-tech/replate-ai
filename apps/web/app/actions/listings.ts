"use server";

import { revalidatePath } from "next/cache";
import { actionOrg } from "@/lib/auth/guards";
import { parseInput, runAction } from "@/lib/actions";
import { enforceRateLimit } from "@/lib/rate-limit";
import { cancelListingSchema, listingSchema, uuid } from "@/lib/validation";
import { cancelListing, createListing, deleteListingImage, publishListing, updateListing } from "@/services/listings";

function revalidateListing(id?: string) {
  revalidatePath("/app/business/surplus");
  revalidatePath("/app/business/overview");
  if (id) revalidatePath(`/app/business/surplus/${id}`);
}

export async function createListingAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    await enforceRateLimit("mutation", ctx.user.id);
    const input = parseInput(listingSchema, raw);
    const result = await createListing(ctx, input);
    revalidateListing(result.id);
    return result;
  });
}

export async function updateListingAction(id: string, raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    const listingId = parseInput(uuid, id);
    const input = parseInput(listingSchema, raw);
    await updateListing(ctx, listingId, input);
    revalidateListing(listingId);
    return { id: listingId };
  }, "Listing updated.");
}

export async function publishListingAction(id: string) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    const listingId = parseInput(uuid, id);
    await publishListing(ctx, listingId);
    revalidateListing(listingId);
    return null;
  }, "Listing published to eligible recipients.");
}

export async function cancelListingAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    const input = parseInput(cancelListingSchema, raw);
    await cancelListing(ctx, input.listingId, input.reason);
    revalidateListing(input.listingId);
    return null;
  }, "Listing cancelled. Any pending offers were withdrawn.");
}

export async function deleteListingImageAction(imageId: string, listingId: string) {
  return runAction(async () => {
    const ctx = await actionOrg("business");
    await deleteListingImage(ctx, parseInput(uuid, imageId));
    revalidateListing(parseInput(uuid, listingId));
    return null;
  }, "Photo removed.");
}
