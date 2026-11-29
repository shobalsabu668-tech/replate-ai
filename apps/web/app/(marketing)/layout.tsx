import { Fraunces } from "next/font/google";
import { PlateCursor } from "@/components/marketing/cursor/plate-cursor";
import { SiteFooter } from "@/components/marketing/site-footer";
import { SiteHeader } from "@/components/marketing/site-header";
import { cn } from "@/lib/utils";

/**
 * Display serif for the public site only (the app keeps Geist). Loaded here
 * rather than in the root layout so authenticated routes never download it.
 */
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  axes: ["opsz", "SOFT"],
  style: ["normal", "italic"],
  display: "swap",
});

export default function MarketingLayout({ children }: LayoutProps<"/">) {
  return (
    <div className={cn(fraunces.variable, "marketing-root flex min-h-dvh flex-col bg-paper text-ink")}>
      <SiteHeader />
      <main id="main-content" className="flex-1">
        {children}
      </main>
      <SiteFooter />
      <PlateCursor />
    </div>
  );
}
