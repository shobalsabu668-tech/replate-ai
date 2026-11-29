import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { withSystem } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { DomainError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { SESSION_COOKIE, type AuthProvider, type AuthResult, type SessionUser } from "./types";

/**
 * LOCAL DEVELOPMENT AUTH ADAPTER.
 *
 * Used when Supabase credentials are not configured. It stores bcrypt password
 * hashes in the same `auth.users` table shape Supabase uses (provided locally
 * by supabase/local/000_supabase_shim.sql) and issues an HS256-signed,
 * httpOnly session cookie. It has no email delivery: password-reset links are
 * written to the server log. Production deployments should use Supabase Auth.
 */
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const BCRYPT_COST = 11;
// Hash compared against when the email does not exist, so response timing does not reveal accounts.
let dummyHash: string | null = null;
const getDummyHash = () => (dummyHash ??= bcrypt.hashSync(randomBytes(16).toString("hex"), BCRYPT_COST));

function secretKey(): Uint8Array {
  return new TextEncoder().encode(getEnv().LOCAL_AUTH_SECRET);
}

/** A short fingerprint of the password hash: changing the password invalidates old sessions. */
function sessionVersion(encryptedPassword: string): string {
  return createHash("sha256").update(encryptedPassword).digest("base64url").slice(0, 16);
}

async function issueSession(user: { id: string; email: string; encryptedPassword: string }) {
  const token = await new SignJWT({ email: user.email, sv: sessionVersion(user.encryptedPassword) })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer("replate-local")
    .setAudience("replate")
    // Session id: signing out records it in local_auth.revoked_sessions, so a
    // copied cookie stops working once its owner signs out.
    .setJti(randomBytes(16).toString("base64url"))
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secretKey());
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: getEnv().APP_URL.startsWith("https://"),
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

function normaliseEmail(email: string) {
  return email.trim().toLowerCase();
}

export const localAuthProvider: AuthProvider = {
  mode: "local",

  async getUser(): Promise<SessionUser | null> {
    const token = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, secretKey(), { issuer: "replate-local", audience: "replate" });
      if (!payload.sub || !payload.jti) return null;
      const row = await withSystem(async (tx) => {
        const [u] = await tx<{ email: string; encryptedPassword: string; revoked: boolean }[]>`
          select u.email, u.encrypted_password,
                 exists (select 1 from local_auth.revoked_sessions r where r.jti = ${payload.jti!}) as revoked
          from auth.users u where u.id = ${payload.sub!}`;
        return u;
      });
      if (!row || row.revoked || sessionVersion(row.encryptedPassword) !== payload.sv) return null;
      return { id: payload.sub, email: row.email };
    } catch {
      return null;
    }
  },

  async signUp({ email, password, fullName }) {
    const normalised = normaliseEmail(email);
    const hash = await bcrypt.hash(password, BCRYPT_COST);
    let created: { id: string } | undefined;
    try {
      created = await withSystem(async (tx) => {
        const existing = await tx`select 1 from auth.users where email = ${normalised}`;
        if (existing.length > 0) return undefined;
        const [u] = await tx<{ id: string }[]>`
          insert into auth.users (email, encrypted_password, email_confirmed_at, raw_user_meta_data, aud, role)
          values (${normalised}, ${hash}, now(), ${tx.json({ full_name: fullName })}, 'authenticated', 'authenticated')
          returning id`;
        return u;
      });
    } catch (error) {
      // A concurrent sign-up for the same address won the race.
      if (!(error instanceof DomainError && error.code === "conflict")) throw error;
    }
    if (!created) {
      // Respond exactly as Supabase does with email confirmation enabled, so the
      // sign-up form never reveals which addresses already have accounts.
      logger.info("local-auth: sign-up for an existing account; no account created (development only — no email is sent)");
      return { ok: true, needsEmailConfirmation: true };
    }
    await issueSession({ id: created.id, email: normalised, encryptedPassword: hash });
    return { ok: true, needsEmailConfirmation: false };
  },

  async signIn({ email, password }): Promise<AuthResult> {
    const normalised = normaliseEmail(email);
    const user = await withSystem(async (tx) => {
      const [u] = await tx<{ id: string; email: string; encryptedPassword: string | null }[]>`
        select id, email, encrypted_password from auth.users where email = ${normalised}`;
      return u;
    });
    const valid = await bcrypt.compare(password, user?.encryptedPassword ?? getDummyHash());
    if (!user || !user.encryptedPassword || !valid) return { ok: false, error: "Incorrect email or password." };
    await withSystem((tx) => tx`update auth.users set last_sign_in_at = now() where id = ${user.id}`);
    await issueSession({ id: user.id, email: user.email, encryptedPassword: user.encryptedPassword });
    return { ok: true };
  },

  async signOut() {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    store.delete(SESSION_COOKIE);
    if (!token) return;
    try {
      const { payload } = await jwtVerify(token, secretKey(), { issuer: "replate-local", audience: "replate" });
      if (!payload.jti || !payload.exp) return;
      const expiresAt = new Date(payload.exp * 1000);
      await withSystem(async (tx) => {
        await tx`
          insert into local_auth.revoked_sessions (jti, expires_at) values (${payload.jti!}, ${expiresAt})
          on conflict (jti) do nothing`;
        // Expired tokens fail verification anyway, so their revocations can go.
        await tx`delete from local_auth.revoked_sessions where expires_at < now()`;
      });
    } catch (error) {
      logger.warn("local-auth: could not record sign-out", { error });
    }
  },

  async requestPasswordReset(email: string) {
    const normalised = normaliseEmail(email);
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const issued = await withSystem(async (tx) => {
      const [u] = await tx<{ id: string }[]>`select id from auth.users where email = ${normalised}`;
      if (!u) return false;
      await tx`delete from local_auth.password_reset_tokens where user_id = ${u.id}`;
      await tx`
        insert into local_auth.password_reset_tokens (token_hash, user_id, expires_at)
        values (${tokenHash}, ${u.id}, now() + interval '1 hour')`;
      return true;
    });
    if (issued) {
      // Local mode has no email delivery. The link is printed to the server console only.
      const link = `${getEnv().APP_URL}/reset-password?token=${token}`;
      logger.info("local-auth: password reset link generated (development only — no email is sent)", { resetLink: link });
      console.log(`\n[local-auth] Password reset link (valid 1 hour): ${link}\n`);
    }
  },

  async completePasswordReset({ token, password }): Promise<AuthResult> {
    if (!token) return { ok: false, error: "This reset link is invalid or has expired." };
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const hash = await bcrypt.hash(password, BCRYPT_COST);
    const ok = await withSystem(async (tx) => {
      const [row] = await tx<{ tokenHash: string; userId: string }[]>`
        select token_hash, user_id from local_auth.password_reset_tokens
        where token_hash = ${tokenHash} and used_at is null and expires_at > now()
        for update`;
      if (!row || !timingSafeEqual(Buffer.from(row.tokenHash), Buffer.from(tokenHash))) return false;
      await tx`update local_auth.password_reset_tokens set used_at = now() where token_hash = ${tokenHash}`;
      await tx`update auth.users set encrypted_password = ${hash}, updated_at = now() where id = ${row.userId}`;
      return true;
    });
    if (!ok) return { ok: false, error: "This reset link is invalid or has expired." };
    (await cookies()).delete(SESSION_COOKIE);
    return { ok: true };
  },

  async changePassword({ userId, currentPassword, newPassword }): Promise<AuthResult> {
    const current = await withSystem(async (tx) => {
      const [u] = await tx<{ email: string; encryptedPassword: string }[]>`
        select email, encrypted_password from auth.users where id = ${userId}`;
      return u;
    });
    if (!current || !(await bcrypt.compare(currentPassword, current.encryptedPassword))) {
      return { ok: false, error: "Your current password is incorrect." };
    }
    const hash = await bcrypt.hash(newPassword, BCRYPT_COST);
    await withSystem((tx) => tx`update auth.users set encrypted_password = ${hash}, updated_at = now() where id = ${userId}`);
    await issueSession({ id: userId, email: current.email, encryptedPassword: hash });
    return { ok: true };
  },
};

