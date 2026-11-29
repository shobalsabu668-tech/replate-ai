"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actionOrg, actionUser } from "@/lib/auth/guards";
import { parseInput, runAction, ValidationFailure } from "@/lib/actions";
import { BUSINESS_TYPE_VALUES, RECIPIENT_TYPE_VALUES } from "@/lib/domain/constants";
import { DomainError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  organizationOnboardingSchema,
  organizationProfileSchema,
  profileSchema,
  recipientCapabilitiesSchema,
  reportIssueSchema,
} from "@/lib/validation";
import { reportIssue } from "@/services/donations";
import {
  createOrganization,
  updateOrganizationProfile,
  updateProfileName,
  updateRecipientCapabilities,
} from "@/services/organizations";

export async function createOrganizationAction(raw: unknown) {
  const result = await runAction(async () => {
    const ctx = await actionUser();
    if (ctx.organization) throw new DomainError("already_member", "Your account already belongs to an organization.");
    await enforceRateLimit("signup", `org:${ctx.user.id}`);
    const input = parseInput(organizationOnboardingSchema, raw);
    const id = await createOrganization(ctx, input);
    return { id, kind: input.kind };
  });
  if (result.ok) redirect(result.data.kind === "business" ? "/app/business/overview?welcome=1" : "/app/recipient/overview?welcome=1");
  return result;
}

export async function updateOrganizationAction(raw: unknown) {
  const result = await runAction(async () => {
    const ctx = await actionOrg();
    if (ctx.memberRole === "staff") throw new DomainError("not_authorized", "Only owners and managers can edit organization details.", 403);
    const input = parseInput(organizationProfileSchema, raw);
    const allowedTypes: readonly string[] = ctx.organization.kind === "business" ? BUSINESS_TYPE_VALUES : RECIPIENT_TYPE_VALUES;
    if (!allowedTypes.includes(input.orgType)) {
      throw new ValidationFailure({ orgType: ["Choose a type that matches your organization's role."] });
    }
    const { returnedToReview } = await updateOrganizationProfile(ctx, input);
    revalidatePath("/app", "layout");
    return { returnedToReview };
  }, "Organization details saved.");
  if (result.ok && result.data.returnedToReview) {
    result.message =
      "Saved. Because the name, type or location changed, a platform administrator will verify your organization again. Publishing, offers and requests are paused until then.";
  }
  return result;
}

export async function updateCapabilitiesAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg("recipient");
    if (ctx.memberRole === "staff") throw new DomainError("not_authorized", "Only owners and managers can edit receiving capabilities.", 403);
    const input = parseInput(recipientCapabilitiesSchema, raw);
    await updateRecipientCapabilities(ctx, input);
    revalidatePath("/app", "layout");
    return null;
  }, "Receiving capabilities saved. Matching now uses the new settings.");
}

export async function updateProfileAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionUser();
    const input = parseInput(profileSchema, raw);
    await updateProfileName(ctx, input.fullName);
    revalidatePath("/app", "layout");
    return null;
  }, "Profile updated.");
}

export async function reportIssueAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionOrg();
    await enforceRateLimit("mutation", ctx.user.id);
    const input = parseInput(reportIssueSchema, raw);
    return reportIssue(ctx, input);
  }, "Thank you. A platform administrator will review your report.");
}
