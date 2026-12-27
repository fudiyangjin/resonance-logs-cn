import { marked } from "marked";
import { describe, expect, it, vi } from "vitest";
import { parseUpdateNotes } from "./update-notes.mjs";

describe("parseUpdateNotes", () => {
  it.each([
    ["更新内容", "注意事项", "新功能"],
    ["Changes", "Notes", "New feature"],
    ["更新内容", "注意事項", "新機能"],
    ["変更ログ", "注意事項", "新機能"],
    ["What's New", "Notes", "New feature"],
    ["Nouveautés", "Remarques", "Nouvelle fonctionnalité"],
  ])(
    "previews only updates under %s, excluding %s",
    (title, notes, feature) => {
      const result = parseUpdateNotes(
        `# Changelog v1.2.3\n\n## ${title}\n\n- **${feature}**\n\n## ${notes}\n\n- Important`,
      );
      expect(result.preview).toEqual([feature]);
      expect(result.blocks).toEqual([
        { kind: "heading", text: title },
        { kind: "item", text: feature },
        { kind: "heading", text: notes },
        { kind: "item", text: "Important" },
      ]);
    },
  );

  it("takes three top-level items across groups and preserves the full text", () => {
    const result = parseUpdateNotes(`## Changes

### Live

- First
  - Extra detail
- Second

### HUD

1. Third
2. Fourth

More information in the [guide](https://example.com/).

## Docs

- New guide`);
    expect(result.preview).toEqual(["First", "Second", "Third"]);
    expect(result.blocks.map((block) => block.text)).toEqual([
      "Changes",
      "Live",
      "First\nExtra detail",
      "Second",
      "HUD",
      "Third",
      "Fourth",
      "More information in the guide.",
      "Docs",
      "New guide",
    ]);
  });

  it("drops embedded HTML and images and keeps only the link label", () => {
    const result = parseUpdateNotes(`## Changes

<script>ignored()</script>

- ![pixel](https://example.com/track)
- <img src=x onerror=ignored()>Read [this](javascript:ignored()).
- **Fix** for <em>fonts</em>.`);
    expect(result.preview).toEqual(["Read this.", "Fix for fonts."]);
    expect(result.blocks.map((block) => block.text)).toEqual([
      "Changes",
      "Read this.",
      "Fix for fonts.",
    ]);
  });

  it("never fills the preview with items from later sections", () => {
    expect(
      parseUpdateNotes("## Release\n\nDescription\n\n## Notes\n\n- Details"),
    ).toEqual({
      preview: [],
      blocks: [
        { kind: "heading", text: "Release" },
        { kind: "paragraph", text: "Description" },
        { kind: "heading", text: "Notes" },
        { kind: "item", text: "Details" },
      ],
    });
  });

  it.each([undefined, null, "", "  \n"])(
    "accepts missing notes (%s)",
    (source) => {
      expect(parseUpdateNotes(source)).toEqual({ preview: [], blocks: [] });
    },
  );

  it("falls back to an empty result when lexing fails", () => {
    const lexer = vi.spyOn(marked, "lexer").mockImplementationOnce(() => {
      throw new Error("Malformed Markdown");
    });
    try {
      expect(parseUpdateNotes("broken")).toEqual({ preview: [], blocks: [] });
    } finally {
      lexer.mockRestore();
    }
  });
});
