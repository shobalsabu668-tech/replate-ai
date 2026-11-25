"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowUp, Bot, Database, FlaskConical, Loader2, User } from "lucide-react";
import { askAssistantAction } from "@/app/actions/operations";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { AssistantAnswer } from "@/services/assistant";

interface Turn {
  id: number;
  question: string;
  answer?: AssistantAnswer;
  error?: string;
}

const TOOL_LABELS: Record<string, string> = {
  waste_by_category: "Recorded waste by category",
  redistribution_summary: "Verified redistribution",
  surplus_by_weekday: "Surplus by weekday",
  upcoming_deadlines: "Upcoming deadlines",
  forecast_for_date: "Forecasts",
  unmatched_listings: "Unmatched listings",
  overproduction_insights: "Overproduction evidence",
  donation_status_summary: "Donation status",
  available_matches: "Available matches",
};

export function AssistantChat({ suggestions }: { suggestions: string[] }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [question, setQuestion] = useState("");
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);
  const nextId = useRef(1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  const ask = (q: string) => {
    const text = q.trim();
    if (text.length < 3 || pending) return;
    const id = nextId.current++;
    setTurns((t) => [...t, { id, question: text }]);
    setQuestion("");
    startTransition(async () => {
      const result = await askAssistantAction({ question: text });
      setTurns((t) => t.map((turn) => (turn.id === id ? (result.ok ? { ...turn, answer: result.data } : { ...turn, error: result.error }) : turn)));
    });
  };

  return (
    <div className="flex min-h-[60vh] flex-col rounded-xl border border-line bg-card shadow-card">
      <div className="flex-1 space-y-6 overflow-y-auto p-5" aria-live="polite">
        {turns.length === 0 && (
          <div className="py-6 text-center">
            <Bot className="mx-auto size-8 text-emerald" aria-hidden />
            <p className="mt-3 font-semibold text-ink">Ask about your organization&apos;s data</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">Answers come only from your own records, with the date range and sources used.</p>
            <div className="mx-auto mt-6 flex max-w-2xl flex-wrap justify-center gap-2">
              {suggestions.map((s) => (
                <button key={s} onClick={() => ask(s)} className="rounded-full border border-line bg-canvas px-3 py-1.5 text-left text-sm text-ink hover:border-emerald/40 hover:bg-emerald-50/50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t) => (
          <div key={t.id} className="space-y-3">
            <div className="flex justify-end gap-2">
              <p className="max-w-[85%] rounded-2xl rounded-tr-sm bg-forest px-4 py-2.5 text-sm text-white">{t.question}</p>
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted"><User className="size-3.5 text-ink-muted" aria-hidden /></span>
            </div>
            <div className="flex gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-50"><Bot className="size-3.5 text-emerald-700" aria-hidden /></span>
              <div className="min-w-0 max-w-[85%] rounded-2xl rounded-tl-sm border border-line bg-canvas px-4 py-3 text-sm">
                {!t.answer && !t.error && <span className="flex items-center gap-2 text-ink-muted"><Loader2 className="size-4 animate-spin" aria-hidden /> Querying your data…</span>}
                {t.error && <p className="text-danger">{t.error}</p>}
                {t.answer && (
                  <>
                    <p className="whitespace-pre-line leading-relaxed text-ink">{t.answer.answer}</p>
                    {t.answer.notice && <p className="mt-2 text-xs text-warning">{t.answer.notice}</p>}
                    {t.answer.synthetic && (
                      <p className="mt-2 flex items-center gap-1 text-xs text-warning"><FlaskConical className="size-3.5" aria-hidden /> Includes synthetic demo data.</p>
                    )}
                    {(t.answer.toolsUsed.length > 0 || t.answer.references.length > 0) && (
                      <div className="mt-3 border-t border-line pt-2">
                        <p className="flex items-center gap-1 text-[0.7rem] font-semibold uppercase tracking-wide text-ink-muted"><Database className="size-3" aria-hidden /> Sources</p>
                        <ul className="mt-1 flex flex-col gap-0.5 text-xs text-ink-muted">
                          {t.answer.toolsUsed.map((u, i) => (
                            <li key={i}>{TOOL_LABELS[u.tool] ?? u.tool}{u.range ? ` · ${u.range.from} → ${u.range.to}` : ""} · {u.recordCount} record{u.recordCount === 1 ? "" : "s"}</li>
                          ))}
                          {t.answer.references.map((r, i) => (
                            <li key={`r${i}`}>{r.href ? <Link href={r.href} className="text-emerald-700 hover:underline">{r.label}</Link> : r.label}</li>
                          ))}
                        </ul>
                        <p className="mt-1 text-[0.7rem] text-ink-muted">{t.answer.modeLabel}</p>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form
        onSubmit={(e) => { e.preventDefault(); ask(question); }}
        className="flex items-end gap-2 border-t border-line p-3"
      >
        <label htmlFor="assistant-question" className="sr-only">Your question</label>
        <Textarea
          id="assistant-question"
          rows={1}
          maxLength={500}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(question); } }}
          placeholder="e.g. Which weekdays have the greatest surplus?"
          className="min-h-10 resize-none"
        />
        <Button type="submit" size="icon-lg" disabled={pending || question.trim().length < 3} aria-label="Ask">
          {pending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
        </Button>
      </form>
    </div>
  );
}
