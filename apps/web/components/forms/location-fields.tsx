"use client";

import { useState } from "react";
import { Loader2, LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "./field";

/**
 * Latitude/longitude inputs with an opt-in "use my current location" helper
 * (browser Geolocation API — the coordinates come from the user's device,
 * nothing is geocoded by a third party).
 */
export function LocationFields({
  latitude,
  longitude,
  onChange,
  errors,
  description = "Optional. Used to estimate pickup distance. Recipient coordinates are shown to businesses rounded to about 1 km.",
}: {
  latitude: string | number | undefined | null;
  longitude: string | number | undefined | null;
  onChange: (lat: string, lng: string) => void;
  errors?: { latitude?: string; longitude?: string };
  description?: string;
}) {
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const locate = () => {
    if (!("geolocation" in navigator)) {
      setGeoError("Location is not available in this browser.");
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange(pos.coords.latitude.toFixed(5), pos.coords.longitude.toFixed(5));
        setLocating(false);
      },
      (err) => {
        setGeoError(err.code === err.PERMISSION_DENIED ? "Location permission was denied." : "Could not determine your location.");
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10_000 },
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Latitude" error={errors?.latitude}>
          {(p) => <Input {...p} inputMode="decimal" value={latitude ?? ""} onChange={(e) => onChange(e.target.value, String(longitude ?? ""))} placeholder="51.50740" className="h-10" />}
        </Field>
        <Field label="Longitude" error={errors?.longitude}>
          {(p) => <Input {...p} inputMode="decimal" value={longitude ?? ""} onChange={(e) => onChange(String(latitude ?? ""), e.target.value)} placeholder="-0.12780" className="h-10" />}
        </Field>
        <Button type="button" variant="outline" onClick={locate} disabled={locating} className="h-10">
          {locating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <LocateFixed className="size-4" aria-hidden />}
          Use my location
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-ink-muted">{geoError ?? description}</p>
    </div>
  );
}

export function useTimeZones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
}
