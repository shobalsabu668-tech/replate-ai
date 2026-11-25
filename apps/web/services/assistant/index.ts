import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { OrgContext } from "@/lib/auth/guards";
import { withSystem } from "@/lib/db";
import { localDateString } from "@/lib/domain/time";
import { getEnv, integrationStatus } from "@/lib/env";
import { logger } from "@/lib/logger";
import { routeQuestion, SUGGESTED_QUESTIONS } from "./deterministic";
import { toolsFor, type Reference, type ToolResult } from "./tools";

export type AssistantMode = "llm" | "deterministic";

export interface AssistantAnswer {
  mode: AssistantMode;
  modeLabel: string;
  answer: string;
  references: Reference[];
  toolsUsed: { tool: string; range?: { from: string; to: string }; recordCount: number }[];
  synthetic: boolean;
  notice?: string;
  generatedAt: string;
}

const MAX_TOOL_ROUNDS = 5;

function systemPrompt(ctx: OrgContext, today: string): string {
  return [
    "You are the REPLATE AI Analyst for a food waste prevention and redistribution platform.",
    `You are answering for one ${ctx.organization.kind === "business" ? "food business" : "recipient organization"}. Today is ${today} in the organization's time zone (${ctx.organization.timezone}).`,
    "Ground every statement in the results of the provided tools. Call tools to fetch the data you need; never estimate, extrapolate or invent a number that a tool did not return.",
    "If the tools return no data, say plainly that the information is not available and suggest what data the organization could record.",
    "Keep these definitions exact: 'redistributed' means donations whose handover both organizations confirmed; listed or accepted food is not redistributed. Forecast-based figures are estimates and must be called estimates.",
    "When a tool result is marked synthetic, state that the figures come from synthetic demo data.",
    "Do not give food safety guarantees. Mention the date range you used. Answer in under 200 words, in plain prose with short lists where helpful.",
  ].join("\n");
}

async function deterministicAnswer(ctx: OrgContext, question: string, today: string): Promise<AssistantAnswer> {
  const intent = routeQuestion(question, ctx.organization.kind, today);
  const generatedAt = new Date().toISOString();
  if (!intent) {
    return {
      mode: "deterministic",
      modeLabel: "Deterministic analytics",
      answer:
        "I can answer questions about recorded waste, confirmed redistribution, surplus by weekday, upcoming deadlines, forecasts, unmatched listings and donation status. Try one of the suggested questions.",
      references: [],
      toolsUsed: [],
      synthetic: false,
      generatedAt,
    };
  }
  const tool = toolsFor(ctx.organization.kind).find((t) => t.name === intent.tool);
  if (!tool) throw new Error(`Unknown tool ${intent.tool}`);
  const result = await tool.run(ctx, intent.input);
  return {
    mode: "deterministic",
    modeLabel: "Deterministic analytics",
    answer: result.summary,
    references: result.references,
    toolsUsed: [{ tool: result.tool, range: result.range, recordCount: result.recordCount }],
    synthetic: Boolean(result.synthetic),
    generatedAt,
  };
}

async function llmAnswer(ctx: OrgContext, question: string, today: string): Promise<AssistantAnswer> {
  const env = getEnv();
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 60_000, maxRetries: 2 });
  const specs = toolsFor(ctx.organization.kind);
  const tools: Anthropic.Beta.BetaTool[] = specs.map((s) => ({
    name: s.name,
    description: s.description,
    input_schema: s.input_schema as Anthropic.Beta.BetaTool.InputSchema,
    strict: true,
  }));
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: question }];
  const results: ToolResult[] = [];

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const response = await client.beta.messages.create({
      model: env.ANTHROPIC_MODEL,
      max_tokens: 16000,
      system: systemPrompt(ctx, today),
      tools,
      tool_choice: { type: "auto" },
      output_config: { effort: "medium" },
      // Server-side fallback: if the model declines, the API re-runs the request on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages,
    });

    if (response.stop_reason === "refusal") {
      throw new Error("The AI provider declined to answer this question.");
    }
    const toolUses = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    if (response.stop_reason !== "tool_use" || toolUses.length === 0 || round === MAX_TOOL_ROUNDS) {
      const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (results.length === 0) {
        // Never present an ungrounded answer: require at least one tool call.
        throw new Error("The model answered without consulting organization data.");
      }
      const references = results.flatMap((r) => r.references);
      return {
        mode: "llm",
        modeLabel: `Claude (${env.ANTHROPIC_MODEL}) with read-only data tools`,
        answer: text || results.map((r) => r.summary).join("\n\n"),
        references: references.filter((r, i) => references.findIndex((x) => x.label === r.label && x.href === r.href) === i).slice(0, 10),
        toolsUsed: results.map((r) => ({ tool: r.tool, range: r.range, recordCount: r.recordCount })),
        synthetic: results.some((r) => r.synthetic),
        generatedAt: new Date().toISOString(),
      };
    }

    messages.push({ role: "assistant", content: response.content });
    const toolResults: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const use of toolUses) {
      const spec = specs.find((s) => s.name === use.name);
      if (!spec) {
        toolResults.push({ type: "tool_result", tool_use_id: use.id, content: `Unknown tool ${use.name}`, is_error: true });
        continue;
      }
      try {
        const input = (use.input && typeof use.input === "object" ? use.input : {}) as Record<string, unknown>;
        const result = await spec.run(ctx, input);
        results.push(result);
        toolResults.push({
          type: "tool_result",
          tool_use_id: use.id,
          content: JSON.stringify({ range: result.range, synthetic: Boolean(result.synthetic), recordCount: result.recordCount, data: result.data }),
        });
      } catch (error) {
        logger.warn("assistant tool failed", { tool: use.name, error });
        toolResults.push({ type: "tool_result", tool_use_id: use.id, content: "The data query failed.", is_error: true });
      }
    }
    messages.push({ role: "user", content: toolResults });
  }
  throw new Error("Tool loop ended unexpectedly.");
}

export async function askAssistant(ctx: OrgContext, question: string): Promise<AssistantAnswer> {
  const today = localDateString(new Date(), ctx.organization.timezone);
  const useLlm = integrationStatus().llm;
  let answer: AssistantAnswer;
  if (useLlm) {
    try {
      answer = await llmAnswer(ctx, question, today);
    } catch (error) {
      logger.warn("LLM assistant failed; falling back to deterministic mode", {
        error: error instanceof Anthropic.APIError ? { status: error.status, name: error.name } : error,
      });
      answer = await deterministicAnswer(ctx, question, today);
      answer.notice = "The language-model provider was unavailable for this question, so this answer comes from the deterministic analytics engine.";
    }
  } else {
    answer = await deterministicAnswer(ctx, question, today);
  }
  // Audit without storing the question text itself.
  await withSystem((tx) => tx`
    insert into public.audit_logs (actor_user_id, actor_org_id, organization_id, action, entity_type, source, metadata)
    values (${ctx.user.id}, ${ctx.organization.id}, ${ctx.organization.id}, 'assistant.query', 'assistant', 'app',
            ${tx.json({ mode: answer.mode, tools: answer.toolsUsed.map((t) => t.tool), questionLength: question.length } as never)})`).catch(() => {});
  return answer;
}

export function assistantMode(): { mode: AssistantMode; label: string; description: string } {
  return integrationStatus().llm
    ? {
        mode: "llm",
        label: "Claude via Anthropic API",
        description:
          "Questions are answered by Claude using read-only, organization-scoped data tools. Only aggregated figures, item names and organization names are sent to Anthropic — never contact details.",
      }
    : {
        mode: "deterministic",
        label: "Deterministic analytics",
        description:
          "No language-model provider is configured. Questions are matched to predefined analytics queries and answered with exact figures from your data.",
      };
}

export { SUGGESTED_QUESTIONS };
