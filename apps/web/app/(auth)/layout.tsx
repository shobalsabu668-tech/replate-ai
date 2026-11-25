import { BadgeCheck, LineChart, Target } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <aside className="relative hidden overflow-hidden bg-forest p-10 text-white lg:flex lg:flex-col">
        <div aria-hidden className="bg-grid absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_at_top_left,black,transparent_70%)]" />
        <div className="relative">
          <Logo inverted />
        </div>
        <div className="relative mt-auto max-w-md">
          <h2 className="text-3xl font-semibold leading-tight text-white">Waste less. Rescue more. Measure everything.</h2>
          <ul className="mt-8 flex flex-col gap-4 text-sm text-white/80">
            <li className="flex gap-3"><LineChart className="size-5 shrink-0 text-lime" aria-hidden /> Forecast demand per menu item and prepare closer to what you need.</li>
            <li className="flex gap-3"><Target className="size-5 shrink-0 text-lime" aria-hidden /> Match surplus to verified organizations that can safely receive it.</li>
            <li className="flex gap-3"><BadgeCheck className="size-5 shrink-0 text-lime" aria-hidden /> Count impact only when both sides confirm the handover.</li>
          </ul>
        </div>
      </aside>
      <main id="main-content" className="flex flex-col px-4 py-8 sm:px-8">
        <div className="lg:hidden">
          <Logo />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">{children}</div>
      </main>
    </div>
  );
}
