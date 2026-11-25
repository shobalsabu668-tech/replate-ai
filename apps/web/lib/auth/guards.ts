import "server-only";
import { redirect } from "next/navigation";
import { DomainError } from "@/lib/errors";
import type { OrganizationKind } from "@/lib/domain/constants";
import { getAppContext, type AppContext, type OrganizationSummary } from "./index";

/**
 * Authorisation guards. Page guards redirect; action guards throw DomainError
 * so server actions can return a safe error. These are an application-level
 * check — the database independently enforces the same rules through RLS and
 * the workflow functions.
 */

export type OrgContext = AppContext & { organization: OrganizationSummary };

export async function requireUser(next?: string): Promise<AppContext> {
  const ctx = await getAppContext();
  if (!ctx) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return ctx;
}

export async function requireOrganization(next?: string): Promise<OrgContext> {
  const ctx = await requireUser(next);
  if (!ctx.organization) {
    if (ctx.profile.isPlatformAdmin) redirect("/admin");
    redirect("/onboarding");
  }
  return ctx as OrgContext;
}

export async function requireOrgKind(kind: OrganizationKind, next?: string): Promise<OrgContext> {
  const ctx = await requireOrganization(next);
  if (ctx.organization.kind !== kind) redirect("/unauthorized");
  return ctx;
}

export async function requireAdmin(): Promise<AppContext> {
  const ctx = await requireUser("/admin");
  if (!ctx.profile.isPlatformAdmin) redirect("/unauthorized");
  return ctx;
}

// ---------------------------------------------------------------------------
// Server action guards
// ---------------------------------------------------------------------------
export async function actionUser(): Promise<AppContext> {
  const ctx = await getAppContext();
  if (!ctx) throw new DomainError("not_authenticated", "Your session has expired. Please sign in again.", 401);
  return ctx;
}

export async function actionOrg(kind?: OrganizationKind): Promise<OrgContext> {
  const ctx = await actionUser();
  if (!ctx.organization) throw new DomainError("no_organization", "Set up your organization first.", 403);
  if (kind && ctx.organization.kind !== kind) {
    throw new DomainError("not_authorized", "This action is not available to your organization type.", 403);
  }
  if (ctx.organization.status === "suspended" || ctx.organization.status === "rejected") {
    throw new DomainError("organization_inactive", "Your organization is not active on the platform.", 403);
  }
  return ctx as OrgContext;
}

export async function actionAdmin(): Promise<AppContext> {
  const ctx = await actionUser();
  if (!ctx.profile.isPlatformAdmin) throw new DomainError("not_authorized", "Administrator access required.", 403);
  return ctx;
}

export function homePathFor(ctx: AppContext | null): string {
  if (!ctx) return "/login";
  if (!ctx.organization) return ctx.profile.isPlatformAdmin ? "/admin" : "/onboarding";
  return ctx.organization.kind === "business" ? "/app/business/overview" : "/app/recipient/overview";
}
