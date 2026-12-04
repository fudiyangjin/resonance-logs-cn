import { describe, expect, it } from "vitest";
import type { VoiceBindingView } from "$lib/voice/subject-types";
import { emptyProfileSet } from "./profile-set";
import { richProfileSet } from "./test-fixtures";
import { shareVoiceLines, voiceViewOfSet } from "./voice-lines";

const base: VoiceBindingView = {
  skillProfile: null,
  monster: emptyProfileSet().monster,
  mechanicVoiceConfigs: {
    "some:cue": { enabled: true, phrase: { source: "auto" } },
  },
  alertConfigs: {},
  minimapCues: [],
  buffAliases: { "55": "破甲" },
  buffComposites: [],
  locale: "zh-CN",
  t: (key) => key,
};

describe("a share's voice lines", () => {
  it("reads the share's monitoring, not the current loadout's globals", () => {
    const view = voiceViewOfSet(richProfileSet(), base);
    expect(view.mechanicVoiceConfigs).toEqual({});
    expect(view.buffAliases).toEqual({
      "55": "破甲",
      "500": "怪",
      "2110054": "别名",
    });
  });

  it("lists each enabled binding with what it says", () => {
    const lines = shareVoiceLines(richProfileSet(), base);
    const texts = lines.map((line) => line.text);
    expect(texts).toContain("放了");
    expect(texts).toContain("撞球");
    expect(texts).toContain("躲");
    expect(new Set(lines.map((line) => line.id)).size).toBe(lines.length);
    for (const line of lines) {
      expect(line.eventLabelKey.startsWith("voice.binding.event.")).toBe(true);
      expect(line.input.ruleKey).toBe(line.id);
    }
    const custom = lines.find((line) => line.text === "放了");
    expect(custom?.input.phrase).toEqual({ source: "custom", text: "放了" });
  });

  it("is empty for a share without voice", () => {
    expect(shareVoiceLines(emptyProfileSet(), base)).toEqual([]);
  });
});
