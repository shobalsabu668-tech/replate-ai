"use client";

import { useState } from "react";
import { Camera, Loader2, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { suggestFromText, type ClassificationSuggestion } from "@/lib/domain/classify/rules";
import { labelFor } from "@/lib/domain/constants";

export interface AppliedSuggestion {
  category?: string;
  description?: string;
  tags?: string[];
  allergens?: string[];
  dietaryTags?: string[];
}

interface VisionSuggestion {
  category: string;
  description: string;
  tags: string[];
  visible_items: string[];
}

/**
 * Classify AI panel. Rule-based suggestions run locally from the text the
 * business typed; photo suggestions use the configured vision provider when
 * available. Nothing is applied without an explicit click.
 */
export function ClassifyPanel({
  text,
  photo,
  visionAvailable,
  onApply,
}: {
  text: { title?: string; description?: string; ingredients?: string };
  photo: File | null;
  visionAvailable: boolean;
  onApply: (s: AppliedSuggestion) => void;
}) {
  const [rules, setRules] = useState<ClassificationSuggestion | null>(null);
  const [vision, setVision] = useState<VisionSuggestion | null>(null);
  const [loading, setLoading] = useState(false);

  const runRules = () => setRules(suggestFromText(text));

  const runVision = async () => {
    if (!photo) return;
    setLoading(true);
    try {
      const body = new FormData();
      body.set("file", photo);
      const res = await fetch("/api/classify", { method: "POST", body });
      const json = await res.json();
      if (!json.ok) toast.error(json.error ?? "Image classification failed.");
      else setVision(json.suggestion);
    } catch {
      toast.error("Image classification is unavailable right now.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-emerald/25 bg-emerald-50/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-forest">
          <Sparkles className="size-4 text-emerald" aria-hidden /> Classify AI — listing assistant
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="h-8 bg-card" onClick={runRules}>
            <Wand2 className="size-3.5" aria-hidden /> Suggest from text
          </Button>
          {visionAvailable ? (
            <Button type="button" variant="outline" className="h-8 bg-card" onClick={runVision} disabled={!photo || loading}>
              {loading ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Camera className="size-3.5" aria-hidden />} Suggest from photo
            </Button>
          ) : null}
        </div>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
        Suggestions are editable and never applied automatically. They cannot establish freshness, safety or the absence of allergens — you remain responsible for the declaration.
        {!visionAvailable && " Photo classification is not configured on this server, so suggestions come from your text only."}
        {visionAvailable && " Photo suggestions send the selected photo to the configured AI provider (Anthropic)."}
      </p>

      {rules && (
        <div className="mt-3 rounded-lg border border-line bg-card p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">From your text (keyword rules)</p>
          {!rules.category && rules.allergens.length === 0 && rules.dietaryTags.length === 0 ? (
            <p className="mt-1 text-ink-muted">{rules.notes[0] ?? "No suggestions — add more detail to the title or ingredients."}</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-2">
              {rules.category && (
                <li className="flex flex-wrap items-center justify-between gap-2">
                  <span>Category: <strong>{labelFor("category", rules.category.value)}</strong> <span className="text-xs text-ink-muted">(matched “{rules.category.keywords.slice(0, 3).join("”, “")}”)</span></span>
                  <Button type="button" variant="ghost" className="h-7 px-2 text-emerald-700" onClick={() => onApply({ category: rules.category!.value })}>Apply</Button>
                </li>
              )}
              {rules.allergens.length > 0 && (
                <li className="flex flex-wrap items-center justify-between gap-2">
                  <span>Possible allergens: <strong>{rules.allergens.map((a) => labelFor("allergen", a.value)).join(", ")}</strong></span>
                  <Button type="button" variant="ghost" className="h-7 px-2 text-emerald-700" onClick={() => onApply({ allergens: rules.allergens.map((a) => a.value) })}>Add</Button>
                </li>
              )}
              {rules.dietaryTags.length > 0 && (
                <li className="flex flex-wrap items-center justify-between gap-2">
                  <span>Dietary: <strong>{rules.dietaryTags.map((d) => labelFor("dietary", d.value)).join(", ")}</strong></span>
                  <Button type="button" variant="ghost" className="h-7 px-2 text-emerald-700" onClick={() => onApply({ dietaryTags: rules.dietaryTags.map((d) => d.value) })}>Add</Button>
                </li>
              )}
              {rules.tags.length > 0 && (
                <li className="flex flex-wrap items-center justify-between gap-2">
                  <span>Tags: {rules.tags.join(", ")}</span>
                  <Button type="button" variant="ghost" className="h-7 px-2 text-emerald-700" onClick={() => onApply({ tags: rules.tags })}>Add</Button>
                </li>
              )}
              {rules.notes.map((n) => (
                <li key={n} className="text-xs text-warning">{n}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {vision && (
        <div className="mt-3 rounded-lg border border-line bg-card p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">From your photo (AI suggestion)</p>
          <p className="mt-1">Likely category: <strong>{labelFor("category", vision.category)}</strong></p>
          <p className="mt-1 text-ink-muted">{vision.description}</p>
          {vision.visible_items.length > 0 && <p className="mt-1 text-xs text-ink-muted">Visible: {vision.visible_items.join(", ")}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="h-7" onClick={() => onApply({ category: vision.category })}>Apply category</Button>
            <Button type="button" variant="outline" className="h-7" onClick={() => onApply({ description: vision.description })}>Use description</Button>
            {vision.tags.length > 0 && <Button type="button" variant="outline" className="h-7" onClick={() => onApply({ tags: vision.tags })}>Add tags</Button>}
          </div>
        </div>
      )}
    </div>
  );
}
