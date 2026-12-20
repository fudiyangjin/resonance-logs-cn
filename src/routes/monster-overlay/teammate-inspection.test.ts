import { afterEach, expect, it, vi } from "vitest";
import type { TeammateDetail, Result } from "$lib/bindings";
import { HUD_INSPECT_TEAMMATE_EVENT } from "$lib/hud-overlay";
import { readTeammateDetail, watchTeammateCursor } from "./teammate-inspection";

const api = vi.hoisted(() => ({
  listen: vi.fn(),
  isGameAltHeld: vi.fn(),
  cursorPosition: vi.fn(),
  getTeammateDetail: vi.fn(),
}));
vi.mock("@tauri-apps/api/event", () => api);
vi.mock("@tauri-apps/api/window", () => api);
vi.mock("$lib/bindings", () => ({ commands: api }));

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("samples the cursor only for foreground Alt, then clears on release or focus loss", async () => {
  vi.useFakeTimers();
  const move = vi.fn();
  api.isGameAltHeld
    .mockResolvedValue(false)
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  api.cursorPosition.mockResolvedValue({ x: 5, y: 7 });
  const stop = watchTeammateCursor("alt", move);
  await vi.advanceTimersByTimeAsync(1);
  expect(api.listen).not.toHaveBeenCalled();
  expect(api.cursorPosition).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(80);
  expect(move).toHaveBeenLastCalledWith({ x: 5, y: 7 });
  await vi.advanceTimersByTimeAsync(33);
  expect(move).toHaveBeenLastCalledWith(null);
  expect(api.cursorPosition).toHaveBeenCalledOnce();
  stop();
  await vi.advanceTimersByTimeAsync(200);
  expect(api.isGameAltHeld).toHaveBeenCalledTimes(3);
});

it("ignores an outstanding Alt check after leaving the team panel", async () => {
  vi.useFakeTimers();
  api.isGameAltHeld.mockResolvedValue(true);
  const stop = watchTeammateCursor("alt", vi.fn());
  stop();
  await vi.advanceTimersByTimeAsync(200);
  expect(api.cursorPosition).not.toHaveBeenCalled();
  expect(api.isGameAltHeld).toHaveBeenCalledOnce();
});

it("only samples while the custom shortcut is held and discards cursor reads after cleanup", async () => {
  vi.useFakeTimers();
  const unlisten = vi.fn();
  const move = vi.fn();
  api.listen.mockResolvedValue(unlisten);
  api.cursorPosition.mockResolvedValue({ x: 10, y: 20 });
  const stop = watchTeammateCursor("shortcut", move);
  expect(api.listen).toHaveBeenCalledWith(
    HUD_INSPECT_TEAMMATE_EVENT,
    expect.any(Function),
  );
  const key = api.listen.mock.calls[0]![1];
  expect(api.cursorPosition).not.toHaveBeenCalled();
  key({ payload: true });
  key({ payload: true });
  await vi.advanceTimersByTimeAsync(1);
  expect(api.cursorPosition).toHaveBeenCalledTimes(1);
  expect(move).toHaveBeenCalledWith({ x: 10, y: 20 });
  key({ payload: false });
  await vi.advanceTimersByTimeAsync(100);
  expect(api.cursorPosition).toHaveBeenCalledTimes(1);
  key({ payload: true });
  stop();
  await vi.advanceTimersByTimeAsync(100);
  expect(unlisten).toHaveBeenCalledOnce();
  expect(move).toHaveBeenLastCalledWith(null);
  expect(api.cursorPosition).toHaveBeenCalledTimes(2);
  expect(api.isGameAltHeld).not.toHaveBeenCalled();
});

it("accepts only the latest hover's reply across A → B → A", async () => {
  const show = vi.fn();
  const replies: ((value: Result<TeammateDetail | null, string>) => void)[] =
    [];
  api.getTeammateDetail.mockImplementation(
    () => new Promise((resolve) => replies.push(resolve)),
  );
  readTeammateDetail("a", show)();
  readTeammateDetail("b", show)();
  const stop = readTeammateDetail("a", show);
  expect(api.getTeammateDetail.mock.calls).toEqual([["a"], ["b"], ["a"]]);
  replies[2]!({
    status: "ok",
    data: { uuid: "a", name: "new" } as TeammateDetail,
  });
  replies[1]!({ status: "ok", data: null });
  replies[0]!({
    status: "ok",
    data: { uuid: "a", name: "old" } as TeammateDetail,
  });
  await Promise.resolve();
  expect(show).toHaveBeenCalledExactlyOnceWith({ uuid: "a", name: "new" });
  stop();
});
