/** Multipart overhead allowed on top of the file itself (boundaries, other fields). */
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

/**
 * Reject an upload before its body is read when the declared size is missing
 * or too large. `request.formData()` buffers the whole body, so a chunked
 * request without Content-Length would otherwise bypass the size limit.
 * Returns an error response, or null when the upload may proceed.
 */
export function rejectOversizedUpload(request: Request, maxFileBytes: number, tooLargeMessage: string): Response | null {
  const raw = request.headers.get("content-length");
  if (raw === null || raw.trim() === "") {
    return Response.json({ ok: false, error: "The upload size is unknown. Please try again." }, { status: 411 });
  }
  const length = Number(raw);
  if (!Number.isFinite(length) || length < 0) {
    return Response.json({ ok: false, error: "Invalid upload." }, { status: 400 });
  }
  if (length > maxFileBytes + MULTIPART_OVERHEAD_BYTES) {
    return Response.json({ ok: false, error: tooLargeMessage }, { status: 413 });
  }
  return null;
}
