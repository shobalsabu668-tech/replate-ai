import { actionOrg } from "@/lib/auth/guards";
import { MAX_IMAGE_BYTES } from "@/lib/domain/images";
import { toDomainError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { rejectOversizedUpload } from "@/lib/upload-limit";
import { suggestFromImage, visionAvailable } from "@/services/classify";

const TOO_LARGE = "Images must be 5 MB or smaller.";

/** GET: is image classification configured?  POST: suggest category/description from a photo. */
export async function GET() {
  try {
    await actionOrg("business");
    return Response.json({ available: visionAvailable() });
  } catch (error) {
    const d = toDomainError(error);
    return Response.json({ available: false, error: d.message }, { status: d.status });
  }
}

export async function POST(request: Request) {
  try {
    const org = await actionOrg("business");
    await enforceRateLimit("classify", org.user.id);
    const rejected = rejectOversizedUpload(request, MAX_IMAGE_BYTES, TOO_LARGE);
    if (rejected) return rejected;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ ok: false, error: "No image was provided." }, { status: 400 });
    if (file.size > MAX_IMAGE_BYTES) return Response.json({ ok: false, error: TOO_LARGE }, { status: 413 });
    const suggestion = await suggestFromImage(new Uint8Array(await file.arrayBuffer()));
    return Response.json({ ok: true, suggestion });
  } catch (error) {
    const d = toDomainError(error);
    return Response.json({ ok: false, error: d.message, code: d.code }, { status: d.status });
  }
}
