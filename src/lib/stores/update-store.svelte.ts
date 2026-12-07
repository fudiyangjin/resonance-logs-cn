import { listen } from "@tauri-apps/api/event";
import { commands, type UpdateStatus } from "$lib/bindings";

export const UPDATE = $state({
  status: null as UpdateStatus | null,
  requestPending: false,
  preferencePending: false,
  preferenceError: null as string | null,
  connectionError: null as string | null,
});

function acceptStatus(status: UpdateStatus) {
  if (!UPDATE.status || status.revision > UPDATE.status.revision) {
    UPDATE.status = status;
  }
}

/** Subscribe before reading the snapshot so a fast startup check cannot be lost. */
export async function connectUpdates(): Promise<() => void> {
  const unlisten = await listen<UpdateStatus>(
    "update-status-changed",
    (event) => {
      acceptStatus(event.payload);
      UPDATE.connectionError = null;
    },
  );
  try {
    acceptStatus(await commands.getUpdateStatus());
    UPDATE.connectionError = null;
    return unlisten;
  } catch (error) {
    unlisten();
    throw error;
  }
}

let subscription: Promise<() => void> | undefined;

function ensureConnection() {
  if (!subscription) {
    const attempt = connectUpdates();
    subscription = attempt;
    void attempt.catch(() => {
      if (subscription === attempt) subscription = undefined;
    });
  }
  return subscription;
}

/** The main layout owns this subscription, including any manual reconnect. */
export function observeUpdates() {
  void ensureConnection().catch(reportUpdateConnectionError);
  return () => {
    void subscription?.then(
      (stop) => stop(),
      () => {},
    );
    subscription = undefined;
  };
}

function reportUpdateConnectionError(error: unknown) {
  UPDATE.connectionError = String(error);
  console.error("[updater]", error);
}

export async function setAutoUpdateEnabled(enabled: boolean) {
  if (UPDATE.preferencePending) return;
  UPDATE.preferencePending = true;
  UPDATE.preferenceError = null;
  try {
    const result = await commands.setAutoUpdateEnabled(enabled);
    if (result.status === "error") throw new Error(result.error);
    acceptStatus(result.data);
  } catch (error) {
    UPDATE.preferenceError =
      error instanceof Error ? error.message : String(error);
  } finally {
    UPDATE.preferencePending = false;
  }
}

/** Commands only request work; the Rust task owns the download and installation. */
export async function requestUpdate() {
  if (UPDATE.requestPending) return;
  UPDATE.requestPending = true;
  try {
    if (UPDATE.connectionError) await ensureConnection();
    const status = UPDATE.status;
    if (
      !status ||
      status.phase === "idle" ||
      status.phase === "upToDate" ||
      (status.phase === "failed" && !status.version)
    ) {
      acceptStatus(await commands.checkForUpdates());
    } else if (status.phase === "available" || status.phase === "failed") {
      const result = await commands.startUpdate();
      if (result.status === "error") throw new Error(result.error);
      acceptStatus(result.data);
    }
    UPDATE.connectionError = null;
  } catch (error) {
    reportUpdateConnectionError(error);
  } finally {
    UPDATE.requestPending = false;
  }
}
