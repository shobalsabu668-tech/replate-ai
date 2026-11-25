"use client";

import { useId } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * Accessible form field wrapper: label, description and error are wired to the
 * control through aria-describedby / aria-invalid by the render prop.
 */
export function Field({
  label,
  description,
  error,
  required,
  className,
  children,
}: {
  label: React.ReactNode;
  description?: React.ReactNode;
  error?: string;
  required?: boolean;
  className?: string;
  children: (props: { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string }) => React.ReactNode;
}) {
  const id = useId();
  const descId = description ? `${id}-desc` : undefined;
  const errId = error ? `${id}-err` : undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id} className="text-[0.82rem] font-medium text-ink">
        {label}
        {required && <span className="text-danger" aria-hidden> *</span>}
      </Label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": [descId, errId].filter(Boolean).join(" ") || undefined })}
      {description && !error && (
        <p id={descId} className="text-xs leading-relaxed text-ink-muted">
          {description}
        </p>
      )}
      {error && (
        <p id={errId} className="text-xs font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Apply server-side field errors (from ActionResult.fieldErrors) to a React Hook Form instance. */
export function applyFieldErrors<T extends FieldValues>(form: UseFormReturn<T>, errors?: Record<string, string[]>) {
  if (!errors) return;
  let first = true;
  for (const [name, messages] of Object.entries(errors)) {
    if (name === "_form") continue;
    form.setError(name as Path<T>, { type: "server", message: messages[0] }, { shouldFocus: first });
    first = false;
  }
}

export function FormError({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-md border border-danger/20 bg-danger-50 px-3 py-2 text-sm text-danger">
      {message}
    </div>
  );
}

/** Checkbox-pill group for multi-select vocabularies (categories, allergens, …). */
export function ChipGroup<V extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  tone = "emerald",
}: {
  options: readonly { value: V; label: string }[];
  value: V[];
  onChange: (next: V[]) => void;
  ariaLabel: string;
  tone?: "emerald" | "danger";
}) {
  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = value.includes(option.value);
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active ? value.filter((v) => v !== option.value) : [...value, option.value])}
            className={cn(
              "rounded-full border px-3 py-1 text-[0.8rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              active
                ? tone === "danger"
                  ? "border-danger/40 bg-danger-50 text-danger"
                  : "border-emerald bg-emerald-50 text-emerald-700"
                : "border-line bg-card text-ink-muted hover:border-ink-muted/40 hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
