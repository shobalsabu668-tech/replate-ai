"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ImagePlus, Loader2, ShieldCheck, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { createListingAction, deleteListingImageAction, updateListingAction } from "@/app/actions/listings";
import { applyFieldErrors, ChipGroup, Field, FormError } from "@/components/forms/field";
import { LocationFields } from "@/components/forms/location-fields";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ALLERGENS, DIETARY_TAGS, FOOD_CATEGORIES, QUANTITY_UNITS, STORAGE_REQUIREMENTS } from "@/lib/domain/constants";
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/domain/images";
import { cn } from "@/lib/utils";
import { listingSchema } from "@/lib/validation";
import { ClassifyPanel, type AppliedSuggestion } from "./classify-panel";

type Values = z.input<typeof listingSchema>;

export interface ExistingImage {
  id: string;
  url: string | null;
  altText: string | null;
}

const MAX_PHOTOS = 4;

function FormSection({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-card p-5 shadow-card sm:p-6">
      <h2 className="text-[0.95rem] font-semibold text-ink">{title}</h2>
      {description && <p className="mt-0.5 text-[0.8rem] text-ink-muted">{description}</p>}
      <div className="mt-5 flex flex-col gap-5">{children}</div>
    </section>
  );
}

/** Format "now + h hours" as a datetime-local value in the browser's zone. */
function localPlus(hours: number): string {
  const d = new Date(Date.now() + hours * 3_600_000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function ListingForm({
  mode,
  listingId,
  defaults,
  visionAvailable,
  existingImages = [],
  orgVerified,
  timezone,
}: {
  mode: "create" | "edit";
  listingId?: string;
  defaults: Partial<Values>;
  visionAvailable: boolean;
  existingImages?: ExistingImage[];
  orgVerified: boolean;
  timezone: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [images, setImages] = useState(existingImages);
  const [noAllergens, setNoAllergens] = useState(Boolean(defaults.allergensConfirmed) && (defaults.allergens?.length ?? 0) === 0);

  const form = useForm<Values>({
    resolver: zodResolver(listingSchema),
    defaultValues: {
      title: "",
      description: "",
      category: "prepared_meals",
      quantity: "" as unknown as number,
      unit: "kg",
      portions: undefined,
      preparedAt: "",
      availableFrom: localPlus(0),
      collectionDeadline: localPlus(4),
      storageRequirement: "refrigerated",
      dietaryTags: [],
      allergens: [],
      allergensConfirmed: false,
      ingredients: "",
      pickupAddress: "",
      instructions: "",
      tags: [],
      aiAssisted: false,
      safetyAttestation: false,
      publish: false,
      ...defaults,
    },
  });
  const { register, control, watch, setValue, formState } = form;
  const errors = formState.errors;
  const unit = watch("unit");
  const previews = useMemo(() => photos.map((f) => ({ file: f, url: URL.createObjectURL(f) })), [photos]);

  const applySuggestion = (s: AppliedSuggestion) => {
    if (s.category) setValue("category", s.category as Values["category"], { shouldDirty: true });
    if (s.description) setValue("description", s.description, { shouldDirty: true });
    if (s.tags) setValue("tags", [...new Set([...(form.getValues("tags") ?? []), ...s.tags])].slice(0, 12), { shouldDirty: true });
    if (s.allergens) {
      setValue("allergens", [...new Set([...(form.getValues("allergens") ?? []), ...s.allergens])] as Values["allergens"], { shouldDirty: true });
      setNoAllergens(false);
    }
    if (s.dietaryTags) setValue("dietaryTags", [...new Set([...(form.getValues("dietaryTags") ?? []), ...s.dietaryTags])] as Values["dietaryTags"], { shouldDirty: true });
    setValue("aiAssisted", true);
    toast.success("Suggestion applied — review it before saving.");
  };

  const addPhotos = (files: FileList | null) => {
    if (!files) return;
    const accepted: File[] = [];
    for (const f of Array.from(files)) {
      if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(f.type)) toast.error(`${f.name}: only JPEG, PNG or WebP images.`);
      else if (f.size > MAX_IMAGE_BYTES) toast.error(`${f.name}: images must be 5 MB or smaller.`);
      else accepted.push(f);
    }
    setPhotos((p) => [...p, ...accepted].slice(0, MAX_PHOTOS - images.length));
  };

  const uploadPhotos = async (id: string) => {
    let failed = 0;
    for (const photo of photos) {
      const body = new FormData();
      body.set("file", photo);
      const res = await fetch(`/api/listings/${id}/images`, { method: "POST", body });
      const json = await res.json().catch(() => ({ ok: false }));
      if (!json.ok) {
        failed += 1;
        toast.error(json.error ?? `Could not upload ${photo.name}.`);
      }
    }
    return failed;
  };

  const submit = (publish: boolean) =>
    form.handleSubmit((values) =>
      startTransition(async () => {
        setFormError(null);
        if (values.allergensConfirmed && (values.allergens?.length ?? 0) === 0 && !noAllergens) {
          form.setError("allergensConfirmed", { message: "Select the allergens present, or tick “None of the 14 listed allergens are present”." }, { shouldFocus: true });
          return;
        }
        const payload = { ...values, publish, allergensConfirmed: values.allergensConfirmed };
        const result = mode === "create" ? await createListingAction(payload) : await updateListingAction(listingId!, payload);
        if (!result.ok) {
          setFormError(result.error);
          applyFieldErrors(form, result.fieldErrors);
          return;
        }
        const id = mode === "create" ? (result.data as { id: string }).id : listingId!;
        const failed = await uploadPhotos(id);
        const data = result.data as { published?: boolean; notice?: string };
        if (data?.notice) toast.message(data.notice);
        else toast.success(mode === "create" ? (data?.published ? "Listing published to eligible recipients." : "Draft saved.") : "Listing updated.");
        if (failed === 0) setPhotos([]);
        router.push(`/app/business/surplus/${id}`);
        router.refresh();
      }),
    )();

  const removeExisting = (imageId: string) =>
    startTransition(async () => {
      const result = await deleteListingImageAction(imageId, listingId!);
      if (result.ok) {
        setImages((imgs) => imgs.filter((i) => i.id !== imageId));
        toast.success("Photo removed.");
      } else toast.error(result.error);
    });

  return (
    <form onSubmit={(e) => e.preventDefault()} noValidate className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="flex min-w-0 flex-col gap-6">
        <FormError message={formError} />
        <FormSection title="Food" description="What is being donated. Clear titles help recipients decide quickly.">
          <Field label="Title" required error={errors.title?.message}>
            {(p) => <Input {...p} {...register("title")} placeholder="e.g. Vegetable biryani trays" className="h-10" />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" required error={errors.category?.message}>
              {(p) => (
                <Controller
                  control={control}
                  name="category"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{FOOD_CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                />
              )}
            </Field>
            <Field label="Tags" description="Comma-separated, optional." error={errors.tags?.message as string | undefined}>
              {(p) => (
                <Controller
                  control={control}
                  name="tags"
                  render={({ field }) => (
                    <Input {...p} className="h-10" value={(field.value ?? []).join(", ")} onChange={(e) => field.onChange(e.target.value.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 12))} placeholder="rice, curry, trays" />
                  )}
                />
              )}
            </Field>
          </div>
          <Field label="Description" error={errors.description?.message}>
            {(p) => <Textarea {...p} {...register("description")} rows={3} maxLength={2000} placeholder="Portion size, packaging, anything a recipient should know." />}
          </Field>
          <Field label="Ingredients" description="Used to highlight possible allergens. Optional." error={errors.ingredients?.message}>
            {(p) => <Textarea {...p} {...register("ingredients")} rows={2} maxLength={2000} />}
          </Field>
        </FormSection>

        <FormSection title="Quantity and timing" description={`Times are in your organization's time zone (${timezone}).`}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Quantity" required error={errors.quantity?.message}>
              {(p) => <Input {...p} {...register("quantity")} inputMode="decimal" className="h-10" />}
            </Field>
            <Field label="Unit" required error={errors.unit?.message}>
              {(p) => (
                <Controller
                  control={control}
                  name="unit"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={(v) => { field.onChange(v); if (v === "portions") setValue("portions", undefined); }}>
                      <SelectTrigger {...p} className="h-10 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>{QUANTITY_UNITS.map((u) => <SelectItem key={u.value} value={u.value}>{u.label}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                />
              )}
            </Field>
            {unit !== "portions" && (
              <Field label="Approx. portions" description="Optional; never converted automatically." error={errors.portions?.message}>
                {(p) => <Input {...p} {...register("portions")} inputMode="numeric" className="h-10" />}
              </Field>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Prepared at" description="Optional." error={errors.preparedAt?.message}>
              {(p) => <Input {...p} {...register("preparedAt")} type="datetime-local" className="h-10" />}
            </Field>
            <Field label="Available from" required error={errors.availableFrom?.message}>
              {(p) => <Input {...p} {...register("availableFrom")} type="datetime-local" className="h-10" />}
            </Field>
            <Field label="Collection deadline" required error={errors.collectionDeadline?.message}>
              {(p) => <Input {...p} {...register("collectionDeadline")} type="datetime-local" className="h-10" />}
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            Deadline presets:
            {[2, 4, 8, 24].map((h) => (
              <button key={h} type="button" onClick={() => setValue("collectionDeadline", localPlus(h), { shouldValidate: formState.isSubmitted })} className="rounded-full border border-line px-2.5 py-1 font-medium text-ink hover:border-emerald/40">
                +{h} h
              </button>
            ))}
          </div>
        </FormSection>

        <FormSection title="Storage, dietary and allergen information" description="Recipients are matched on this information. It must be accurate.">
          <Field label="Storage requirement" required error={errors.storageRequirement?.message}>
            {() => (
              <Controller
                control={control}
                name="storageRequirement"
                render={({ field }) => (
                  <div role="radiogroup" aria-label="Storage requirement" className="grid gap-2 sm:grid-cols-4">
                    {STORAGE_REQUIREMENTS.map((s) => (
                      <button key={s.value} type="button" role="radio" aria-checked={field.value === s.value} onClick={() => field.onChange(s.value)}
                        className={cn("rounded-lg border px-3 py-2.5 text-left transition-colors", field.value === s.value ? "border-emerald bg-emerald-50" : "border-line hover:border-emerald/40")}>
                        <span className="block text-sm font-medium text-ink">{s.label}</span>
                        <span className="block text-xs text-ink-muted">{s.description}</span>
                      </button>
                    ))}
                  </div>
                )}
              />
            )}
          </Field>
          <div className="flex flex-col gap-2">
            <p className="text-[0.82rem] font-medium text-ink">Dietary information</p>
            <Controller control={control} name="dietaryTags" render={({ field }) => <ChipGroup ariaLabel="Dietary information" options={DIETARY_TAGS} value={(field.value ?? []) as string[]} onChange={field.onChange} />} />
          </div>
          <div className="flex flex-col gap-2">
            <p className="text-[0.82rem] font-medium text-ink">Allergens present</p>
            <Controller
              control={control}
              name="allergens"
              render={({ field }) => (
                <ChipGroup ariaLabel="Allergens present" tone="danger" options={ALLERGENS} value={(field.value ?? []) as string[]} onChange={(v) => { field.onChange(v); if (v.length) setNoAllergens(false); }} />
              )}
            />
            <label className="mt-1 flex items-center gap-2 text-sm text-ink">
              <Checkbox checked={noAllergens} onCheckedChange={(v) => { const on = v === true; setNoAllergens(on); if (on) setValue("allergens", []); }} />
              None of the 14 listed allergens are present
            </label>
          </div>
          <div className="flex flex-col gap-3 rounded-lg border border-line bg-canvas p-4">
            <Controller
              control={control}
              name="allergensConfirmed"
              render={({ field }) => (
                <label className="flex items-start gap-2.5 text-sm text-ink">
                  <Checkbox checked={Boolean(field.value)} onCheckedChange={(v) => field.onChange(v === true)} className="mt-0.5" aria-invalid={Boolean(errors.allergensConfirmed)} />
                  <span>I confirm the allergen information above is complete and accurate{watch("allergens")?.length === 0 && !noAllergens ? " (select allergens, or tick “none present”)" : ""}.</span>
                </label>
              )}
            />
            {errors.allergensConfirmed && <p className="text-xs font-medium text-danger">{errors.allergensConfirmed.message}</p>}
            <Controller
              control={control}
              name="safetyAttestation"
              render={({ field }) => (
                <label className="flex items-start gap-2.5 text-sm text-ink">
                  <Checkbox checked={Boolean(field.value)} onCheckedChange={(v) => field.onChange(v === true)} className="mt-0.5" aria-invalid={Boolean(errors.safetyAttestation)} />
                  <span>This food has been prepared, stored and handled in line with applicable food-safety regulations, and my organization remains responsible for it until handover.</span>
                </label>
              )}
            />
            {errors.safetyAttestation && <p className="text-xs font-medium text-danger">{errors.safetyAttestation.message}</p>}
          </div>
        </FormSection>

        <FormSection title="Pickup" description="Shown to verified recipients who can receive this food.">
          <Field label="Pickup address" required error={errors.pickupAddress?.message}>
            {(p) => <Input {...p} {...register("pickupAddress")} className="h-10" />}
          </Field>
          <LocationFields
            latitude={watch("pickupLatitude") as string | undefined}
            longitude={watch("pickupLongitude") as string | undefined}
            onChange={(lat, lng) => { setValue("pickupLatitude", lat as unknown as number); setValue("pickupLongitude", lng as unknown as number); }}
            errors={{ latitude: errors.pickupLatitude?.message, longitude: errors.pickupLongitude?.message }}
            description="Used to compute approximate distances to recipients. Without coordinates, distance is excluded from the match score."
          />
          <Field label="Instructions for collection" description="Optional. Access, parking, packaging to bring." error={errors.instructions?.message}>
            {(p) => <Textarea {...p} {...register("instructions")} rows={2} maxLength={1000} />}
          </Field>
        </FormSection>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
        <section className="rounded-xl border border-line bg-card p-4 shadow-card">
          <h2 className="text-sm font-semibold text-ink">Photos</h2>
          <p className="mt-0.5 text-xs text-ink-muted">Up to {MAX_PHOTOS} · JPEG, PNG or WebP · 5 MB each</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {images.map((img) => (
              <div key={img.id} className="group relative aspect-square overflow-hidden rounded-lg border border-line bg-muted">
                {img.url && <img src={img.url} alt={img.altText ?? "Listing photo"} className="size-full object-cover" />}
                <button type="button" onClick={() => removeExisting(img.id)} className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-card/90 text-danger shadow" aria-label="Remove photo">
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
            {previews.map((p, i) => (
              <div key={p.url} className="relative aspect-square overflow-hidden rounded-lg border border-line bg-muted">
                <img src={p.url} alt={`New photo ${i + 1}`} className="size-full object-cover" />
                <button type="button" onClick={() => setPhotos((ph) => ph.filter((_, j) => j !== i))} className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-card/90 text-ink shadow" aria-label="Remove selected photo">
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
            {images.length + photos.length < MAX_PHOTOS && (
              <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line text-xs text-ink-muted hover:border-emerald/50 hover:text-ink">
                <ImagePlus className="size-5" aria-hidden />
                Add photo
                <input type="file" accept={ALLOWED_IMAGE_TYPES.join(",")} multiple className="sr-only" onChange={(e) => { addPhotos(e.target.files); e.target.value = ""; }} />
              </label>
            )}
          </div>
          {photos.length > 0 && <p className="mt-2 text-xs text-ink-muted">Selected photos upload when you save.</p>}
        </section>

        <ClassifyPanel
          text={{ title: watch("title"), description: watch("description") as string | undefined, ingredients: watch("ingredients") as string | undefined }}
          photo={photos[0] ?? null}
          visionAvailable={visionAvailable}
          onApply={applySuggestion}
        />

        <section className="rounded-xl border border-line bg-card p-4 shadow-card">
          <div className="flex flex-col gap-2">
            <Button type="button" className="h-10" disabled={pending} onClick={() => submit(true)}>
              {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ShieldCheck className="size-4" aria-hidden />}
              {mode === "create" ? "Publish to recipients" : "Save and publish"}
            </Button>
            <Button type="button" variant="outline" className="h-10" disabled={pending} onClick={() => submit(false)}>
              {mode === "create" ? "Save as draft" : "Save changes"}
            </Button>
          </div>
          {!orgVerified && (
            <p className="mt-3 text-xs leading-relaxed text-warning">
              Your organization is pending verification. Listings are saved as drafts until it is verified.
            </p>
          )}
        </section>
      </aside>
    </form>
  );
}
