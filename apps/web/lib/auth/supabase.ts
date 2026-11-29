import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import type { AuthProvider, AuthResult, SessionUser } from "./types";

/**
 * Supabase Auth adapter (production). Sessions live in Supabase's SSR cookies;
 * proxy.ts refreshes them on navigation. Identity is established with
 * `getClaims()`, which verifies the JWT signature (locally for asymmetric
 * signing keys, otherwise against the Auth server).
 */
export async function createSupabaseServerClient() {
  const env = getEnv();
  const store = await cookies();
  return createServerClient(env.SUPABASE_URL!, env.SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (toSet) => {
        try {
          toSet.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Called from a Server Component, where cookies are read-only.
          // proxy.ts refreshes the session, so this is safe to ignore.
        }
      },
    },
  });
}

function friendly(message: string | undefined): string {
  const m = (message ?? "").toLowerCase();
  if (m.includes("invalid login credentials")) return "Incorrect email or password.";
  if (m.includes("email not confirmed")) return "Confirm your email address before signing in — check your inbox.";
  if (m.includes("already registered") || m.includes("already been registered")) {
    return "An account with this email already exists. Try signing in.";
  }
  if (m.includes("password") && (m.includes("weak") || m.includes("short") || m.includes("characters"))) {
    return "Choose a stronger password (at least 10 characters with letters and numbers).";
  }
  if (m.includes("rate limit") || m.includes("too many")) return "Too many attempts. Please wait a few minutes and try again.";
  if (m.includes("same") && m.includes("password")) return "Choose a password different from your current one.";
  if (m.includes("session") || m.includes("expired")) return "This link is invalid or has expired. Request a new one.";
  return "Authentication failed. Please try again.";
}

export const supabaseAuthProvider: AuthProvider = {
  mode: "supabase",

  async getUser(): Promise<SessionUser | null> {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims?.sub) return null;
    return { id: data.claims.sub, email: String(data.claims.email ?? "") };
  },

  async signUp({ email, password, fullName }) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim().toLowerCase(),
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: `${getEnv().APP_URL}/auth/confirm?next=/onboarding`,
      },
    });
    if (error) {
      // With email confirmation enabled (the default), Supabase answers sign-ups
      // for existing addresses like new ones. If confirmation is disabled it
      // reports "already registered"; answer the same way so the form never
      // reveals which addresses have accounts.
      if (error.code === "user_already_exists" || /already (been )?registered/i.test(error.message ?? "")) {
        return { ok: true, needsEmailConfirmation: true };
      }
      logger.warn("supabase signUp failed", { status: error.status, code: error.code });
      return { ok: false, error: friendly(error.message) };
    }
    return { ok: true, needsEmailConfirmation: !data.session };
  },

  async signIn({ email, password }): Promise<AuthResult> {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    return error ? { ok: false, error: friendly(error.message) } : { ok: true };
  },

  async signOut() {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  },

  async requestPasswordReset(email: string) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${getEnv().APP_URL}/auth/confirm?next=/reset-password`,
    });
    if (error) logger.warn("supabase resetPasswordForEmail failed", { status: error.status, code: error.code });
  },

  async completePasswordReset({ password }): Promise<AuthResult> {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getClaims();
    if (!data?.claims?.sub) return { ok: false, error: "This reset link is invalid or has expired. Request a new one." };
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return { ok: false, error: friendly(error.message) };
    await supabase.auth.signOut({ scope: "others" });
    return { ok: true };
  },

  async changePassword({ email, currentPassword, newPassword }): Promise<AuthResult> {
    const supabase = await createSupabaseServerClient();
    const verify = await supabase.auth.signInWithPassword({ email, password: currentPassword });
    if (verify.error) return { ok: false, error: "Your current password is incorrect." };
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { ok: false, error: friendly(error.message) };
    await supabase.auth.signOut({ scope: "others" });
    return { ok: true };
  },
};
