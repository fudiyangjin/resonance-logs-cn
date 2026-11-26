import { describe, expect, it } from "vitest";
import { buildLoadoutPresets } from "$lib/config/loadout-presets";
import { bundleText, readBundleText, ShareTooLargeError } from "./bundle";
import { profileSetFromLegacy } from "./profile-set";
import { comparable, richProfileSet, wholeBundle } from "./test-fixtures";
import { MAX_SHARE_BUNDLE_CHARS } from "./types";
import { unpackBundle } from "./unpack";

describe("reading bundles", () => {
  it("rejects oversized, non-JSON and unknown input", () => {
    expect(
      readBundleText("x".repeat(MAX_SHARE_BUNDLE_CHARS + 1)),
    ).toMatchObject({
      success: false,
      error: "tooLarge",
    });
    expect(readBundleText("{not json")).toMatchObject({
      success: false,
      error: "notJson",
    });
    expect(readBundleText(JSON.stringify({ kind: "other" }))).toMatchObject({
      success: false,
      error: "unknownFormat",
    });
    expect(
      readBundleText(
        JSON.stringify({ kind: "resonance-logs-share", format: 99, items: [] }),
      ),
    ).toMatchObject({ success: false, error: "unknownFormat" });
  });

  it("rejects duplicate items", () => {
    const bundle = wholeBundle(richProfileSet());
    bundle.items.push(bundle.items[0]!);
    expect(readBundleText(JSON.stringify(bundle))).toMatchObject({
      success: false,
      error: "invalid",
    });
  });

  it("reads its own output", () => {
    const set = richProfileSet();
    const read = readBundleText(JSON.stringify(wholeBundle(set)));
    expect(read.success).toBe(true);
    if (!read.success) return;
    expect(read.legacy).toBe(false);
    expect(comparable(unpackBundle(read.bundle).source)).toEqual(
      comparable(set),
    );
  });

  it("reads a v2 loadout file as a whole bundle", () => {
    const preset = buildLoadoutPresets("zh-CN")[0]!;
    const read = readBundleText(JSON.stringify(preset.data));
    expect(read.success).toBe(true);
    if (!read.success) return;
    expect(read.legacy).toBe(true);
    expect(read.bundle.meta.whole).toBe(true);
    expect(read.bundle.meta.loadoutName).toBe(preset.data.name);
    // A file without a damage profile gets the default one, whose group id
    // is random per read.
    const withoutGroupIds = (value: unknown) =>
      JSON.parse(
        JSON.stringify(value).replace(/"group_[0-9a-f-]+"/g, '"group"'),
      );
    expect(
      withoutGroupIds(comparable(unpackBundle(read.bundle).source)),
    ).toEqual(
      withoutGroupIds(comparable(profileSetFromLegacy(preset.data).set)),
    );
  });

  it("keeps references to composites the install has in a v2 file", () => {
    const preset = buildLoadoutPresets("zh-CN")[0]!;
    const data = structuredClone(preset.data);
    data.skillProfile.monitoredBuffIds = [
      ...data.skillProfile.monitoredBuffIds,
      -7,
    ];
    const local = [{ id: -7, name: "本机", memberIds: [1, 2] }];
    const kept = profileSetFromLegacy(data, local).set;
    expect(kept.skill.monitoredBuffIds).toContain(-7);
    expect(kept.globals.composites).toEqual(local);
    const dropped = profileSetFromLegacy(data).set;
    expect(dropped.skill.monitoredBuffIds).not.toContain(-7);
  });
});

describe("writing bundles", () => {
  it("refuses a file it could not read back", () => {
    const bundle = wholeBundle(richProfileSet());
    expect(readBundleText(bundleText(bundle)).success).toBe(true);
    // Fonts and custom audio together can pass the limit.
    bundle.fonts = [
      {
        id: "big",
        name: "大字体",
        dataUrl: `data:font/ttf;base64,${"A".repeat(MAX_SHARE_BUNDLE_CHARS)}`,
      },
    ];
    expect(() => bundleText(bundle)).toThrow(ShareTooLargeError);
  });
});
