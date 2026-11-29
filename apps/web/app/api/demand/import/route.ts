import { revalidatePath } from "next/cache";
import { actionOrg } from "@/lib/auth/guards";
import { MAX_CSV_BYTES } from "@/lib/domain/forecast/csv";
import { toDomainError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { rejectOversizedUpload } from "@/lib/upload-limit";
import { importDemandCsv } from "@/services/demand";

const TOO_LARGE = "CSV files must be 2 MB or smaller.";

/** Import historical demand from a CSV file (multipart form field "file"). */
export async function POST(request: Request) {
  try {
    const org = await actionOrg("business");
    await enforceRateLimit("upload", org.user.id);
    const rejected = rejectOversizedUpload(request, MAX_CSV_BYTES, TOO_LARGE);
    if (rejected) return rejected;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ ok: false, error: "No file was uploaded." }, { status: 400 });
    if (file.size > MAX_CSV_BYTES) return Response.json({ ok: false, error: TOO_LARGE }, { status: 413 });
    const name = file.name || "upload.csv";
    if (!/\.csv$/i.test(name) || !["text/csv", "application/vnd.ms-excel", "text/plain", ""].includes(file.type)) {
      return Response.json({ ok: false, error: "Upload a .csv file. Excel workbooks are not supported — export as CSV first." }, { status: 415 });
    }
    const text = await file.text();
    if (text.includes("\u0000")) return Response.json({ ok: false, error: "This does not look like a text CSV file." }, { status: 415 });
    const summary = await importDemandCsv(org, text, name);
    revalidatePath("/app/business/forecasts");
    return Response.json({ ok: true, summary });
  } catch (error) {
    const d = toDomainError(error);
    return Response.json({ ok: false, error: d.message, code: d.code }, { status: d.status });
  }
}
