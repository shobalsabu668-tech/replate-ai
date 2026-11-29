"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { MkButton } from "./mk-button";

const LINKS = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/for-businesses", label: "For businesses" },
  { href: "/for-recipients", label: "For recipients" },
  { href: "/impact", label: "Impact" },
  { href: "/about", label: "About" },
];

/* Scroll position as an external store: no effect-driven state, no hydration mismatch. */
function subscribeScroll(onChange: () => void) {
  window.addEventListener("scroll", onChange, { passive: true });
  return () => window.removeEventListener("scroll", onChange);
}
const isScrolled = () => window.scrollY > 24;
const isScrolledOnServer = () => false;

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const scrolled = useSyncExternalStore(subscribeScroll, isScrolled, isScrolledOnServer);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-40 border-b transition-[background-color,border-color] duration-300",
        scrolled || open ? "border-porcelain/10 bg-stage-950/85 backdrop-blur-md" : "border-transparent bg-transparent",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:h-[4.5rem] lg:px-8">
        <Logo inverted className="outline-lime focus-visible:outline-2" />

        <nav aria-label="Primary" className="hidden flex-1 items-center justify-center gap-0.5 lg:flex">
          {LINKS.map((link) => {
            const current = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "rounded-full px-3.5 py-2 text-[0.9rem] outline-none transition-colors focus-visible:outline-2 focus-visible:outline-lime",
                  current ? "text-lime" : "text-porcelain/70 hover:text-porcelain",
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto hidden items-center gap-1.5 lg:flex">
          <Link
            href="/login"
            className="rounded-full px-3.5 py-2 text-[0.9rem] text-porcelain/80 outline-none transition-colors hover:text-porcelain focus-visible:outline-2 focus-visible:outline-lime"
          >
            Log in
          </Link>
          <MkButton href="/signup" size="sm">
            Get started
          </MkButton>
        </div>

        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <button
              type="button"
              aria-label="Open menu"
              className="-mr-2 ml-auto grid size-11 place-items-center rounded-full text-porcelain outline-none transition-colors hover:bg-porcelain/10 focus-visible:outline-2 focus-visible:outline-lime lg:hidden"
            >
              <Menu className="size-5" aria-hidden />
            </button>
          </SheetTrigger>
          <SheetContent
            side="right"
            showCloseButton={false}
            className="w-[min(24rem,90vw)] gap-0 border-porcelain/10 bg-stage-950 text-porcelain"
          >
            <div className="flex h-16 items-center justify-between px-5">
              <SheetTitle className="mk-eyebrow text-porcelain/60">Menu</SheetTitle>
              <SheetClose asChild>
                <button
                  type="button"
                  aria-label="Close menu"
                  className="-mr-2 grid size-11 place-items-center rounded-full text-porcelain outline-none hover:bg-porcelain/10 focus-visible:outline-2 focus-visible:outline-lime"
                >
                  <X className="size-5" aria-hidden />
                </button>
              </SheetClose>
            </div>
            <SheetDescription className="sr-only">Site navigation</SheetDescription>
            <nav aria-label="Mobile" className="flex flex-1 flex-col px-5 pb-8">
              <ul className="flex flex-col border-t border-porcelain/10">
                {[{ href: "/", label: "Home" }, ...LINKS].map((link) => (
                  <li key={link.href} className="border-b border-porcelain/10">
                    <Link
                      href={link.href}
                      onClick={() => setOpen(false)}
                      aria-current={pathname === link.href ? "page" : undefined}
                      className={cn(
                        "flex items-center justify-between py-4 font-display text-2xl outline-none focus-visible:outline-2 focus-visible:outline-lime",
                        pathname === link.href ? "text-lime" : "text-porcelain",
                      )}
                    >
                      {link.label}
                      <ArrowRight className="size-4 text-porcelain/40" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex flex-col gap-3 pt-8">
                <MkButton href="/signup" size="lg" arrow onClick={() => setOpen(false)}>
                  Get started
                </MkButton>
                <MkButton href="/login" size="lg" variant="line-light" onClick={() => setOpen(false)}>
                  Log in
                </MkButton>
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
