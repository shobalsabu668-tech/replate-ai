import type { Allergen, DietaryTag, FoodCategory } from "../constants";

/**
 * Classify AI — rule-based structuring of information the business supplied.
 *
 * This is deterministic keyword matching over the title, description and
 * ingredient text the user typed. It produces SUGGESTIONS that the business
 * must review; it never infers freshness, safety or the absence of allergens.
 * Suggested allergens are additive hints ("we saw 'cashew' → tree nuts"); the
 * business remains responsible for the full allergen declaration.
 */

const CATEGORY_KEYWORDS: Record<FoodCategory, string[]> = {
  bakery: ["bread", "loaf", "loaves", "baguette", "croissant", "pastry", "pastries", "muffin", "bagel", "roll", "bun", "cake", "scone", "sourdough", "brioche", "donut", "doughnut", "cookie", "biscuit", "pita", "naan", "focaccia"],
  fruits: ["apple", "banana", "orange", "grape", "berry", "berries", "strawberr", "mango", "pear", "melon", "pineapple", "fruit", "kiwi", "citrus", "peach", "plum"],
  vegetables: ["carrot", "lettuce", "tomato", "potato", "onion", "spinach", "broccoli", "cabbage", "pepper", "cucumber", "vegetable", "veg box", "kale", "courgette", "zucchini", "salad leaves"],
  dairy: ["milk", "yoghurt", "yogurt", "cheese", "butter", "cream", "paneer", "kefir", "dairy"],
  packaged_food: ["sealed", "packaged", "tinned", "canned", "jar", "packet", "bottled", "carton", "boxed", "pasta packs", "cereal"],
  prepared_meals: ["curry", "rice", "biryani", "stew", "soup", "casserole", "lasagne", "lasagna", "pasta bake", "meal", "dish", "sandwich", "wrap", "burrito", "dal", "dhal", "noodle", "stir fry", "stir-fry", "roast", "chili", "chilli", "risotto", "pie", "tray"],
  other: [],
};

const ALLERGEN_KEYWORDS: Record<Allergen, string[]> = {
  gluten: ["wheat", "flour", "bread", "pasta", "barley", "rye", "spelt", "couscous", "semolina", "noodle", "pastry", "breadcrumb", "seitan"],
  crustaceans: ["prawn", "shrimp", "crab", "lobster", "crayfish", "langoustine"],
  eggs: ["egg", "mayonnaise", "mayo", "meringue", "custard", "omelette", "frittata"],
  fish: ["fish", "salmon", "tuna", "cod", "anchov", "sardine", "haddock", "mackerel"],
  peanuts: ["peanut", "groundnut", "satay"],
  soybeans: ["soy", "soya", "tofu", "edamame", "miso", "tempeh"],
  milk: ["milk", "cheese", "butter", "cream", "yoghurt", "yogurt", "paneer", "ghee", "whey", "custard"],
  tree_nuts: ["almond", "cashew", "walnut", "pecan", "pistachio", "hazelnut", "macadamia", "brazil nut", "pine nut"],
  celery: ["celery", "celeriac"],
  mustard: ["mustard"],
  sesame: ["sesame", "tahini", "hummus", "houmous"],
  sulphites: ["sulphite", "sulfite", "wine", "dried apricot"],
  lupin: ["lupin"],
  molluscs: ["mussel", "oyster", "squid", "clam", "scallop", "octopus", "snail"],
};

const MEAT_KEYWORDS = ["chicken", "beef", "pork", "lamb", "mutton", "bacon", "ham", "sausage", "turkey", "duck", "meat", "goat", "veal", "chorizo", "salami", "pepperoni"];
const DIETARY_KEYWORDS: Partial<Record<DietaryTag, string[]>> = {
  vegan: ["vegan", "plant-based", "plant based"],
  vegetarian: ["vegetarian", "veggie", "meat-free", "meat free"],
  halal: ["halal"],
  kosher: ["kosher"],
  gluten_free: ["gluten-free", "gluten free"],
  dairy_free: ["dairy-free", "dairy free"],
  nut_free: ["nut-free", "nut free"],
};

export interface Evidence {
  value: string;
  keywords: string[];
}

export interface ClassificationSuggestion {
  method: "rules";
  category: Evidence | null;
  allergens: Evidence[];
  dietaryTags: Evidence[];
  tags: string[];
  description: string | null;
  notes: string[];
}

function findKeywords(text: string, keywords: readonly string[]): string[] {
  const hits: string[] = [];
  for (const kw of keywords) {
    const pattern = new RegExp(`(^|[^a-z])${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
    if (pattern.test(text)) hits.push(kw);
  }
  return hits;
}

export function suggestFromText(input: { title?: string; description?: string; ingredients?: string }): ClassificationSuggestion {
  const text = [input.title, input.description, input.ingredients].filter(Boolean).join(" \n ").toLowerCase();
  const notes: string[] = [];
  if (text.trim().length < 3) {
    return { method: "rules", category: null, allergens: [], dietaryTags: [], tags: [], description: null, notes: ["Add a title or ingredients to get suggestions."] };
  }

  let best: Evidence | null = null;
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS) as [FoodCategory, string[]][]) {
    const hits = findKeywords(text, keywords);
    if (hits.length > (best?.keywords.length ?? 0)) best = { value: category, keywords: hits };
  }

  const allergens: Evidence[] = [];
  for (const [allergen, keywords] of Object.entries(ALLERGEN_KEYWORDS) as [Allergen, string[]][]) {
    const hits = findKeywords(text, keywords);
    // "gluten-free" must not trigger the gluten allergen; "dairy-free" not milk.
    if (allergen === "gluten" && /gluten[- ]free/.test(text) && hits.length === 0) continue;
    if (hits.length > 0) allergens.push({ value: allergen, keywords: hits });
  }

  const dietaryTags: Evidence[] = [];
  const meatHits = findKeywords(text, MEAT_KEYWORDS);
  for (const [tag, keywords] of Object.entries(DIETARY_KEYWORDS) as [DietaryTag, string[]][]) {
    const hits = findKeywords(text, keywords);
    if (hits.length === 0) continue;
    if ((tag === "vegan" || tag === "vegetarian") && meatHits.length > 0) {
      notes.push(`"${hits[0]}" was mentioned, but so was "${meatHits[0]}" — check the dietary information.`);
      continue;
    }
    dietaryTags.push({ value: tag, keywords: hits });
  }
  if (dietaryTags.some((d) => d.value === "vegan") && !dietaryTags.some((d) => d.value === "vegetarian")) {
    dietaryTags.push({ value: "vegetarian", keywords: ["vegan"] });
  }

  const tags = [...new Set([...(best?.keywords ?? []), ...meatHits])].slice(0, 6);
  const title = (input.title ?? "").trim();
  const description = title
    ? `${title}${best ? ` (${best.value.replace(/_/g, " ")})` : ""}. ${
        input.ingredients?.trim() ? `Ingredients as supplied: ${input.ingredients.trim().slice(0, 240)}.` : ""
      }`.trim()
    : null;

  if (allergens.length > 0) {
    notes.push("Allergen suggestions come from keywords only. Declare every allergen present — absence cannot be inferred.");
  }
  return { method: "rules", category: best, allergens, dietaryTags, tags, description, notes };
}
