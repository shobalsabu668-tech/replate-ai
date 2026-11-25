import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/features/auth/auth-forms";
import { getAppContext } from "@/lib/auth";
import { homePathFor } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Create an account" };

export default async function SignUpPage() {
  const ctx = await getAppContext();
  if (ctx) redirect(homePathFor(ctx));
  return (
    <>
      <h1 className="text-2xl font-semibold text-forest">Create your account</h1>
      <p className="mt-1.5 text-sm text-ink-muted">
        Already registered?{" "}
        <Link href="/login" className="font-medium text-emerald-700 hover:underline">
          Log in
        </Link>
      </p>
      <p className="mt-4 text-sm leading-relaxed text-ink-muted">
        Next, you&apos;ll tell us whether you&apos;re a food business or a recipient organization. Organizations are verified by a platform administrator before they can exchange food.
      </p>
      <div className="mt-6">
        <SignUpForm />
      </div>
    </>
  );
}
