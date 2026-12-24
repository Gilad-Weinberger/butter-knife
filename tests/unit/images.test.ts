import { describe, expect, it, vi } from "vitest";
import { readBytesCapped } from "@/server/http/body";
import { imageInfo } from "@/server/http/image-type";
import { cleanPath } from "@/lib/last-page";

vi.mock("@/server/db/admin", () => ({ adminDb: () => ({}) }));
const { maySeeImage } = await import("@/server/services/admin-images.service");

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const webpLossy = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");
const webpLossless = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");
const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x20, 0x00, 0x40, 0x01, 0x01, 0x11, 0x00, 0xff, 0xda, 0x00, 0x02, 0x00]),
  Buffer.from([0xff, 0xd9]),
]);

describe("imageInfo", () => {
  it("reads the type and size from the bytes", () => {
    expect(imageInfo(png)).toEqual({ mime: "image/png", width: 1, height: 1 });
    expect(imageInfo(jpeg)).toEqual({ mime: "image/jpeg", width: 64, height: 32 });
    expect(imageInfo(webpLossy)).toEqual({ mime: "image/webp", width: 1, height: 1 });
    expect(imageInfo(webpLossless)).toEqual({ mime: "image/webp", width: 1, height: 1 });
  });
  it("refuses cut files and everything that isn't one of the three", () => {
    for (const b of [png, jpeg, webpLossy]) expect(imageInfo(b.subarray(0, b.length - 4))).toBeNull();
    const others = ['<svg xmlns="http://www.w3.org/2000/svg" onload="x()"/>'.padEnd(80), "<!doctype html><script>x()</script>".padEnd(80), "GIF89a".padEnd(80), "%PDF-1.7".padEnd(80), ""];
    for (const o of others) expect(imageInfo(Buffer.from(o))).toBeNull();
  });
  it("never reads past the end", () => {
    for (let n = 0; n < png.length; n++) imageInfo(png.subarray(0, n));
    for (let n = 0; n < jpeg.length; n++) imageInfo(jpeg.subarray(0, n));
    for (let n = 0; n < webpLossless.length; n++) imageInfo(webpLossless.subarray(0, n));
  });
});

describe("maySeeImage", () => {
  const me = { userId: "me", admin: false };
  it("shows it to its owner and to admins", () => {
    expect(maySeeImage({ ownerId: "me", requestStatus: null }, me)).toBe(true);
    expect(maySeeImage({ ownerId: "other", requestStatus: "pending" }, { userId: "me", admin: true })).toBe(true);
  });
  it("shows it to everyone only on a published request", () => {
    for (const s of ["open", "planned", "in_progress", "done", "declined"]) expect(maySeeImage({ ownerId: "other", requestStatus: s }, me)).toBe(true);
    for (const s of [null, "pending", "hidden"]) expect(maySeeImage({ ownerId: "other", requestStatus: s }, me)).toBe(false);
    expect(maySeeImage({ ownerId: null, requestStatus: null }, me)).toBe(false);
  });
});

describe("readBytesCapped", () => {
  const send = (parts: number[]) =>
    new Request("http://x", {
      method: "POST",
      // @ts-expect-error -- needed by Node for a streamed body
      duplex: "half",
      body: new ReadableStream({
        start(c) {
          for (const n of parts) c.enqueue(new Uint8Array(n));
          c.close();
        },
      }),
    });
  it("counts what arrives, not what was declared", async () => {
    expect((await readBytesCapped(send([4, 6]), 10)).length).toBe(10);
    await expect(readBytesCapped(send([4, 7]), 10)).rejects.toMatchObject({ code: "payload_too_large" });
  });
});

describe("cleanPath", () => {
  it("drops the language and the ids", () => {
    expect(cleanPath("/en/app/a/79de98d7-70f1-4df0-8937-c4ec5b97d645")).toBe("/app/a/:id");
    expect(cleanPath("/he")).toBe("/");
    expect(cleanPath("/app/settings")).toBe("/app/settings");
    expect(cleanPath("/app/<script>")).toBe("/");
  });
});
