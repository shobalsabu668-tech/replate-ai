"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface FilterSelect {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
}

/**
 * URL-driven filters (search, selects). Changing a filter resets pagination.
 * All controls sit in one row above the content.
 */
export function FilterBar({ search, selects = [] }: { search?: { placeholder: string }; selects?: FilterSelect[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get("q") ?? "");

  const update = (name: string, value: string | null) => {
    const sp = new URLSearchParams(params.toString());
    if (value && value !== "all") sp.set(name, value);
    else sp.delete(name);
    sp.delete("page");
    startTransition(() => router.replace(`${pathname}?${sp.toString()}`, { scroll: false }));
  };

  useEffect(() => {
    if (!search) return;
    const current = params.get("q") ?? "";
    if (q === current) return;
    const t = setTimeout(() => update("q", q.trim() || null), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
      {search && (
        <div className="relative col-span-2 sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" aria-hidden />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={search.placeholder} aria-label={search.placeholder} className="h-9 bg-card pl-9" />
        </div>
      )}
      {selects.map((s) => (
        <Select key={s.name} value={params.get(s.name) ?? s.defaultValue ?? "all"} onValueChange={(v) => update(s.name, v)}>
          <SelectTrigger className="h-9 w-full min-w-0 bg-card sm:w-48" aria-label={s.label}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {s.options.map((o) => (
              <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {pending && <Loader2 className="size-4 animate-spin text-ink-muted" aria-label="Updating" />}
    </div>
  );
}
