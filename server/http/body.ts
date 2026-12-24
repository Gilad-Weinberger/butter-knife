import "server-only";
import { AppError } from "./errors";

/** Reads a body and stops as soon as it passes the limit, whatever size the caller declared. */
export async function readBytesCapped(request: Request, maxBytes: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  try {
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new AppError("payload_too_large");
      }
      chunks.push(value);
    }
  } catch (e) {
    if (e instanceof AppError) throw e;
    // The page closed while sending: an incomplete request, not a fault of ours.
    throw new AppError("invalid_request", "Body could not be read");
  }
  return Buffer.concat(chunks);
}

export async function readJsonCapped(request: Request, maxBytes: number): Promise<unknown> {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) throw new AppError("unsupported_media_type");
  const bytes = await readBytesCapped(request, maxBytes);
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new AppError("invalid_request", "Body is not valid JSON");
  }
}
