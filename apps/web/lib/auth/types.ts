export interface SessionUser {
  id: string;
  email: string;
}

export type AuthResult = { ok: true } | { ok: false; error: string };

export interface AuthProvider {
  /** "supabase" = Supabase Auth (production). "local" = development adapter. */
  readonly mode: "supabase" | "local";
  getUser(): Promise<SessionUser | null>;
  signUp(input: { email: string; password: string; fullName: string }): Promise<
    { ok: true; needsEmailConfirmation: boolean } | { ok: false; error: string }
  >;
  signIn(input: { email: string; password: string }): Promise<AuthResult>;
  signOut(): Promise<void>;
  /** Always resolves without revealing whether the account exists. */
  requestPasswordReset(email: string): Promise<void>;
  /** Supabase: requires the recovery session from the emailed link. Local: requires the token. */
  completePasswordReset(input: { token?: string; password: string }): Promise<AuthResult>;
  changePassword(input: { userId: string; email: string; currentPassword: string; newPassword: string }): Promise<AuthResult>;
}

export const SESSION_COOKIE = "replate_session";
