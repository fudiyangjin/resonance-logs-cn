import { listen } from "@tauri-apps/api/event";
import { cursorPosition } from "@tauri-apps/api/window";
import { commands, type TeammateDetail } from "$lib/bindings";
import type { LayoutPoint } from "$lib/hud-layout/transform";
import { HUD_INSPECT_TEAMMATE_EVENT } from "$lib/hud-overlay";
import type { TeammateInspectionMode } from "$lib/settings-store";

/** The click-through HUD receives no mouse events. Only the Alt mode needs
 * idle key checks. Both modes sample the cursor serially while held. */
export function watchTeammateCursor(
  mode: TeammateInspectionMode,
  move: (point: LayoutPoint | null) => void,
) {
  type Session = { timer?: ReturnType<typeof setTimeout> };
  let active: Session | undefined;

  function release() {
    clearTimeout(active?.timer);
    active = undefined;
    move(null);
  }

  async function sample(session: Session) {
    try {
      const held = mode === "shortcut" || (await commands.isGameAltHeld());
      if (session !== active) return;
      const point = held ? await cursorPosition() : null;
      if (session !== active) return;
      move(point);
      session.timer = setTimeout(() => void sample(session), held ? 33 : 80);
    } catch (error) {
      console.error("[teammate-detail] cursor unavailable", error);
      if (session === active) release();
    }
  }

  function start() {
    if (active) return;
    active = {};
    void sample(active);
  }

  if (mode === "alt") {
    start();
    return release;
  }

  const unlisten = listen<boolean>(HUD_INSPECT_TEAMMATE_EVENT, ({ payload }) =>
    payload ? start() : release(),
  );
  return () => {
    release();
    void unlisten.then((stop) => stop());
  };
}

/** Each hover owns its reply, even when A → B → A resolves out of order. */
export function readTeammateDetail(
  uuid: string,
  show: (detail: TeammateDetail | null) => void,
) {
  let current = true;
  void commands.getTeammateDetail(uuid).then((result) => {
    if (!current) return;
    if (result.status === "ok") show(result.data);
    else console.error("[teammate-detail]", result.error);
  });
  return () => {
    current = false;
  };
}
