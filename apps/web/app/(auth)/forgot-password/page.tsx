import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Notice } from "@/components/common/layout";
import { ForgotPasswordForm } from "@/components/features/auth/auth-forms";
import { getEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Reset your password" };

export default async function ForgotPasswordPage() {
  await connection(); // depends on runtime auth configuration
  const local = getEnv().authProvider === "local";
  return (
    <>
      <h1 className="text-2xl font-semibold text-forest">Reset your password</h1>
      <p className="mt-1.5 text-sm text-ink-muted">Enter your account email and we&apos;ll send you a link to choose a new password.</p>
      {local && (
        <Notice tone="neutral" className="mt-5" title="Development mode">
          The local authentication adapter has no email delivery. The reset link is written to the server console.
        </Notice>
      )}
      <div className="mt-6">
        <ForgotPasswordForm />
      </div>
      <Link href="/login" className="mt-6 text-sm font-medium text-emerald-700 hover:underline">
        Back to log in
      </Link>
    </>
  );
}
