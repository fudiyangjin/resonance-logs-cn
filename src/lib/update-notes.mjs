// @ts-check
import { marked } from "marked";

// Only use the built-in lexer. Remote notes never become HTML or active URLs.
/** @param {import("marked").Token} input @returns {string} */
function plainText(input) {
  const token = /** @type {import("marked").MarkedToken} */ (input);
  switch (token.type) {
    case "html":
    case "image":
      return "";
    case "br":
    case "space":
      return " ";
    case "list":
      return token.items.map(plainText).join("\n");
    case "table":
      return [token.header, ...token.rows]
        .map((row) =>
          row.map((cell) => cell.tokens.map(plainText).join("")).join(" | "),
        )
        .join("\n");
  }
  if ("tokens" in token && token.tokens) {
    const separator =
      token.type === "list_item" || token.type === "blockquote" ? "\n" : "";
    return token.tokens.map(plainText).join(separator);
  }
  return "text" in token ? token.text : "";
}

/**
 * Release builds and clients reading older manifests use the same convention.
 * Only the first H2 section contains changes, even when grouped under H3s.
 * @param {string | null | undefined} source
 * @returns {import("./update-notes.mjs").UpdateNotes}
 */
export function parseUpdateNotes(source) {
  /** @type {import("./update-notes.mjs").UpdateNotes} */
  const { preview, blocks } = { preview: [], blocks: [] };
  if (typeof source !== "string" || !source.trim()) return { preview, blocks };

  try {
    let section = "intro";
    for (const token of marked.lexer(source)) {
      if (token.type === "list") {
        for (const item of token.items) {
          const text = plainText(item).trim();
          if (!text) continue;
          blocks.push({ kind: "item", text });
          if (section === "changes" && preview.length < 3) {
            // Keep nested lists and follow-up paragraphs for the expanded view.
            const [firstLine = ""] = text.split("\n", 1);
            preview.push(firstLine.trim());
          }
        }
        continue;
      }

      const text = plainText(token).trim();
      if (token.type === "heading") {
        if (token.depth <= 2) {
          if (section !== "intro") section = "rest";
          else if (token.depth === 2) section = "changes";
          else if (/\bv?\d+\.\d+\.\d+\b/.test(text)) continue;
        }
        if (text) blocks.push({ kind: "heading", text });
      } else if (text) {
        blocks.push({ kind: "paragraph", text });
      }
    }
    return { preview, blocks };
  } catch {
    // A malformed manifest must not prevent the user from updating.
    return { preview: [], blocks: [] };
  }
}
