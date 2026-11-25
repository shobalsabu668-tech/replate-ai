import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Network-boundary proxy (Next.js 16 replacement for middleware).
 *  - Supabase mode: refreshes the auth session cookies on navigation.
 *  - Both modes: sends signed-out visitors of protected areas to /login.
 * This is a convenience redirect, not the security boundary: every page,
 * server action and route handler re-verifies the session and authorisation,
 * and the database enforces RLS.
 */
const PROTECTED_PREFIXES = ["/app", "/admin", "/onboarding"];
const LOCAL_SESSION_COOKIE = "replate_session";

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  const mode = process.env.AUTH_PROVIDER || (supabaseUrl ? "supabase" : "local");
  const isProtected = PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  let response = NextResponse.next({ request });
  let signedIn = false;

  if (mode === "supabase" && supabaseUrl && supabaseKey) {
    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet, headers) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    });
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims?.sub);
  } else {
    signedIn = request.cookies.has(LOCAL_SESSION_COOKIE);
  }

  if (isProtected && !signedIn) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|api/files|api/health|api/cron|favicon.ico|icon.svg|apple-icon|opengraph-image|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|csv)$).*)",
  ],
};
