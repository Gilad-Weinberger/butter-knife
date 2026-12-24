import { IMAGE_MAX_BYTES } from "@/shared/contracts/feedback";

/** The browser can't open the file as a picture (HEIC in most browsers, or not a picture at all). */
export class UnreadableImageError extends Error {}

const MAX_SIDE = 1920;

/**
 * Redraws a picture smaller before it is uploaded. Drawing also turns it the right way up and
 * leaves out everything hidden in the file, such as where a photo was taken.
 */
export async function shrinkImage(file: Blob): Promise<Blob> {
  const source = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new UnreadableImageError();
  });
  try {
    // A second, smaller try covers pictures that hardly compress.
    for (const side of [MAX_SIDE, 1280]) {
      const out = await draw(source, side);
      if (out.size <= IMAGE_MAX_BYTES) return out;
    }
  } finally {
    source.close();
  }
  throw new UnreadableImageError();
}

async function draw(source: ImageBitmap, side: number): Promise<Blob> {
  const scale = Math.min(1, side / Math.max(source.width, source.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const g = canvas.getContext("2d");
  if (!g) throw new UnreadableImageError();
  g.imageSmoothingQuality = "high";
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  const webp = await toBlob(canvas, "image/webp");
  // Browsers that can't write WebP answer with a PNG, which is far bigger: use JPEG, on white.
  if (webp?.type === "image/webp") return webp;
  g.globalCompositeOperation = "destination-over";
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  const jpeg = await toBlob(canvas, "image/jpeg");
  if (!jpeg) throw new UnreadableImageError();
  return jpeg;
}

const toBlob = (canvas: HTMLCanvasElement, type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
