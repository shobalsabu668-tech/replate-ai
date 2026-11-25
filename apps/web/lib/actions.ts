import "server-only";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import { actionError, type ActionResult } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { fieldErrors } from "@/lib/validation";

/** Thrown when input fails server-side validation. */
export class ValidationFailure extends Error {
  constructor(public readonly errors: Record<string, string[]>) {
    super("Validation failed");
  }
}

/** Validate untrusted input on the server. Never trust client-side validation. */
export function parseInput<S extends z.ZodType>(schema: S, raw: unknown): z.output<S> {
  const result = schema.safeParse(raw);
  if (!result.success) throw new ValidationFailure(fieldErrors(result.error));
  return result.data;
}

/**
 * Run a server action body and convert failures into a safe ActionResult.
 * Next.js redirect()/notFound() signals are re-thrown so they still work.
 */
export async function runAction<T>(fn: () => Promise<T>, message?: string): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data, message };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ValidationFailure) {
      return { ok: false, error: "Please correct the highlighted fields.", code: "invalid_input", fieldErrors: error.errors };
    }
    const result = actionError(error);
    if (result.code === "internal_error") logger.error("server action failed", { error });
    return result;
  }
}
