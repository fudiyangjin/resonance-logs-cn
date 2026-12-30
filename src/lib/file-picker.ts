import { open } from "@tauri-apps/plugin-dialog";
import { readFile } from "@tauri-apps/plugin-fs";

const screenshots = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};
const formats = {
  screenshot: screenshots,
  background: {
    ...screenshots,
    gif: "image/gif",
    bmp: "image/bmp",
    avif: "image/avif",
    svg: "image/svg+xml",
    ico: "image/x-icon",
    apng: "image/apng",
  },
  font: {
    woff2: "font/woff2",
    woff: "font/woff",
    ttf: "font/ttf",
    otf: "font/otf",
  },
  json: { json: "application/json" },
};

// The dialog grants the fs plugin access to the selected paths.
export async function pickFiles(
  kind: keyof typeof formats,
  limit = 1,
  onOverflow?: () => void,
): Promise<File[]> {
  const types: Record<string, string> = formats[kind];
  const extensions = Object.keys(types);
  const selected = await open({
    multiple: kind === "screenshot",
    filters: [{ name: extensions.join(", ").toUpperCase(), extensions }],
  });
  if (!selected) return [];
  const paths = Array.isArray(selected) ? selected : [selected];
  if (paths.length > limit) onOverflow?.();
  const files: File[] = [];
  for (const path of paths.slice(0, limit)) {
    const name = path.split(/[\\/]/).pop()!;
    const ext = name.split(".").pop()!.toLowerCase();
    const type = types[ext];
    if (typeof type !== "string") throw new Error("Unsupported file format");
    files.push(new File([await readFile(path)], name, { type }));
  }
  return files;
}
