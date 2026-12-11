import { afterEach, describe, expect, it, vi } from "vitest";
import {
  encodeScreenshot,
  fitImage,
  IMAGE_SIDE,
  MAX_THUMB_BYTES,
  THUMB_SIDE,
} from "./images";

describe("screenshot sizes", () => {
  it("scales the longer side down and keeps the shape", () => {
    expect(fitImage(3840, 2160, IMAGE_SIDE)).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(fitImage(1080, 2400, IMAGE_SIDE)).toEqual({
      width: 864,
      height: 1920,
    });
    expect(fitImage(2560, 1440, THUMB_SIDE)).toEqual({
      width: 640,
      height: 360,
    });
  });

  it("never enlarges a small picture", () => {
    expect(fitImage(800, 600, IMAGE_SIDE)).toEqual({ width: 800, height: 600 });
    expect(fitImage(0, 0, THUMB_SIDE)).toEqual({ width: 1, height: 1 });
  });
});

type CanvasEncode = {
  width: number;
  height: number;
  smoothing: ImageSmoothingQuality;
  quality: number;
};

function webp(bytes: number) {
  return new Blob([new Uint8Array(bytes)], { type: "image/webp" });
}

function mockCanvas(
  width: number,
  height: number,
  encode: (call: CanvasEncode) => Blob | null,
) {
  const bitmap = { width, height, close: vi.fn() };
  const attempts = vi.fn(encode);
  const drawImage = vi.fn();
  vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
  vi.stubGlobal("document", {
    createElement: () => {
      const context = {
        imageSmoothingQuality: "low" as ImageSmoothingQuality,
        drawImage,
      };
      return {
        width: 0,
        height: 0,
        getContext: () => context,
        toBlob(done: BlobCallback, _type: string, quality: number) {
          done(
            attempts({
              width: this.width,
              height: this.height,
              smoothing: context.imageSmoothingQuality,
              quality,
            }),
          );
        },
      };
    },
  });
  return { attempts, drawImage, bitmap };
}

describe("screenshot encoding", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the first 640 px candidate within the original budget, including an exact match", async () => {
    const full = webp(100_000);
    const baseline = webp(MAX_THUMB_BYTES);
    const oversized = webp(MAX_THUMB_BYTES + 1);
    const candidate = webp(baseline.size);
    const { attempts, drawImage, bitmap } = mockCanvas(
      3840,
      2160,
      ({ width, quality, smoothing }) => {
        if (width === 1920) return full;
        if (smoothing === "low") return quality === 0.9 ? oversized : baseline;
        return quality > 0.74 ? oversized : candidate;
      },
    );

    const result = await encodeScreenshot(new Blob());
    expect(result.full).toBe(full);
    expect(result.thumb).toBe(candidate);
    expect(result.thumb.size).toBeLessThanOrEqual(MAX_THUMB_BYTES);
    expect([result.width, result.height]).toEqual([1920, 1080]);
    const candidates = attempts.mock.calls
      .map(([call]) => call)
      .filter((call) => call.smoothing === "high");
    expect(candidates.map((call) => call.quality)).toEqual([
      0.9, 0.88, 0.86, 0.84, 0.82, 0.8, 0.78, 0.76, 0.74,
    ]);
    expect(drawImage.mock.calls).toEqual([
      [bitmap, 0, 0, 1920, 1080],
      [bitmap, 0, 0, 480, 270],
      [bitmap, 0, 0, 640, 360],
    ]);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });

  it("preserves the native size of a portrait between 480 and 640 px", async () => {
    const baseline = webp(200);
    const candidate = webp(190);
    const { attempts } = mockCanvas(233, 491, ({ smoothing }) =>
      smoothing === "high" ? candidate : baseline,
    );
    const result = await encodeScreenshot(new Blob());
    expect(result.thumb).toBe(candidate);
    expect(attempts).toHaveBeenCalledTimes(3);
    expect(attempts).toHaveBeenLastCalledWith({
      width: 233,
      height: 491,
      quality: 0.9,
      smoothing: "high",
    });
  });

  it.each([320, 480])(
    "reuses the baseline for a %i px picture",
    async (width) => {
      const baseline = webp(80);
      const { attempts } = mockCanvas(width, 200, () => baseline);
      expect((await encodeScreenshot(new Blob())).thumb).toBe(baseline);
      expect(attempts).toHaveBeenCalledTimes(2);
      expect(attempts).toHaveBeenLastCalledWith({
        width,
        height: 200,
        quality: 0.9,
        smoothing: "low",
      });
    },
  );

  it.each([true, false])(
    "tries the high-quality 480 px fallback once (fits budget: %s)",
    async (fits) => {
      const baseline = webp(250);
      const oversized = webp(251);
      const smaller = fits ? webp(245) : oversized;
      const { attempts } = mockCanvas(1000, 600, ({ width, smoothing }) => {
        if (smoothing === "low") return baseline;
        return width === 480 ? smaller : oversized;
      });
      const { thumb } = await encodeScreenshot(new Blob());
      expect(thumb).toBe(fits ? smaller : baseline);
      expect(thumb.size).toBeLessThanOrEqual(baseline.size);
      expect(attempts).toHaveBeenCalledTimes(12);
      expect(attempts).toHaveBeenLastCalledWith({
        width: 480,
        height: 288,
        quality: 0.9,
        smoothing: "high",
      });
    },
  );

  it("keeps the baseline when the optional WebP encode fails", async () => {
    const baseline = webp(300);
    const { bitmap } = mockCanvas(1280, 960, ({ smoothing }) =>
      smoothing === "high" ? null : baseline,
    );
    expect((await encodeScreenshot(new Blob())).thumb).toBe(baseline);
    expect(bitmap.close).toHaveBeenCalledOnce();
  });
});
