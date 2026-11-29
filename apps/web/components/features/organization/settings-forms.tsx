"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { changePasswordAction } from "@/app/actions/auth";
import { updateCapabilitiesAction, updateOrganizationAction, updateProfileAction } from "@/app/actions/organization";
import { Field } from "@/components/forms/field";
import { LocationFields, useTimeZones } from "@/components/forms/location-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { BUSINESS_TYPES, RECIPIENT_TYPES } from "@/lib/domain/constants";
import type { ActionResult } from "@/lib/errors";
import { CapabilitiesFields, type CapabilitiesValue } from "./capabilities-fields";

function useSave() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const save = (fn: () => Promise<ActionResult<unknown>>, onOk?: () => void) =>
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        toast.success(result.message ?? "Saved.");
        setErrors({});
        onOk?.();
        router.refresh();
      } else {
        toast.error(result.error);
        setErrors(result.fieldErrors ?? {});
      }
    });
  return { pending, errors, save, err: (k: string) => errors[k]?.[0] };
}

export interface OrgProfileValues {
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
}

export function OrganizationProfileForm({
  kind,
  initial,
  canEdit,
  verified = false,
}: {
  kind: "business" | "recipient";
  initial: OrgProfileValues;
  canEdit: boolean;
  verified?: boolean;
}) {
  const s = useSave();
  const zones = useTimeZones();
  const [v, setV] = useState(initial);
  const set = (patch: Partial<OrgProfileValues>) => setV((x) => ({ ...x, ...patch }));
  const types = kind === "business" ? BUSINESS_TYPES : RECIPIENT_TYPES;
  return (
    <fieldset disabled={!canEdit || s.pending} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Organization name" error={s.err("name")}>{(p) => <Input {...p} value={v.name} onChange={(e) => set({ name: e.target.value })} className="h-10" />}</Field>
        <Field label="Type" error={s.err("orgType")}>{(p) => (
          <Select value={v.orgType} onValueChange={(t) => set({ orgType: t })}>
            <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{types.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
          </Select>
        )}</Field>
      </div>
      <Field label="Description" error={s.err("description")}>{(p) => <Textarea {...p} rows={3} maxLength={1000} value={v.description} onChange={(e) => set({ description: e.target.value })} />}</Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Contact person" error={s.err("contactName")}>{(p) => <Input {...p} value={v.contactName} onChange={(e) => set({ contactName: e.target.value })} className="h-10" />}</Field>
        <Field label="Contact email" error={s.err("contactEmail")}>{(p) => <Input {...p} type="email" value={v.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} className="h-10" />}</Field>
        <Field label="Contact phone" error={s.err("contactPhone")}>{(p) => <Input {...p} type="tel" value={v.contactPhone} onChange={(e) => set({ contactPhone: e.target.value })} className="h-10" />}</Field>
      </div>
      <Field label="Address" error={s.err("addressLine")}>{(p) => <Input {...p} value={v.addressLine} onChange={(e) => set({ addressLine: e.target.value })} className="h-10" />}</Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="City" error={s.err("city")}>{(p) => <Input {...p} value={v.city} onChange={(e) => set({ city: e.target.value })} className="h-10" />}</Field>
        <Field label="Postal code" error={s.err("postalCode")}>{(p) => <Input {...p} value={v.postalCode} onChange={(e) => set({ postalCode: e.target.value })} className="h-10" />}</Field>
        <Field label="Time zone" error={s.err("timezone")}>{(p) => (
          <Select value={v.timezone} onValueChange={(t) => set({ timezone: t })}>
            <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent className="max-h-72">{zones.map((z) => <SelectItem key={z} value={z}>{z}</SelectItem>)}</SelectContent>
          </Select>
        )}</Field>
      </div>
      <LocationFields latitude={v.latitude} longitude={v.longitude} onChange={(lat, lng) => set({ latitude: lat, longitude: lng })} errors={{ latitude: s.err("latitude"), longitude: s.err("longitude") }} />
      {canEdit && verified && (
        <p className="text-xs text-ink-muted">
          Changing the name, type, address or map location sends a verified organization back to an administrator for review.
          Contact details, the description and the time zone can be changed freely.
        </p>
      )}
      {canEdit && (
        <Button className="h-10 w-fit" onClick={() => s.save(() => updateOrganizationAction(v))}>
          {s.pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Save organization details
        </Button>
      )}
    </fieldset>
  );
}

export function CapabilitiesForm({ initial, canEdit }: { initial: CapabilitiesValue; canEdit: boolean }) {
  const s = useSave();
  const [v, setV] = useState(initial);
  return (
    <fieldset disabled={!canEdit || s.pending} className="flex flex-col gap-5">
      <CapabilitiesFields
        value={v}
        onChange={(patch) => setV((x) => ({ ...x, ...patch }))}
        errors={Object.fromEntries(Object.entries(s.errors).map(([k, m]) => [k, { message: m[0] }])) as never}
      />
      {canEdit && (
        <Button className="h-10 w-fit" onClick={() => s.save(() => updateCapabilitiesAction(v))}>
          {s.pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Save receiving capabilities
        </Button>
      )}
    </fieldset>
  );
}

export function ProfileForm({ fullName }: { fullName: string }) {
  const s = useSave();
  const [name, setName] = useState(fullName);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <Field label="Your name" error={s.err("fullName")} className="flex-1">{(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} className="h-10" />}</Field>
      <Button variant="outline" className="h-10" disabled={s.pending} onClick={() => s.save(() => updateProfileAction({ fullName: name }))}>Save</Button>
    </div>
  );
}

export function PasswordForm() {
  const s = useSave();
  const blank = { currentPassword: "", newPassword: "", confirmPassword: "" };
  const [v, setV] = useState(blank);
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Current password" error={s.err("currentPassword")}>{(p) => <Input {...p} type="password" autoComplete="current-password" value={v.currentPassword} onChange={(e) => setV({ ...v, currentPassword: e.target.value })} className="h-10" />}</Field>
        <Field label="New password" error={s.err("newPassword")}>{(p) => <Input {...p} type="password" autoComplete="new-password" value={v.newPassword} onChange={(e) => setV({ ...v, newPassword: e.target.value })} className="h-10" />}</Field>
        <Field label="Confirm new password" error={s.err("confirmPassword")}>{(p) => <Input {...p} type="password" autoComplete="new-password" value={v.confirmPassword} onChange={(e) => setV({ ...v, confirmPassword: e.target.value })} className="h-10" />}</Field>
      </div>
      <Button variant="outline" className="h-10 w-fit" disabled={s.pending} onClick={() => s.save(() => changePasswordAction(v), () => setV(blank))}>
        {s.pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Change password
      </Button>
    </div>
  );
}
