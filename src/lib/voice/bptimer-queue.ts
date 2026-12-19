/** A single local backlog. The server only sees the phrase being worked on. */
export type CloudPriority = "interactive" | "batch";

export interface CloudTask {
  key: string;
  run: (
    priority: CloudPriority,
    cancelled: () => boolean,
  ) => Promise<string | null>;
}

export type CloudResult =
  | { status: "done"; assetId: string }
  | { status: "skipped" | "cancelled" }
  | { status: "error"; message: string };

export interface CloudProgress {
  active: boolean;
  pending: number;
  done: number;
  failed: number;
  paused: boolean;
  cancelling: boolean;
  error: string | null;
}

interface Entry {
  task: CloudTask;
  priority: CloudPriority;
  result: Promise<CloudResult>;
  resolve: (result: CloudResult) => void;
}

export function emptyProgress(): CloudProgress {
  return {
    active: false,
    pending: 0,
    done: 0,
    failed: 0,
    paused: false,
    cancelling: false,
    error: null,
  };
}

export function createCloudQueue(hooks: {
  update: (progress: CloudProgress) => void;
  finish: () => Promise<void>;
  cancel: () => Promise<void>;
  message: (error: unknown) => string;
}) {
  const tasks = new Map<string, Entry>();
  const singles = new Set<string>();
  let progress = emptyProgress();
  let running = false;
  let drained: Promise<void> = Promise.resolve();
  let endSession: () => void = () => {};
  let inFlight: Entry | null = null;
  let cancelInFlight = Promise.resolve();

  function notify() {
    progress.pending = tasks.size;
    hooks.update({ ...progress });
  }

  function settle(entry: Entry, result: CloudResult) {
    tasks.delete(entry.task.key);
    singles.delete(entry.task.key);
    entry.resolve(result);
  }

  function next() {
    if (progress.cancelling) return;
    const id = singles.values().next().value;
    if (id !== undefined) return tasks.get(id);
    return progress.paused ? undefined : tasks.values().next().value;
  }

  async function pump() {
    if (running || !progress.active) return;
    running = true;
    try {
      while ((inFlight = next() ?? null)) {
        const job = inFlight;
        try {
          const assetId = await job.task.run(
            job.priority,
            () => progress.cancelling,
          );
          if (assetId !== null) {
            progress.done++;
            settle(job, { status: "done", assetId });
          } else {
            settle(job, {
              status: progress.cancelling ? "cancelled" : "skipped",
            });
          }
        } catch (error) {
          const code =
            typeof error === "object" && error && "code" in error
              ? String(error.code)
              : "ipc";
          const message = hooks.message(error);
          if (progress.cancelling || code === "cancelled") {
            settle(job, { status: "cancelled" });
          } else {
            // Rust owns HTTP retries. A transport/service failure here is
            // already final. Keep this item until explicit user action.
            const shouldPause = [
              "network",
              "timeout",
              "ipc",
              "unavailable",
              "unauthorized",
              "rate_limited",
              "voice_changed",
              "tts_disabled",
              "calm_unavailable",
            ].includes(code);
            if (shouldPause) {
              progress.paused = true;
              progress.error = message;
            }
            if (!shouldPause || job.priority === "interactive") {
              progress.failed++;
              progress.error ??= message;
              settle(job, { status: "error", message });
            }
          }
        }
        inFlight = null;
        if (progress.cancelling) {
          for (const pending of tasks.values())
            settle(pending, { status: "cancelled" });
        }
        notify();
      }
      if (!tasks.size) {
        await cancelInFlight;
        try {
          await hooks.finish();
        } catch (error) {
          // Generation was committed before reconciliation. Always release
          // batch waiters even if a final catalog refresh failed.
          progress.error = hooks.message(error);
        }
        if (!tasks.size) {
          progress.active = false;
          progress.paused = false;
          progress.cancelling = false;
          notify();
          endSession();
        }
      }
    } finally {
      running = false;
      if (next()) void pump();
    }
  }

  function enqueue(items: readonly CloudTask[], priority: CloudPriority) {
    if (!items.length) return Promise.resolve<CloudResult[]>([]);
    if (progress.cancelling)
      return Promise.resolve<CloudResult[]>(
        items.map(() => ({ status: "cancelled" })),
      );
    if (!progress.active) {
      progress = { ...emptyProgress(), active: true };
      drained = new Promise((resolve) => {
        endSession = resolve;
      });
    }
    const promises = Array.from(
      new Map(items.map((task) => [task.key, task])).values(),
      (task) => {
        let entry = tasks.get(task.key);
        if (!entry) {
          let resolve!: Entry["resolve"];
          const result = new Promise<CloudResult>((finish) => {
            resolve = finish;
          });
          entry = { task, priority, resolve, result };
          tasks.set(task.key, entry);
        }
        if (priority === "interactive") {
          if (entry !== inFlight) entry.task = task;
          entry.priority = priority;
          singles.add(task.key);
        }
        return entry.result;
      },
    );
    const complete = drained;
    notify();
    void pump();
    return Promise.all(promises).then(async (results) => {
      if (priority === "batch") await complete;
      return results;
    });
  }
  function pause(value: boolean) {
    if (!progress.active || progress.cancelling) return;
    progress.paused = value;
    if (!value) {
      progress.error = null;
    }
    notify();
    if (!value) void pump();
  }
  async function cancel() {
    if (!progress.active || progress.cancelling) return;
    progress.cancelling = true;
    for (const entry of tasks.values()) {
      if (entry !== inFlight) settle(entry, { status: "cancelled" });
    }
    notify();
    if (inFlight)
      cancelInFlight = hooks.cancel().catch((error) => {
        progress.error = hooks.message(error);
      });
    void pump();
    await drained;
  }
  return { enqueue, pause, cancel };
}
