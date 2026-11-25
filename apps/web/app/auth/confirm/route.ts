import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/auth/supabase";
import { getEnv } from "@/lib/env";
import { safeRedirectPath } from "@/lib/safe-redirect";

/**
 * Supabase Auth email link handler (sign-up confirmation and password
 * recovery). Supports both the token_hash template and the PKCE `code` flow.
 */
function safeNext(value: string | null): string {
  return safeRedirectPath(value) ?? "/app";
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const next = safeNext(url.searchParams.get("next"));
  if (getEnv().authProvider !== "supabase") return NextResponse.redirect(new URL("/login", url));

  const supabase = await createSupabaseServerClient();
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  const code = url.searchParams.get("code");

  let ok = false;
  if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  } else if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  }
  return NextResponse.redirect(new URL(ok ? next : "/login?error=link", url));
}
