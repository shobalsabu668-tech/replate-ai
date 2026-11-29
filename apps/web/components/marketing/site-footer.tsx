import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { PlateRing } from "./plate-ring";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/#story", label: "Follow the food" },
      { href: "/how-it-works", label: "How it works" },
      { href: "/impact", label: "How we count impact" },
    ],
  },
  {
    title: "Who it's for",
    links: [
      { href: "/for-businesses", label: "Food businesses" },
      { href: "/for-recipients", label: "Recipient organizations" },
      { href: "/signup", label: "Create an account" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
      { href: "/login", label: "Log in" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative z-10 bg-stage-950 text-porcelain">
      <div className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 sm:pt-20 lg:px-8">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
          <p className="max-w-3xl font-display text-display-md text-porcelain">
            Waste <em className="text-lime">less</em>. Rescue <em className="text-lime">more</em>. Measure{" "}
            <em className="text-lime">everything</em>.
          </p>
          <PlateRing closed className="size-16 shrink-0 text-lime sm:size-20" />
        </div>
        <div className="mk-rule mt-10 text-porcelain" aria-hidden />

        <div className="grid gap-12 py-12 lg:grid-cols-[1.5fr_repeat(3,1fr)]">
          <div className="max-w-sm">
            <Logo inverted className="outline-lime focus-visible:outline-2" />
            <p className="mt-4 text-sm leading-relaxed text-porcelain/65">
              Helps kitchens cook the right amount, share what&apos;s left, and count only what both sides confirm.
            </p>
            <div className="mt-6 border-l border-porcelain/15 pl-4 text-xs leading-relaxed text-porcelain/55">
              <p className="mk-eyebrow text-porcelain/70">Contact · placeholder</p>
              <p className="mt-1.5">contact@replate.example is a placeholder for the hackathon prototype, not a monitored inbox.</p>
            </div>
          </div>
          {COLUMNS.map((col) => (
            <div key={col.title}>
              <p className="mk-eyebrow text-porcelain/50">{col.title}</p>
              <ul className="mt-4 flex flex-col gap-2.5">
                {col.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="mk-link text-sm text-porcelain/80 outline-none hover:text-porcelain focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-porcelain/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-6 text-xs leading-relaxed text-porcelain/55 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <p>© {new Date().getFullYear()} REPLATE AI. Built for Arbiter Hacks V1, Theme Track: Rethinking Waste.</p>
          <p>REPLATE AI does not certify food safety. Donating organizations remain responsible for the food they provide.</p>
        </div>
      </div>
    </footer>
  );
}
