"use server";

import { redirect } from "next/navigation";
import { getAuthProvider } from "@/lib/auth";
import { actionUser } from "@/lib/auth/guards";
import { parseInput, runAction } from "@/lib/actions";
import { DomainError } from "@/lib/errors";
import { checkRateLimit, clientIp, enforceRateLimit } from "@/lib/rate-limit";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signUpSchema,
} from "@/lib/validation";

import { safeRedirectPath as safeNext } from "@/lib/safe-redirect";

export async function signUpAction(raw: unknown) {
  const result = await runAction(async () => {
    const input = parseInput(signUpSchema, raw);
    await enforceRateLimit("signup", await clientIp());
    const res = await getAuthProvider().signUp({ email: input.email, password: input.password, fullName: input.fullName });
    if (!res.ok) throw new DomainError("signup_failed", res.error);
    return { needsEmailConfirmation: res.needsEmailConfirmation };
  });
  if (result.ok && !result.data.needsEmailConfirmation) redirect("/onboarding");
  return result;
}

export async function signInAction(raw: unknown) {
  let next: string | null = null;
  const result = await runAction(async () => {
    const input = parseInput(loginSchema, raw);
    next = safeNext(input.next);
    const ip = await clientIp();
    await enforceRateLimit("login", `${ip}:${input.email}`);
    await enforceRateLimit("loginAccount", input.email);
    await enforceRateLimit("loginIp", ip);
    const res = await getAuthProvider().signIn({ email: input.email, password: input.password });
    if (!res.ok) throw new DomainError("login_failed", res.error, 401);
    return null;
  });
  if (result.ok) redirect(next ?? "/app");
  return result;
}

export async function signOutAction() {
  await getAuthProvider().signOut();
  redirect("/");
}

export async function forgotPasswordAction(raw: unknown) {
  return runAction(async () => {
    const input = parseInput(forgotPasswordSchema, raw);
    await enforceRateLimit("passwordReset", await clientIp());
    // Per account too, so nobody can flood one person's inbox from many IPs.
    // Exceeding it looks exactly like success, to avoid revealing accounts.
    if (!(await checkRateLimit("passwordResetAccount", input.email))) return null;
    await getAuthProvider().requestPasswordReset(input.email);
    return null;
  }, "If an account exists for that email, a password reset link has been sent.");
}

export async function resetPasswordAction(raw: unknown) {
  const result = await runAction(async () => {
    const input = parseInput(resetPasswordSchema, raw);
    await enforceRateLimit("passwordReset", await clientIp());
    const res = await getAuthProvider().completePasswordReset({ token: input.token, password: input.password });
    if (!res.ok) throw new DomainError("reset_failed", res.error);
    return null;
  });
  if (result.ok) redirect("/login?reset=1");
  return result;
}

export async function changePasswordAction(raw: unknown) {
  return runAction(async () => {
    const ctx = await actionUser();
    const input = parseInput(changePasswordSchema, raw);
    await enforceRateLimit("login", `password:${ctx.user.id}`);
    const res = await getAuthProvider().changePassword({
      userId: ctx.user.id,
      email: ctx.profile.email,
      currentPassword: input.currentPassword,
      newPassword: input.newPassword,
    });
    if (!res.ok) throw new DomainError("password_change_failed", res.error);
    return null;
  }, "Your password has been changed.");
}
