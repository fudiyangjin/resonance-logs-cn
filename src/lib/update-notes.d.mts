export type UpdateNotes = {
  preview: string[];
  blocks: { kind: "heading" | "paragraph" | "item"; text: string }[];
};

export function parseUpdateNotes(
  source: string | null | undefined,
): UpdateNotes;
