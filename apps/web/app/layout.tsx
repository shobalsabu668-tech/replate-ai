import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const siteUrl = process.env.APP_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "REPLATE AI — Waste less. Rescue more. Measure everything.",
    template: "%s · REPLATE AI",
  },
  description:
    "REPLATE AI helps food businesses prevent unnecessary waste, connect surplus food with suitable organizations and measure the impact of every successful recovery.",
  applicationName: "REPLATE AI",
  keywords: ["food waste", "food redistribution", "demand forecasting", "surplus food", "food rescue", "sustainability"],
  openGraph: {
    type: "website",
    siteName: "REPLATE AI",
    title: "REPLATE AI — Waste less. Rescue more. Measure everything.",
    description:
      "Demand forecasting, explainable recipient matching and verified impact measurement for surplus food.",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: "#153d2b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full`}>
      <body className="min-h-full bg-background text-foreground">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:shadow-raised"
        >
          Skip to content
        </a>
        <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
        <Toaster position="top-right" richColors={false} closeButton />
      </body>
    </html>
  );
}
