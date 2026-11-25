import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/features/auth/auth-forms";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage(props: PageProps<"/reset-password">) {
  const sp = await props.searchParams;
  const token = typeof sp.token === "string" ? sp.token : undefined;
  return (
    <>
      <h1 className="text-2xl font-semibold text-forest">Choose a new password</h1>
      <p className="mt-1.5 text-sm text-ink-muted">Other sessions will be signed out after you change it.</p>
      <div className="mt-6">
        <ResetPasswordForm token={token} />
      </div>
    </>
  );
}
