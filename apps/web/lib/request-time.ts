import "server-only";
import { cache } from "react";

/**
 * One timestamp per server request, so every time-dependent value rendered in
 * a request (overdue flags, relative times, default pickup times) is computed
 * against the same instant.
 */
export const requestNow = cache((): Date => new Date());
