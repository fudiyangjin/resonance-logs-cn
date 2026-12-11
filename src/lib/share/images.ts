/**
 * @file Screenshots of a public share (`docs/MARKET_PROTOCOL.md`,
 * "Screenshots"). The window re-encodes every picture as a still WebP in a
 * canvas, which also drops any metadata a file carried (where and when it was
 * taken); the server only checks the header. Nothing is written to disk.
 */

export const MAX_IMAGES = 4;
/** Longer side of the uploaded picture. */
export const IMAGE_SIDE = 1920;
/** The original thumbnail sets the per-picture byte budget for its replacement. */
const BASELINE_THUMB_SIDE = 480;
export const THUMB_SIDE = 640;
export const MAX_IMAGE_BYTES = 1024 * 1024;
export const MAX_THUMB_BYTES = 64 * 1024;
const QUALITIES = [0.9, 0.82, 0.74, 0.66, 0.58, 0.5] as const;

/** `width × height` scaled to fit `maxSide` on its longer side, never enlarged. */
export function fitImage(
  width: number,
  height: number,
  maxSide: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function toWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob && blob.type === "image/webp"
          ? resolve(blob)
          : reject(new Error("WebP encoding is not available")),
      "image/webp",
      quality,
    ),
  );
}

function drawScreenshot(
  image: ImageBitmap,
  maxSide: number,
  smoothing?: ImageSmoothingQuality,
): HTMLCanvasElement {
  const { width, height } = fitImage(image.width, image.height, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas is not available");
  if (smoothing) context.imageSmoothingQuality = smoothing;
  context.drawImage(image, 0, 0, width, height);
  return canvas;
}

/** `image` drawn at `maxSide`, as the best WebP within `maxBytes`. */
async function encode(
  image: ImageBitmap,
  maxSide: number,
  maxBytes: number,
): Promise<{ blob: Blob; width: number; height: number }> {
  let side = maxSide;
  for (;;) {
    const canvas = drawScreenshot(image, side);
    for (const quality of QUALITIES) {
      const blob = await toWebp(canvas, quality);
      if (blob.size <= maxBytes)
        return { blob, width: canvas.width, height: canvas.height };
    }
    if (side <= 240) throw new Error("the picture does not compress enough");
    side = Math.round(side * 0.8);
  }
}

async function encodeThumbnail(image: ImageBitmap): Promise<Blob> {
  const { blob: baseline } = await encode(
    image,
    BASELINE_THUMB_SIDE,
    MAX_THUMB_BYTES,
  );
  if (Math.max(image.width, image.height) <= BASELINE_THUMB_SIDE)
    return baseline;

  try {
    const canvas = drawScreenshot(image, THUMB_SIDE, "high");
    for (let percent = 90; percent >= 74; percent -= 2) {
      const candidate = await toWebp(canvas, percent / 100);
      if (candidate.size <= baseline.size) return candidate;
    }
    const smaller = await toWebp(
      drawScreenshot(image, BASELINE_THUMB_SIDE, "high"),
      0.9,
    );
    if (smaller.size <= baseline.size) return smaller;
  } catch {
    // A failed optional encode can still use the already validated thumbnail.
  }
  return baseline;
}

export type EncodedScreenshot = {
  full: Blob;
  thumb: Blob;
  width: number;
  height: number;
};

/** A picked or pasted picture, as a screenshot and its thumbnail. */
export async function encodeScreenshot(file: Blob): Promise<EncodedScreenshot> {
  const image = await createImageBitmap(file);
  try {
    const full = await encode(image, IMAGE_SIDE, MAX_IMAGE_BYTES);
    const thumb = await encodeThumbnail(image);
    return {
      full: full.blob,
      thumb,
      width: full.width,
      height: full.height,
    };
  } finally {
    image.close();
  }
}

/** Base64 of a blob's bytes, for the upload command. */
export async function blobBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
