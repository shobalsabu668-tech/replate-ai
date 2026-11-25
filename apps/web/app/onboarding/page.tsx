import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import { Logo } from "@/components/brand/logo";
import { OnboardingForm } from "@/components/features/organization/onboarding-form";
import { Button } from "@/components/ui/button";
import { homePathFor, requireUser } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Set up your organization" };

export default async function OnboardingPage() {
  const ctx = await requireUser("/onboarding");
  if (ctx.organization) redirect(homePathFor(ctx));
  return (
    <div className="min-h-dvh">
      <header className="flex h-16 items-center justify-between border-b border-line bg-card px-4 sm:px-8">
        <Logo href="/" />
        <form action={signOutAction}>
          <Button variant="ghost" type="submit" className="h-9">
            <LogOut className="size-4" aria-hidden /> Sign out
          </Button>
        </form>
      </header>
      <main id="main-content" className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold text-forest sm:text-3xl">Set up your organization</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Signed in as {ctx.profile.email}. Your organization starts as <strong className="text-ink">pending verification</strong>: you can explore and prepare data straight away, and exchange food once a platform administrator has verified it.
        </p>
        <div className="mt-8">
          <OnboardingForm defaults={{ contactName: ctx.profile.fullName ?? "", contactEmail: ctx.profile.email }} />
        </div>
      </main>
    </div>
  );
}
