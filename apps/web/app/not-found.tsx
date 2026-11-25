import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main id="main-content" className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-md text-center">
        <LogoMark className="mx-auto size-12" />
        <p className="mt-6 text-sm font-semibold uppercase tracking-wider text-emerald-700">404</p>
        <h1 className="mt-2 text-3xl font-semibold text-forest">This page isn&apos;t on the menu</h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          The page may have moved, or the record you&apos;re looking for doesn&apos;t exist or isn&apos;t shared with your organization.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button asChild className="h-9"><Link href="/app">Go to dashboard</Link></Button>
          <Button asChild variant="outline" className="h-9"><Link href="/">Home</Link></Button>
        </div>
      </div>
    </main>
  );
}
