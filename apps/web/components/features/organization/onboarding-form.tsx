"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { ArrowLeft, ArrowRight, HandHeart, Loader2, UtensilsCrossed } from "lucide-react";
import { createOrganizationAction } from "@/app/actions/organization";
import { Field, FormError } from "@/components/forms/field";
import { LocationFields, useTimeZones } from "@/components/forms/location-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { BUSINESS_TYPES, RECIPIENT_TYPES } from "@/lib/domain/constants";
import { cn } from "@/lib/utils";
import { fieldErrors, organizationOnboardingSchema } from "@/lib/validation";
import { CapabilitiesFields, DEFAULT_CAPABILITIES, type CapabilitiesValue } from "./capabilities-fields";

type Kind = "business" | "recipient";

interface FormState {
  kind: Kind | null;
  name: string;
  orgType: string;
  description: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  addressLine: string;
  city: string;
  postalCode: string;
  latitude: string;
  longitude: string;
  timezone: string;
  capabilities: CapabilitiesValue;
}

const DETAIL_FIELDS = ["name", "orgType", "description", "contactName", "contactEmail", "contactPhone", "addressLine", "city", "postalCode", "latitude", "longitude", "timezone"];

const noopSubscribe = () => () => {};
const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
};

export function OnboardingForm({ defaults }: { defaults: { contactName: string; contactEmail: string } }) {
  const timeZones = useTimeZones();
  // Browser time zone (UTC during server rendering); the user can override it.
  const detectedTimeZone = useSyncExternalStore(noopSubscribe, browserTimeZone, () => "UTC");
  const [timezoneOverride, setTimezoneOverride] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<FormState>({
    kind: null,
    name: "",
    orgType: "",
    description: "",
    contactName: defaults.contactName,
    contactEmail: defaults.contactEmail,
    contactPhone: "",
    addressLine: "",
    city: "",
    postalCode: "",
    latitude: "",
    longitude: "",
    timezone: "UTC",
    capabilities: DEFAULT_CAPABILITIES,
  });


  const set = (patch: Partial<FormState>) => setState((s) => ({ ...s, ...patch }));
  const err = (key: string) => errors[key]?.[0];
  const steps = state.kind === "recipient" ? ["Role", "Organization", "Receiving capabilities"] : ["Role", "Organization"];

  const timezone = timezoneOverride ?? detectedTimeZone;
  const payload = () => ({
    ...state,
    timezone,
    kind: state.kind,
    capabilities: state.kind === "recipient" ? state.capabilities : undefined,
  });

  const validate = (fields: string[] | "all") => {
    const result = organizationOnboardingSchema.safeParse(payload());
    if (result.success) {
      setErrors({});
      return true;
    }
    const all = fieldErrors(result.error);
    const relevant = fields === "all" ? all : Object.fromEntries(Object.entries(all).filter(([k]) => fields.some((f) => k === f || k.startsWith(`${f}.`))));
    setErrors(relevant);
    return Object.keys(relevant).length === 0;
  };

  const next = () => {
    if (step === 1 && !validate(DETAIL_FIELDS)) return;
    setStep((s) => s + 1);
  };

  const submit = () => {
    if (!validate("all")) return;
    startTransition(async () => {
      setFormError(null);
      const result = await createOrganizationAction(payload());
      if (result && !result.ok) {
        setFormError(result.error);
        if (result.fieldErrors) setErrors(result.fieldErrors);
      }
    });
  };

  const isLast = step === steps.length - 1;
  const types = state.kind === "recipient" ? RECIPIENT_TYPES : BUSINESS_TYPES;

  return (
    <div className="flex flex-col gap-6">
      <ol className="flex items-center gap-2" aria-label="Progress">
        {steps.map((label, i) => (
          <li key={label} className="flex flex-1 items-center gap-2">
            <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold", i <= step ? "bg-emerald text-white" : "bg-muted text-ink-muted")} aria-current={i === step ? "step" : undefined}>
              {i + 1}
            </span>
            <span className={cn("hidden text-sm font-medium sm:inline", i === step ? "text-ink" : "text-ink-muted")}>{label}</span>
            {i < steps.length - 1 && <span aria-hidden className="h-px flex-1 bg-line" />}
          </li>
        ))}
      </ol>

      <div className="rounded-2xl border border-line bg-card p-5 shadow-card sm:p-7">
        <FormError message={formError} />
        {step === 0 && (
          <fieldset>
            <legend className="text-lg font-semibold text-forest">What kind of organization are you?</legend>
            <p className="mt-1 text-sm text-ink-muted">This decides your workspace. It can&apos;t be changed later.</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {([
                { kind: "business", icon: UtensilsCrossed, title: "Food business", body: "Restaurants, cafeterias, dining halls, hotels, bakeries, caterers. Forecast demand and list surplus." },
                { kind: "recipient", icon: HandHeart, title: "Recipient organization", body: "NGOs, community kitchens, shelters, food banks. Receive surplus food matched to your needs." },
              ] as const).map((option) => (
                <button
                  key={option.kind}
                  type="button"
                  onClick={() => set({ kind: option.kind, orgType: "" })}
                  aria-pressed={state.kind === option.kind}
                  className={cn(
                    "flex flex-col items-start gap-3 rounded-xl border-2 p-5 text-left transition-colors",
                    state.kind === option.kind ? "border-emerald bg-emerald-50" : "border-line hover:border-emerald/40",
                  )}
                >
                  <option.icon className="size-6 text-emerald" aria-hidden />
                  <span className="text-base font-semibold text-ink">{option.title}</span>
                  <span className="text-sm leading-relaxed text-ink-muted">{option.body}</span>
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {step === 1 && (
          <div className="flex flex-col gap-5">
            <div>
              <h2 className="text-lg font-semibold text-forest">Organization details</h2>
              <p className="mt-1 text-sm text-ink-muted">Shown to platform administrators for verification, and to partner organizations when you work together.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Organization name" required error={err("name")}>
                {(p) => <Input {...p} value={state.name} onChange={(e) => set({ name: e.target.value })} className="h-10" />}
              </Field>
              <Field label={state.kind === "recipient" ? "Organization type" : "Business type"} required error={err("orgType")}>
                {(p) => (
                  <Select value={state.orgType} onValueChange={(v) => set({ orgType: v })}>
                    <SelectTrigger {...p} className="h-10 w-full"><SelectValue placeholder="Choose…" /></SelectTrigger>
                    <SelectContent>{types.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                  </Select>
                )}
              </Field>
            </div>
            <Field label="Description" description="Optional. What you do and who you serve." error={err("description")}>
              {(p) => <Textarea {...p} rows={3} maxLength={1000} value={state.description} onChange={(e) => set({ description: e.target.value })} />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Contact person" required error={err("contactName")}>
                {(p) => <Input {...p} value={state.contactName} onChange={(e) => set({ contactName: e.target.value })} className="h-10" />}
              </Field>
              <Field label="Contact email" required error={err("contactEmail")}>
                {(p) => <Input {...p} type="email" value={state.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} className="h-10" />}
              </Field>
              <Field label="Contact phone" required error={err("contactPhone")}>
                {(p) => <Input {...p} type="tel" value={state.contactPhone} onChange={(e) => set({ contactPhone: e.target.value })} className="h-10" />}
              </Field>
            </div>
            <Field label="Address" required error={err("addressLine")}>
              {(p) => <Input {...p} value={state.addressLine} autoComplete="street-address" onChange={(e) => set({ addressLine: e.target.value })} className="h-10" />}
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="City" required error={err("city")}>
                {(p) => <Input {...p} value={state.city} onChange={(e) => set({ city: e.target.value })} className="h-10" />}
              </Field>
              <Field label="Postal code" required error={err("postalCode")}>
                {(p) => <Input {...p} value={state.postalCode} onChange={(e) => set({ postalCode: e.target.value })} className="h-10" />}
              </Field>
              <Field label="Time zone" required error={err("timezone")}>
                {(p) => (
                  <Select value={timezone} onValueChange={setTimezoneOverride}>
                    <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
                    <SelectContent className="max-h-72">{timeZones.map((tz) => <SelectItem key={tz} value={tz}>{tz}</SelectItem>)}</SelectContent>
                  </Select>
                )}
              </Field>
            </div>
            <LocationFields
              latitude={state.latitude}
              longitude={state.longitude}
              onChange={(lat, lng) => set({ latitude: lat, longitude: lng })}
              errors={{ latitude: err("latitude"), longitude: err("longitude") }}
            />
          </div>
        )}

        {step === 2 && state.kind === "recipient" && (
          <div className="flex flex-col gap-5">
            <div>
              <h2 className="text-lg font-semibold text-forest">Receiving capabilities</h2>
              <p className="mt-1 text-sm text-ink-muted">Match AI uses these to show you only food you can safely receive and collect in time. You can change them later.</p>
            </div>
            <CapabilitiesFields
              value={state.capabilities}
              onChange={(patch) => set({ capabilities: { ...state.capabilities, ...patch } })}
              errors={Object.fromEntries(Object.entries(errors).filter(([k]) => k.startsWith("capabilities.")).map(([k, v]) => [k.slice(13), { message: v[0] }]))}
            />
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || pending}>
          <ArrowLeft className="size-4" aria-hidden /> Back
        </Button>
        {isLast && step > 0 ? (
          <Button type="button" onClick={submit} disabled={pending} className="h-10 px-5">
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Create organization
          </Button>
        ) : (
          <Button type="button" onClick={next} disabled={!state.kind} className="h-10 px-5">
            Continue <ArrowRight className="size-4" aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}
