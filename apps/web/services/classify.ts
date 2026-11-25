import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { FOOD_CATEGORY_VALUES } from "@/lib/domain/constants";
import { validateImage } from "@/lib/domain/images";
import { getEnv, integrationStatus } from "@/lib/env";
import { DomainError } from "@/lib/errors";
import { logger } from "@/lib/logger";

/**
 * Classify AI — optional image assistance via Claude vision.
 *
 * Returns SUGGESTIONS ONLY (likely category, a draft description, tags). The
 * prompt explicitly forbids judging freshness, safety, expiry, contamination or
 * allergens, which the business must supply and verify. Only available when
 * ANTHROPIC_API_KEY is configured on the server; otherwise the UI offers the
 * manual + rule-based flow and says so.
 */
const suggestionSchema = z.object({
  category: z.enum(FOOD_CATEGORY_VALUES),
  description: z.string().max(400),
  tags: z.array(z.string().max(30)).max(6),
  visible_items: z.array(z.string().max(60)).max(8),
});

export type VisionSuggestion = z.infer<typeof suggestionSchema>;

const JSON_SCHEMA = {
  type: "object",
  properties: {
    category: { type: "string", enum: [...FOOD_CATEGORY_VALUES] },
    description: { type: "string", description: "One or two neutral sentences describing what food is visible." },
    tags: { type: "array", items: { type: "string" }, description: "Up to 6 short lowercase tags." },
    visible_items: { type: "array", items: { type: "string" }, description: "Up to 8 visible food items." },
  },
  required: ["category", "description", "tags", "visible_items"],
  additionalProperties: false,
};

const PROMPT = [
  "This photo was uploaded by a food business creating a surplus food donation listing.",
  "Identify the most likely food category and draft a short, neutral description of the food that is visible, plus a few tags.",
  "Do NOT assess or mention freshness, quality, safety, shelf life, expiry, temperature, contamination, or whether the food is suitable to eat.",
  "Do NOT list allergens or dietary claims (vegan, halal, gluten-free, etc.) — those cannot be determined from a photo.",
  "If the image does not show food, use the category \"other\" and say that no food is clearly visible.",
].join(" ");

export function visionAvailable(): boolean {
  return integrationStatus().llm;
}

export async function suggestFromImage(bytes: Uint8Array): Promise<VisionSuggestion> {
  if (!visionAvailable()) {
    throw new DomainError("not_configured", "Image classification is not configured. Enter the details manually.");
  }
  const check = validateImage(bytes);
  if (!check.ok) throw new DomainError("invalid_file", check.error);
  const env = getEnv();
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 2 });
  try {
    const response = await client.beta.messages.create({
      model: env.ANTHROPIC_MODEL,
      max_tokens: 2000,
      output_config: { effort: "low", format: { type: "json_schema", schema: JSON_SCHEMA } },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: check.type, data: Buffer.from(bytes).toString("base64") } },
            { type: "text", text: PROMPT },
          ],
        },
      ],
    });
    if (response.stop_reason === "refusal") {
      throw new DomainError("provider_declined", "The image could not be classified. Enter the details manually.");
    }
    const text = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    const parsed = suggestionSchema.safeParse(JSON.parse(text));
    if (!parsed.success) throw new DomainError("provider_error", "The classification response was not usable. Enter the details manually.");
    return parsed.data;
  } catch (error) {
    if (error instanceof DomainError) throw error;
    logger.warn("vision classification failed", {
      error: error instanceof Anthropic.APIError ? { status: error.status, name: error.name } : error,
    });
    throw new DomainError("provider_error", "Image classification is temporarily unavailable. Enter the details manually.");
  }
}
