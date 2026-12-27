import { listen } from "@tauri-apps/api/event";
import {
  commands,
  type CapturePreference,
  type CaptureStatus,
  type Device,
} from "$lib/bindings";

/** One network tab. The capture service outlives the tab and owns all saved preferences. */
export class CaptureSettings {
  status = $state.raw<CaptureStatus | null>(null);
  devices = $state.raw<Device[]>([]);
  loadingDevices = $state(false);
  deviceError = $state(false);
  disconnected = $state(false);
  submitting = $state(false);
  requestError = $state<string | null>(null);
  #requested = $state.raw<CapturePreference | null>(null);
  #stop: (() => void) | undefined;
  #disposed = false;

  get choice() {
    return this.#requested ?? this.status?.pending ?? this.status?.preference;
  }

  #accept(next: CaptureStatus) {
    if (
      this.#disposed ||
      (this.status && next.revision <= this.status.revision)
    )
      return;
    const previous = this.status;
    this.status = next;
    if (
      (next.preference.mode === "npcap" &&
        previous?.preference.mode !== "npcap") ||
      (next.pending?.mode === "npcap" && previous?.pending?.mode !== "npcap") ||
      (next.active?.device && next.active.device !== previous?.active?.device)
    ) {
      void this.refreshDevices();
    }
  }

  async connect() {
    this.disconnected = false;
    try {
      const stop = await listen<CaptureStatus>(
        "capture-status-changed",
        (event) => this.#accept(event.payload),
      );
      if (this.#disposed) {
        stop();
        return;
      }
      this.#stop = stop;
      // Subscribe first: capture can finish switching before the read returns.
      this.#accept(await commands.getCaptureStatus());
    } catch {
      this.#stop?.();
      this.#stop = undefined;
      this.disconnected = true;
    }
  }

  dispose() {
    this.#disposed = true;
    this.#stop?.();
    this.#stop = undefined;
  }

  async refreshDevices() {
    if (this.loadingDevices) return;
    this.loadingDevices = true;
    this.deviceError = false;
    try {
      const result = await commands.getNetworkDevices();
      if (result.status === "ok") this.devices = result.data;
      else this.deviceError = true;
    } catch {
      this.deviceError = true;
    } finally {
      this.loadingDevices = false;
    }
  }

  /** A command reply only acknowledges the request. Later events commit or reject it. */
  async apply(preference?: CapturePreference) {
    if (this.submitting) return;
    this.submitting = true;
    this.#requested = preference ?? null;
    this.requestError = null;
    try {
      if (this.disconnected) await this.connect();
      if (this.#disposed || this.disconnected || !this.status) return;
      if (!preference && this.choice?.mode === "npcap")
        void this.refreshDevices();
      const result = preference
        ? await commands.applyCaptureSettings(preference)
        : await commands.retryCapture();
      if (result.status === "ok") this.#accept(result.data);
      else this.requestError = result.error;
    } catch {
      this.requestError = "serviceUnavailable";
    } finally {
      this.#requested = null;
      this.submitting = false;
    }
  }
}
