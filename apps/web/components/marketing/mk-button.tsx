import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Capsule buttons for the public site: the shape of a grain, the unit the
 * whole site is built from. `lime`/`line-light` sit on the dark stage,
 * `forest`/`line-dark` on paper.
 */
const VARIANTS = {
  lime: "bg-lime text-forest hover:bg-[#d8f2b4] focus-visible:outline-lime",
  "line-light": "border border-porcelain/30 text-porcelain hover:border-porcelain/60 hover:bg-porcelain/[0.06] focus-visible:outline-lime",
  forest: "bg-forest text-porcelain hover:bg-stage-700 focus-visible:outline-emerald",
  "line-dark": "border border-forest/25 text-forest hover:border-forest/50 hover:bg-forest/[0.04] focus-visible:outline-emerald",
} as const;

const SIZES = {
  sm: "h-9 gap-1.5 px-4 text-sm",
  md: "h-11 gap-2 px-5 text-[0.95rem]",
  lg: "h-12 gap-2.5 px-6 text-base",
} as const;

export type MkButtonVariant = keyof typeof VARIANTS;

export function mkButtonClass(variant: MkButtonVariant = "lime", size: keyof typeof SIZES = "md", className?: string) {
  return cn(
    "group/mk inline-flex shrink-0 items-center justify-center rounded-full font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-200",
    "outline-none focus-visible:outline-2 focus-visible:outline-offset-[3px] select-none",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

export function MkButton({
  href,
  children,
  variant = "lime",
  size = "md",
  arrow = false,
  className,
  ...rest
}: {
  href: string;
  children: React.ReactNode;
  variant?: MkButtonVariant;
  size?: keyof typeof SIZES;
  arrow?: boolean;
  className?: string;
} & Omit<React.ComponentProps<typeof Link>, "href" | "className" | "children">) {
  return (
    <Link href={href} className={mkButtonClass(variant, size, className)} {...rest}>
      {children}
      {arrow && <ArrowRight aria-hidden className="size-4 transition-transform duration-200 ease-out group-hover/mk:translate-x-0.5" />}
    </Link>
  );
}
