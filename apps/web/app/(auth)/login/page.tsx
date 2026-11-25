import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Notice } from "@/components/common/layout";
import { LoginForm, type DemoAccount } from "@/components/features/auth/auth-forms";
import { getAppContext } from "@/lib/auth";
import { homePathFor } from "@/lib/auth/guards";
import { getEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage(props: PageProps<"/login">) {
  const sp = await props.searchParams;
  const ctx = await getAppContext();
  if (ctx) redirect(homePathFor(ctx));
  const env = getEnv();
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const demoPassword = process.env.DEMO_ACCOUNT_PASSWORD;
  const demoAccounts: DemoAccount[] =
    process.env.SHOW_DEMO_CREDENTIALS === "true" && demoPassword
      ? [
          { label: "business demo", email: "business.demo@replate.example", password: demoPassword },
          { label: "recipient demo", email: "recipient.demo@replate.example", password: demoPassword },
        ]
      : [];

  return (
    <>
      <h1 className="text-2xl font-semibold text-forest">Welcome back</h1>
      <p className="mt-1.5 text-sm text-ink-muted">
        New to REPLATE AI?{" "}
        <Link href="/signup" className="font-medium text-emerald-700 hover:underline">
          Create an account
        </Link>
      </p>
      <div className="mt-6 flex flex-col gap-3">
        {sp.reset === "1" && <Notice tone="success" title="Password updated">Log in with your new password.</Notice>}
        {sp.error === "link" && <Notice tone="danger" title="That link is invalid or has expired">Request a new one and try again.</Notice>}
        {env.authProvider === "local" && (
          <Notice tone="neutral" title="Development authentication">
            Supabase Auth is not configured, so the local authentication adapter is in use.
          </Notice>
        )}
      </div>
      <div className="mt-6">
        <LoginForm next={next} demoAccounts={demoAccounts} />
      </div>
    </>
  );
}
