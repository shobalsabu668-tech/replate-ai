"use client";

import type { FieldErrors } from "react-hook-form";
import { ChipGroup, Field } from "@/components/forms/field";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ALLERGENS, DIETARY_TAGS, FOOD_CATEGORIES, WEEKDAYS } from "@/lib/domain/constants";

export interface CapabilitiesValue {
  capacityKgPerDay: string | number;
  capacityPortionsPerDay: string | number;
  acceptedCategories: string[];
  preferredCategories: string[];
  requiredDietaryTags: string[];
  excludedAllergens: string[];
  hasRefrigeration: boolean;
  hasFreezer: boolean;
  hasHotHolding: boolean;
  hasRefrigeratedTransport: boolean;
  maxPickupRadiusKm: string | number;
  pickupDays: number[];
  pickupStart: string;
  pickupEnd: string;
  handlingNotes?: string;
}

export const DEFAULT_CAPABILITIES: CapabilitiesValue = {
  capacityKgPerDay: 50,
  capacityPortionsPerDay: 150,
  acceptedCategories: ["prepared_meals", "bakery", "fruits", "vegetables", "packaged_food"],
  preferredCategories: [],
  requiredDietaryTags: [],
  excludedAllergens: [],
  hasRefrigeration: true,
  hasFreezer: false,
  hasHotHolding: false,
  hasRefrigeratedTransport: false,
  maxPickupRadiusKm: 15,
  pickupDays: [1, 2, 3, 4, 5],
  pickupStart: "09:00",
  pickupEnd: "19:00",
  handlingNotes: "",
};

/** Controlled editor for recipient receiving capabilities (onboarding + settings). */
export function CapabilitiesFields({
  value,
  onChange,
  errors,
}: {
  value: CapabilitiesValue;
  onChange: (patch: Partial<CapabilitiesValue>) => void;
  errors?: FieldErrors<CapabilitiesValue>;
}) {
  const err = (k: keyof CapabilitiesValue) => (errors?.[k] as { message?: string } | undefined)?.message;
  const handling: { key: keyof CapabilitiesValue; label: string; hint: string }[] = [
    { key: "hasRefrigeration", label: "Refrigeration", hint: "Required for chilled food" },
    { key: "hasFreezer", label: "Freezer storage", hint: "Required for frozen food" },
    { key: "hasHotHolding", label: "Hot holding", hint: "Required for food that must stay hot" },
    { key: "hasRefrigeratedTransport", label: "Refrigerated transport", hint: "Improves matches for chilled/frozen food" },
  ];
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Capacity (kg per day)" description="0 if you don't accept food by weight" error={err("capacityKgPerDay")}>
          {(p) => <Input {...p} inputMode="decimal" value={value.capacityKgPerDay} onChange={(e) => onChange({ capacityKgPerDay: e.target.value })} className="h-10" />}
        </Field>
        <Field label="Capacity (portions per day)" description="0 if you don't accept portions" error={err("capacityPortionsPerDay")}>
          {(p) => <Input {...p} inputMode="numeric" value={value.capacityPortionsPerDay} onChange={(e) => onChange({ capacityPortionsPerDay: e.target.value })} className="h-10" />}
        </Field>
        <Field label="Max pickup radius (km)" error={err("maxPickupRadiusKm")}>
          {(p) => <Input {...p} inputMode="decimal" value={value.maxPickupRadiusKm} onChange={(e) => onChange({ maxPickupRadiusKm: e.target.value })} className="h-10" />}
        </Field>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-[0.82rem] font-medium text-ink">Accepted food categories <span className="text-danger">*</span></p>
        <ChipGroup ariaLabel="Accepted food categories" options={FOOD_CATEGORIES} value={value.acceptedCategories} onChange={(v) => onChange({ acceptedCategories: v, preferredCategories: value.preferredCategories.filter((c) => v.includes(c)) })} />
        {err("acceptedCategories") && <p className="text-xs font-medium text-danger">{err("acceptedCategories")}</p>}
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-[0.82rem] font-medium text-ink">Preferred categories <span className="font-normal text-ink-muted">(optional — ranked higher)</span></p>
        <ChipGroup ariaLabel="Preferred food categories" options={FOOD_CATEGORIES.filter((c) => value.acceptedCategories.includes(c.value))} value={value.preferredCategories} onChange={(v) => onChange({ preferredCategories: v })} />
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <p className="text-[0.82rem] font-medium text-ink">Mandatory dietary requirements</p>
          <p className="text-xs text-ink-muted">Only food declared with ALL selected tags will be matched.</p>
          <ChipGroup ariaLabel="Mandatory dietary requirements" options={DIETARY_TAGS} value={value.requiredDietaryTags} onChange={(v) => onChange({ requiredDietaryTags: v })} />
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-[0.82rem] font-medium text-ink">Allergens you cannot accept</p>
          <p className="text-xs text-ink-muted">Food declaring any selected allergen will never be matched.</p>
          <ChipGroup ariaLabel="Excluded allergens" tone="danger" options={ALLERGENS} value={value.excludedAllergens} onChange={(v) => onChange({ excludedAllergens: v })} />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-[0.82rem] font-medium text-ink">Handling capabilities</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {handling.map((h) => (
            <label key={h.key} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line bg-card p-3 hover:border-emerald/40">
              <Checkbox checked={Boolean(value[h.key])} onCheckedChange={(v) => onChange({ [h.key]: v === true } as Partial<CapabilitiesValue>)} className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium text-ink">{h.label}</span>
                <span className="block text-xs text-ink-muted">{h.hint}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-[0.82rem] font-medium text-ink">Pickup availability</p>
        <ChipGroup ariaLabel="Pickup days" options={[...WEEKDAYS.slice(1), WEEKDAYS[0]].map((d) => ({ value: d.value as number, label: d.short }))} value={value.pickupDays} onChange={(v) => onChange({ pickupDays: v })} />
        {err("pickupDays") && <p className="text-xs font-medium text-danger">{err("pickupDays")}</p>}
        <div className="mt-2 grid max-w-sm grid-cols-2 gap-3">
          <Field label="From" error={err("pickupStart")}>
            {(p) => <Input {...p} type="time" value={value.pickupStart} onChange={(e) => onChange({ pickupStart: e.target.value })} className="h-10" />}
          </Field>
          <Field label="Until" error={err("pickupEnd")}>
            {(p) => <Input {...p} type="time" value={value.pickupEnd} onChange={(e) => onChange({ pickupEnd: e.target.value })} className="h-10" />}
          </Field>
        </div>
      </div>
      <Field label="Handling notes" description="Optional. E.g. loading bay access, vehicle size." error={err("handlingNotes")}>
        {(p) => <Input {...p} value={value.handlingNotes ?? ""} maxLength={1000} onChange={(e) => onChange({ handlingNotes: e.target.value })} className="h-10" />}
      </Field>
    </div>
  );
}
