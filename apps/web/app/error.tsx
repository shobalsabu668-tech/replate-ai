"use client";

import Link from "next/link";
import { useEffect } from "react";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Route-level error boundary. Shows a safe message — never raw error details. */
export default function ErrorBoundary({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = typeof error === "object" && error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  return (
    <div className="grid min-h-[60vh] place-items-center px-4">
      <div className="max-w-md text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-danger-50 text-danger"><TriangleAlert className="size-6" aria-hidden /></span>
        <h1 className="mt-4 text-2xl font-semibold text-forest">Something went wrong</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">This page couldn&apos;t be loaded. Your data is safe — no change was made. Try again, or return to your dashboard.</p>
        {digest && <p className="mt-2 font-mono text-xs text-ink-muted">Reference: {digest}</p>}
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={() => retry()} className="h-9"><RefreshCw className="size-4" aria-hidden /> Try again</Button>
          <Button asChild variant="outline" className="h-9"><Link href="/app">Go to dashboard</Link></Button>
        </div>
      </div>
    </div>
  );
}
