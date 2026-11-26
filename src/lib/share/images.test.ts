import { describe, expect, it } from "vitest";
import { fitImage, IMAGE_SIDE, THUMB_SIDE } from "./images";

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
      width: 480,
      height: 270,
    });
  });

  it("never enlarges a small picture", () => {
    expect(fitImage(800, 600, IMAGE_SIDE)).toEqual({ width: 800, height: 600 });
    expect(fitImage(0, 0, THUMB_SIDE)).toEqual({ width: 1, height: 1 });
  });
});
