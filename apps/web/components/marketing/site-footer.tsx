import Link from "next/link";
import { Logo } from "@/components/brand/logo";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/#product", label: "Intelligence modules" },
      { href: "/how-it-works", label: "How it works" },
      { href: "/impact", label: "Impact methodology" },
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
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-card">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1.4fr_repeat(3,1fr)] lg:px-8">
        <div className="max-w-sm">
          <Logo />
          <p className="mt-4 text-sm leading-relaxed text-ink-muted">
            Waste less. Rescue more. Measure everything. An AI platform for preventing food waste and redistributing surplus food.
          </p>
          <div className="mt-5 rounded-lg border border-dashed border-line p-3 text-xs leading-relaxed text-ink-muted">
            <p className="font-medium text-ink">Contact (placeholder)</p>
            <p>contact@replate.example — placeholder address for the hackathon prototype; not a monitored inbox.</p>
          </div>
        </div>
        {COLUMNS.map((col) => (
          <div key={col.title}>
            <p className="text-sm font-semibold text-ink">{col.title}</p>
            <ul className="mt-3 flex flex-col gap-2">
              {col.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-ink-muted hover:text-forest">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} REPLATE AI. Built for Arbiter Hacks V1 — Theme Track: Rethinking Waste.</p>
          <p>REPLATE AI does not certify food safety. Donating organizations remain responsible for the food they provide.</p>
        </div>
      </div>
    </footer>
  );
}
