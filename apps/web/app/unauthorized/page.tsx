import type { Metadata } from "next";
import Link from "next/link";
import { ShieldX } from "lucide-react";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Not available", robots: { index: false } };

export default function UnauthorizedPage() {
  return (
    <main id="main-content" className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-md text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-warning-50 text-warning"><ShieldX className="size-6" aria-hidden /></span>
        <h1 className="mt-4 text-2xl font-semibold text-forest">This area isn&apos;t available to your account</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Each workspace is limited to the organizations and roles that need it. If you believe you should have access, contact your organization owner or a platform administrator.
        </p>
        <Button asChild className="mt-6 h-9"><Link href="/app">Back to your dashboard</Link></Button>
      </div>
    </main>
  );
}
