import { revalidatePath } from "next/cache";
import { actionOrg } from "@/lib/auth/guards";
import { MAX_IMAGE_BYTES } from "@/lib/domain/images";
import { toDomainError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { rejectOversizedUpload } from "@/lib/upload-limit";
import { uuid } from "@/lib/validation";
import { uploadListingImage } from "@/services/listings";

/** Upload one listing photo (multipart form field "file"). */
export async function POST(request: Request, ctx: RouteContext<"/api/listings/[id]/images">) {
  try {
    const { id } = await ctx.params;
    const listingId = uuid.parse(id);
    const org = await actionOrg("business");
    await enforceRateLimit("upload", org.user.id);
    const rejected = rejectOversizedUpload(request, MAX_IMAGE_BYTES, "Images must be 5 MB or smaller.");
    if (rejected) return rejected;
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return Response.json({ ok: false, error: "No file was uploaded." }, { status: 400 });
    const image = await uploadListingImage(org, listingId, file);
    revalidatePath(`/app/business/surplus/${listingId}`);
    return Response.json({ ok: true, image: { id: image.id, url: image.url } });
  } catch (error) {
    const d = toDomainError(error);
    return Response.json({ ok: false, error: d.message, code: d.code }, { status: d.status });
  }
}
