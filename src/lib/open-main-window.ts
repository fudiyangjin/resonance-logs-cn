import { WebviewWindow } from "@tauri-apps/api/webviewWindow";
import { emitTo } from "@tauri-apps/api/event";

export async function openMainWindow(path: string) {
  const main = await WebviewWindow.getByLabel("main");
  if (!main) throw new Error("Main window unavailable");
  await main.unminimize();
  await main.show();
  await main.setFocus();
  await emitTo("main", "navigate", path);
}
