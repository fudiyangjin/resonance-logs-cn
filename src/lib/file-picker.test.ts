import { beforeEach, expect, it, vi } from "vitest";
import { open } from "@tauri-apps/plugin-dialog";
import { readFile } from "@tauri-apps/plugin-fs";
import { pickFiles } from "./file-picker";

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
vi.mock("@tauri-apps/plugin-fs", () => ({ readFile: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(readFile).mockResolvedValue(new TextEncoder().encode("{}"));
});

it("does not read anything on cancel", async () => {
  vi.mocked(open).mockResolvedValue(null);
  expect(await pickFiles("font")).toEqual([]);
  expect(readFile).not.toHaveBeenCalled();
});

it.each([
  ["font", "自定义.WOFF2", "font/woff2"],
  ["background", "背景.JPG", "image/jpeg"],
  ["json", "方案.json", "application/json"],
] as const)(
  "preserves name, MIME type and bytes for %s",
  async (kind, name, type) => {
    const path = "C:\\test folder\\" + name;
    vi.mocked(open).mockResolvedValue(path);
    const [file] = await pickFiles(kind);
    if (!file) throw new Error("Expected one selected file");
    expect(readFile).toHaveBeenCalledWith(path);
    expect(file.name).toBe(name);
    expect(file.type).toBe(type);
    expect(await file.text()).toBe("{}");
  },
);

it("only reads screenshots that fit, in selection order", async () => {
  vi.mocked(open).mockResolvedValue(["a.webp", "b.png", "c.jpg"]);
  const overflow = vi.fn();
  const files = await pickFiles("screenshot", 2, overflow);
  expect(open).toHaveBeenCalledWith(
    expect.objectContaining({ multiple: true }),
  );
  expect(files.map((file) => file.name)).toEqual(["a.webp", "b.png"]);
  expect(overflow).toHaveBeenCalledOnce();
  expect(readFile).toHaveBeenCalledTimes(2);
});

it("rejects unexpected extensions before reading", async () => {
  vi.mocked(open).mockResolvedValue("other.txt");
  await expect(pickFiles("font")).rejects.toThrow();
  expect(readFile).not.toHaveBeenCalled();
});
