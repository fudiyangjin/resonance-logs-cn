import { listen } from "@tauri-apps/api/event";
import { SvelteSet } from "svelte/reactivity";
import { commands, type UpdateStatus } from "$lib/bindings";

const SKIPPED_VERSION_KEY = "updater-skipped-version";

/** Keep automatic reminders separate from both manual opens and the installed changelog. */
export class UpdateNotice {
  #announced = new SvelteSet<string>();
  current = $state<{ version: string; automatic: boolean } | null>(null);

  sync(status: UpdateStatus) {
    const { version } = status;
    if (status.phase !== "available" || status.autoUpdateEnabled || !version) {
      this.dismiss();
      return;
    }
    if (this.current?.version === version) return;
    this.dismiss();
    if (this.#announced.has(version)) return;
    this.#announced.add(version);
    try {
      if (localStorage.getItem(SKIPPED_VERSION_KEY) === version) return;
    } catch {
      // Storage can be unavailable. The in-memory guard still covers this run.
    }
    this.current = { version, automatic: true };
  }

  open(version: string) {
    this.current = { version, automatic: false };
  }

  dismiss() {
    this.current = null;
  }

  defer(choice: "later" | "skip") {
    const notice = this.current;
    this.dismiss();
    if (!notice) return true;
    try {
      if (choice === "skip") {
        localStorage.setItem(SKIPPED_VERSION_KEY, notice.version);
      } else if (
        !notice.automatic &&
        localStorage.getItem(SKIPPED_VERSION_KEY) === notice.version
      ) {
        // A player can reopen a skipped release and choose to be reminded again.
        localStorage.removeItem(SKIPPED_VERSION_KEY);
      }
      return true;
    } catch {
      return false;
    }
  }
}

export const updateNotice = new UpdateNotice();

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
    updateNotice.sync(status);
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

async function runUpdateAction(
  action: (status: UpdateStatus | null) => Promise<void>,
) {
  if (UPDATE.requestPending) return;
  UPDATE.requestPending = true;
  try {
    if (UPDATE.connectionError) await ensureConnection();
    UPDATE.connectionError = null;
    await action(UPDATE.status);
  } catch (error) {
    reportUpdateConnectionError(error);
  } finally {
    UPDATE.requestPending = false;
  }
}

async function startDownload() {
  updateNotice.dismiss();
  const result = await commands.startUpdate();
  if (result.status === "error") throw new Error(result.error);
  acceptStatus(result.data);
}

/** A sidebar click can retry a failed download, but never accepts a new release. */
export function openOrRetryUpdate() {
  return runUpdateAction(async (status) => {
    if (status?.phase === "available") {
      if (status.version) updateNotice.open(status.version);
      return;
    }
    if (status?.phase === "failed" && status.version) return startDownload();
    if (
      !status ||
      status.phase === "idle" ||
      status.phase === "upToDate" ||
      status.phase === "failed"
    ) {
      acceptStatus(await commands.checkForUpdates());
    }
  });
}

export function confirmUpdate() {
  const notice = updateNotice.current;
  if (!notice) return;
  return runUpdateAction(async (status) => {
    // The dialog can be dismissed or replaced while reconnecting.
    if (updateNotice.current !== notice || status?.phase !== "available")
      return;
    if (status.version === notice.version) await startDownload();
    else if (status.version) updateNotice.open(status.version);
  });
}
