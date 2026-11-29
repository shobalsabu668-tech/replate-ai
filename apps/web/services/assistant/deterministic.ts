import { addDays } from "@/lib/domain/time";

/**
 * Deterministic intent routing for the AI Analyst (used when no LLM provider is
 * configured, and as the fallback when the provider fails). Pure and unit-tested.
 */
export interface Intent {
  tool: string;
  input: Record<string, unknown>;
}

export function resolveDateRange(question: string, today: string): { from: string; to: string } {
  const q = question.toLowerCase();
  if (/\btoday\b/.test(q)) return { from: today, to: today };
  if (/\byesterday\b/.test(q)) return { from: addDays(today, -1), to: addDays(today, -1) };
  if (/\bthis week\b/.test(q)) {
    const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
    return { from: addDays(today, -((dow + 6) % 7)), to: today };
  }
  if (/\blast week\b/.test(q)) {
    const dow = new Date(`${today}T00:00:00Z`).getUTCDay();
    const thisMonday = addDays(today, -((dow + 6) % 7));
    return { from: addDays(thisMonday, -7), to: addDays(thisMonday, -1) };
  }
  if (/\bthis month\b/.test(q)) return { from: `${today.slice(0, 8)}01`, to: today };
  if (/\blast month\b/.test(q)) {
    const first = `${today.slice(0, 8)}01`;
    const lastOfPrev = addDays(first, -1);
    return { from: `${lastOfPrev.slice(0, 8)}01`, to: lastOfPrev };
  }
  if (/\bthis year\b/.test(q)) return { from: `${today.slice(0, 4)}-01-01`, to: today };
  const days = /\b(?:last|past)\s+(\d{1,3})\s+days?\b/.exec(q);
  if (days) return { from: addDays(today, -(Math.min(366, Number(days[1])) - 1)), to: today };
  if (/\b(?:last|past)\s+(?:quarter|3 months|90 days)\b/.test(q)) return { from: addDays(today, -89), to: today };
  return { from: addDays(today, -29), to: today };
}

const RULES: Array<{ test: RegExp; tool: string; roles?: Array<"business" | "recipient"> }> = [
  { test: /forecast|tomorrow|predict|how much (?:should we|to) (?:prepare|cook|make)/i, tool: "forecast_for_date", roles: ["business"] },
  { test: /deadline|expir|approaching|urgent|due soon|running out of time/i, tool: "upcoming_deadlines" },
  { test: /unmatched|not (?:yet )?(?:been )?(?:matched|accepted|claimed)|no (?:offers|takers)|unclaimed listings/i, tool: "unmatched_listings", roles: ["business"] },
  { test: /reduce|overproduc|over-produc|operational change|improve|cut (?:down )?waste|recommend.*(?:change|action)/i, tool: "overproduction_insights", roles: ["business"] },
  { test: /compost|landfill|recycl|divert|anaerobic|digestion|animal feed|incinerat|where (?:did|does) (?:our |the |all )?(?:food )?(?:waste|discarded food) go/i, tool: "waste_destinations", roles: ["business"] },
  { test: /weekday|day of (?:the )?week|which days?|busiest day/i, tool: "surplus_by_weekday", roles: ["business"] },
  { test: /(?:waste|discard|thrown|bin).*(?:categor|highest|most|which)|(?:categor|which).*(?:waste|discard)/i, tool: "waste_by_category", roles: ["business"] },
  { test: /redistribut|confirmed|donat(?:ed|ions?).*(?:total|how much|month|week)|how much (?:food )?(?:have we|did we) (?:give|donat|receiv)|received/i, tool: "redistribution_summary" },
  { test: /match|eligible|available (?:food|listings)|what can we (?:get|collect|request)/i, tool: "available_matches", roles: ["recipient"] },
  { test: /status|pending|active donations|in progress|offers?/i, tool: "donation_status_summary" },
  { test: /waste|discard/i, tool: "waste_by_category", roles: ["business"] },
];

export function routeQuestion(question: string, role: "business" | "recipient", today: string): Intent | null {
  for (const rule of RULES) {
    if (rule.roles && !rule.roles.includes(role)) continue;
    if (!rule.test.test(question)) continue;
    const range = resolveDateRange(question, today);
    switch (rule.tool) {
      case "forecast_for_date": {
        const date = /\btoday\b/i.test(question) ? today : /(\d{4}-\d{2}-\d{2})/.exec(question)?.[1] ?? addDays(today, 1);
        return { tool: rule.tool, input: { date } };
      }
      case "upcoming_deadlines": {
        const hours = /\b(\d{1,3})\s*(?:h|hours?)\b/i.exec(question);
        const days = /\b(\d)\s*days?\b/i.exec(question);
        return { tool: rule.tool, input: { hours: hours ? Number(hours[1]) : days ? Number(days[1]) * 24 : 24 } };
      }
      case "unmatched_listings":
      case "donation_status_summary":
      case "available_matches":
        return { tool: rule.tool, input: {} };
      default:
        return { tool: rule.tool, input: range };
    }
  }
  return null;
}

export const SUGGESTED_QUESTIONS: Record<"business" | "recipient", string[]> = {
  business: [
    "Which food categories have the highest recorded waste?",
    "How much of our waste was kept out of landfill?",
    "What was our total confirmed redistribution this month?",
    "Which weekdays have the greatest surplus?",
    "Which donations are approaching their collection deadline?",
    "What is our forecast for tomorrow?",
    "Which listings are not yet matched?",
    "What operational changes could reduce recurring overproduction?",
  ],
  recipient: [
    "How much food have we received this month?",
    "Which pickups are approaching their deadline?",
    "What available food are we eligible for?",
    "What is the status of our offers and donations?",
  ],
};
