import { actionOrg } from "@/lib/auth/guards";
import { MAX_IMAGE_BYTES } from "@/lib/domain/images";
import { toDomainError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { suggestFromImage, visionAvailable } from "@/services/classify";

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
    if (Number(request.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES + 64 * 1024) {
      return Response.json({ ok: false, error: "Images must be 5 MB or smaller." }, { status: 413 });
    }
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ ok: false, error: "No image was provided." }, { status: 400 });
    const suggestion = await suggestFromImage(new Uint8Array(await file.arrayBuffer()));
    return Response.json({ ok: true, suggestion });
  } catch (error) {
    const d = toDomainError(error);
    return Response.json({ ok: false, error: d.message, code: d.code }, { status: d.status });
  }
}
