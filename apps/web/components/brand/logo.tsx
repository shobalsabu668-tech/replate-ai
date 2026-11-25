import Link from "next/link";
import { cn } from "@/lib/utils";

/** REPLATE AI mark: a plate (circle) whose rim turns into a leaf — food returning to use. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)}>
      <rect width="32" height="32" rx="9" className="fill-forest" />
      <circle cx="16" cy="16" r="9" fill="none" strokeWidth="2.2" className="stroke-lime" strokeDasharray="44 13" strokeLinecap="round" transform="rotate(-50 16 16)" />
      <path d="M12.2 19.6c0-4.7 3.4-7.8 8.1-8.2-.2 4.8-3.3 8.2-8.1 8.2Z" className="fill-lime" />
      <path d="M12.6 19.2 17 14.8" strokeWidth="1.4" strokeLinecap="round" className="stroke-forest" />
    </svg>
  );
}

export function Logo({ href = "/", className, inverted = false }: { href?: string; className?: string; inverted?: boolean }) {
  return (
    <Link href={href} className={cn("inline-flex items-center gap-2.5 rounded-md outline-offset-4", className)} aria-label="REPLATE AI home">
      <LogoMark />
      <span className={cn("text-[1.05rem] font-semibold tracking-tight", inverted ? "text-white" : "text-forest")}>
        REPLATE<span className={inverted ? "text-lime" : "text-emerald"}> AI</span>
      </span>
    </Link>
  );
}
