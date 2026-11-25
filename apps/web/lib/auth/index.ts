import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import { withUser } from "@/lib/db";
import { getEnv } from "@/lib/env";
import type { OrganizationKind, OrganizationStatus } from "@/lib/domain/constants";
import { localAuthProvider } from "./local";
import { supabaseAuthProvider } from "./supabase";
import type { AuthProvider, SessionUser } from "./types";

export function getAuthProvider(): AuthProvider {
  return getEnv().authProvider === "supabase" ? supabaseAuthProvider : localAuthProvider;
}

/**
 * The verified session user for this request (memoised per request).
 * `connection()` marks every caller as request-time so authentication and its
 * configuration are never evaluated during static prerendering at build time.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  await connection();
  return getAuthProvider().getUser();
});

export interface OrganizationSummary {
  id: string;
  kind: OrganizationKind;
  name: string;
  orgType: string;
  status: OrganizationStatus;
  statusReason: string | null;
  city: string;
  timezone: string;
  latitude: number | null;
  longitude: number | null;
  addressLine: string;
  postalCode: string;
  isDemo: boolean;
}

export interface AppContext {
  user: SessionUser;
  profile: { id: string; email: string; fullName: string | null; isPlatformAdmin: boolean };
  organization: OrganizationSummary | null;
  memberRole: "owner" | "manager" | "staff" | null;
}

/**
 * Profile + organisation membership for the signed-in user, loaded through
 * RLS. Returns null when signed out (or the account no longer exists).
 */
export const getAppContext = cache(async (): Promise<AppContext | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  return withUser(user.id, async (tx) => {
    const [profile] = await tx<AppContext["profile"][]>`
      select id, email, full_name, is_platform_admin from public.profiles where id = ${user.id}`;
    if (!profile) return null;
    const [org] = await tx<(OrganizationSummary & { memberRole: AppContext["memberRole"] })[]>`
      select o.id, o.kind, o.name, o.org_type, o.status, o.status_reason, o.city, o.timezone,
             o.latitude, o.longitude, o.address_line, o.postal_code, o.is_demo, m.role as member_role
      from public.organization_members m
      join public.organizations o on o.id = m.organization_id
      where m.user_id = ${user.id}`;
    const { memberRole, ...organization } = org ?? ({} as OrganizationSummary & { memberRole: null });
    return {
      user,
      profile,
      organization: org ? (organization as OrganizationSummary) : null,
      memberRole: org ? memberRole : null,
    };
  });
});

export type { SessionUser } from "./types";
