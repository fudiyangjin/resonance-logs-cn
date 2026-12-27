import { listen } from "@tauri-apps/api/event";
import { bptimerSpeech } from "$lib/voice/bptimer-speech";
import {
  createCloudQueue,
  emptyProgress,
  type CloudProgress,
  type CloudPriority,
} from "$lib/voice/bptimer-queue";
import {
  onVoiceGenerationProgress,
  onVoiceModelDownloadProgress,
  type VoiceGenerationProgressPayload,
  type VoiceModelDownloadProgressPayload,
} from "$lib/api";
import {
  commands,
  type BptimerCloudVoice,
  type BptimerLanguage,
  type BptimerVoices,
  type GenerationSummary,
  type Result,
  type VoiceCatalog,
  type VoiceCommandError,
  type VoiceGenerateRequestDto,
  type VoiceLanguage,
  type VoiceOperationState,
  type VoicePhraseMeta,
  type VoiceStatus,
} from "$lib/bindings";
import { getLocale, t } from "$lib/i18n/index.svelte";
import { localeForVoiceLanguage } from "$lib/voice/voice-language";
import {
  SETTINGS,
  type VoiceGenerationBackendSetting,
  type VoicePhraseBinding,
} from "$lib/settings-store";
import {
  CLOUD_CALM,
  CLOUD_PERSONAL,
  isCloudGeneration,
  isCloudProvider,
  resolveBindingGenerationSource,
  resolveSavedGenerationSource,
  type CloneDraft,
  type GenerationSource,
} from "$lib/voice/generation-source";

export function voiceErrorMessage(error: VoiceCommandError | unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "conflict"
  ) {
    return t("voice.operation.conflict");
  }
  if (typeof error === "object" && error !== null && "message" in error) {
    return String(error.message);
  }
  return error instanceof Error ? error.message : String(error);
}

export type VoiceDownloadPhase =
  | "idle"
  | "downloading"
  | "verifying"
  | "done"
  | "error"
  | "cancelled";

export type VoiceGenerationPhase =
  | "idle"
  | "running"
  | "cancelling"
  | "cancelled"
  | "done"
  | "error";

export interface VoiceItemProgress {
  status: string;
  error: string | null;
}

export interface VoiceState {
  cloudProgress: CloudProgress;
  calmDisabled: boolean;
  calmVoice: BptimerCloudVoice | null;
  cloudVoices: BptimerVoices | null;
  status: VoiceStatus | null;
  statusLoading: boolean;
  error: string | null;
  phraseError: string | null;
  snapshotError: string | null;
  operation: VoiceOperationState;

  downloadActive: boolean;
  downloadFileName: string | null;
  downloadSource: "huggingFace" | "hfMirror" | null;
  downloadedBytes: number;
  totalBytes: number;
  downloadPhase: VoiceDownloadPhase;
  downloadError: string | null;

  generationPhase: VoiceGenerationPhase;
  generationStage: string | null;
  generationStageStatus: string | null;
  generationItems: Record<string, VoiceItemProgress>;
  generationSummary: GenerationSummary | null;
  generationError: string | null;

  /** A clone voice added on the voices tab, until a generation creates its profile. */
  cloneDraft: CloneDraft | null;
}

export const VOICE = $state<VoiceState>({
  cloudProgress: emptyProgress(),
  calmDisabled: false,
  calmVoice: null,
  cloudVoices: null,
  status: null,
  statusLoading: false,
  error: null,
  phraseError: null,
  snapshotError: null,
  operation: { kind: "idle" },

  downloadActive: false,
  downloadFileName: null,
  downloadSource: null,
  downloadedBytes: 0,
  totalBytes: 0,
  downloadPhase: "idle",
  downloadError: null,

  generationPhase: "idle",
  generationStage: null,
  generationStageStatus: null,
  generationItems: {},
  generationSummary: null,
  generationError: null,

  cloneDraft: null,
});

let listenersReady: Promise<void> | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let refreshSequence = 0;
let catalogRevision = 0;
let refreshQueued = false;
let operationRevision = 0;
let localOperations = $state(0);
let markFirstLocalItem: (() => void) | undefined;

/** Merge only backend-confirmed facts, never a requested text or language. */
export function mergeVoicePhrase(phrase: VoicePhraseMeta): void {
  if (!VOICE.status) throw new Error("voice catalog has not been initialized");
  const phrases = VOICE.status.catalog.phrases;
  const index = phrases.findIndex((entry) => entry.id === phrase.id);
  if (index < 0) phrases.push(phrase);
  else if (
    phrases.some((entry, i) => i > index && entry.name === phrase.name)
  ) {
    // A replaced recording may keep its ID under the old name until refresh.
    // The last entry for a name wins in the playback index.
    phrases.splice(index, 1);
    phrases.push(phrase);
  } else phrases[index] = phrase;
  catalogRevision++;
}

export function ensureVoiceCatalog(): Promise<boolean> {
  return VOICE.status ? Promise.resolve(true) : refreshVoiceStatus();
}

/** Coalesce catalog reconciliation after a batch of successful mutations. */
export function requestVoiceCatalogRefresh(): void {
  if (VOICE.cloudProgress.active) return;
  if (refreshInFlight) refreshQueued = true;
  else void refreshVoiceStatus();
}

export function voiceOperationActive(): boolean {
  return localOperations > 0 || VOICE.operation.kind !== "idle";
}

/** Keeps a selected id only while the catalog still has an entry with it. */
export function reconcileSelectedId(
  entries: readonly { id: string }[],
  selectedId: string | null,
): string | null {
  return selectedId && entries.some((entry) => entry.id === selectedId)
    ? selectedId
    : null;
}

/**
 * Drops a selected clone profile / HTTP provider that no longer exists, and
 * falls back to the preset when the selected voice is gone altogether.
 */
function applyReconciledVoiceSettings(catalog: VoiceCatalog) {
  const state = SETTINGS.voice.state;
  const profileId = reconcileSelectedId(
    catalog.profiles,
    state.selectedProfileId,
  );
  if (profileId !== state.selectedProfileId) {
    state.selectedProfileId = profileId;
  }
  const providerId = isCloudProvider(state.selectedHttpProviderId)
    ? state.selectedHttpProviderId
    : reconcileSelectedId(catalog.httpProviders, state.selectedHttpProviderId);
  if (providerId !== state.selectedHttpProviderId) {
    state.selectedHttpProviderId = providerId;
  }
  const voiceGone =
    (state.selectedSource === "clone" &&
      !state.selectedProfileId &&
      !VOICE.cloneDraft) ||
    (state.selectedSource === "http" && !state.selectedHttpProviderId);
  if (voiceGone) state.selectedSource = "preset";
}

/** The automatically selected preset follows the utterance, including a library phrase. */
export function currentPresetLocale(language?: VoiceLanguage) {
  const selected = language ?? SETTINGS.voice.state.defaultLanguage;
  return selected ? localeForVoiceLanguage(selected) : getLocale();
}

/** The saved generation source, resolved against the current voice status. */
export function savedGenerationSource(
  language?: VoiceLanguage,
): GenerationSource | null {
  const state = SETTINGS.voice.state;
  return resolveSavedGenerationSource({
    selectedSource: state.selectedSource,
    selectedProfileId: state.selectedProfileId,
    selectedHttpProviderId: state.selectedHttpProviderId,
    modelReady: VOICE.status?.model.kind === "ready",
    locale: currentPresetLocale(language),
    cloneDraft: VOICE.cloneDraft,
  });
}

/** What a binding generates with, resolved against the current voice status. */
export function bindingGenerationSource(
  binding: VoicePhraseBinding,
  language?: VoiceLanguage,
): GenerationSource | null {
  return resolveBindingGenerationSource(binding, {
    saved: savedGenerationSource(
      language ?? (binding.source !== "phrase" ? binding.language : undefined),
    ),
    modelReady: VOICE.status?.model.kind === "ready",
    httpProviderIds:
      VOICE.status?.catalog.httpProviders.map((provider) => provider.id) ?? [],
  });
}

/** The saved CPU / Vulkan preference; a value of an older version reads as auto. */
export function generationBackendPreference(): VoiceGenerationBackendSetting {
  const value = SETTINGS.voice.state.generationBackend;
  return value === "cpu" || value === "vulkan" ? value : "auto";
}

/** The last run's fatal error, else its first failed item's error. */
export function lastGenerationError(): string | null {
  return (
    VOICE.generationError ??
    Object.values(VOICE.generationItems).find((item) => item.error)?.error ??
    null
  );
}

export function ensureVoiceListeners(): Promise<void> {
  if (!listenersReady) {
    listenersReady = (async () => {
      await listen("bptimer-voices-changed", () => {
        void reloadCloudIdentity();
      });
      await onVoiceGenerationProgress((event) =>
        handleGenerationProgress(event.payload),
      );
    })();
  }
  return listenersReady;
}

function handleDownloadProgress(payload: VoiceModelDownloadProgressPayload) {
  switch (payload.kind) {
    case "fileStart":
      VOICE.downloadActive = true;
      VOICE.downloadFileName = payload.name;
      VOICE.downloadSource = payload.source;
      VOICE.downloadedBytes = 0;
      VOICE.totalBytes = payload.totalBytes;
      VOICE.downloadPhase = "downloading";
      VOICE.downloadError = null;
      break;
    case "fileProgress":
      VOICE.downloadFileName = payload.name;
      VOICE.downloadSource = payload.source;
      VOICE.downloadedBytes = payload.downloadedBytes;
      VOICE.totalBytes = payload.totalBytes;
      break;
    case "fileVerifying":
      VOICE.downloadPhase = "verifying";
      break;
  }
}

/** Progress events have no request ID. Scope the listener to this install so
 * a callback queued before unlisten cannot change a later download. The IPC
 * result covers catalog commit failures that can occur even after allDone. */
async function runModelDownload<T>(
  task: () => Promise<Result<T, VoiceCommandError>>,
): Promise<Result<T, VoiceCommandError>> {
  let listening = true;
  let unlisten: (() => void) | undefined;
  VOICE.downloadPhase = "idle";
  VOICE.downloadError = null;
  try {
    unlisten = await onVoiceModelDownloadProgress(({ payload }) => {
      if (listening) handleDownloadProgress(payload);
    });
    const result = await task();
    if (result.status === "ok") {
      VOICE.downloadPhase = "done";
    } else if (result.error.code === "cancelled") {
      VOICE.downloadPhase = "cancelled";
    } else {
      VOICE.downloadPhase = "error";
      VOICE.downloadError = voiceErrorMessage(result.error);
    }
    return result;
  } catch (error) {
    VOICE.downloadPhase = "error";
    VOICE.downloadError = voiceErrorMessage(error);
    throw error;
  } finally {
    listening = false;
    VOICE.downloadActive = false;
    VOICE.downloadFileName = null;
    VOICE.downloadSource = null;
    VOICE.downloadedBytes = 0;
    VOICE.totalBytes = 0;
    try {
      await unlisten?.();
    } catch {
      // The callback is already inert. Preserve the installation result.
    }
  }
}

function handleGenerationProgress(payload: VoiceGenerationProgressPayload) {
  switch (payload.kind) {
    case "stage":
      VOICE.generationStage = payload.stage;
      VOICE.generationStageStatus = payload.status;
      if (
        VOICE.generationPhase !== "cancelling" &&
        payload.status === "error" &&
        payload.error
      ) {
        VOICE.generationError = payload.error;
      }
      break;
    case "item":
      if (import.meta.env.DEV && payload.status === "ok") {
        markFirstLocalItem?.();
        markFirstLocalItem = undefined;
      }
      VOICE.generationItems = {
        ...VOICE.generationItems,
        [payload.id]: { status: payload.status, error: payload.error },
      };
      break;
    case "finished":
      break;
    case "fatal":
      if (VOICE.generationPhase !== "cancelling") {
        VOICE.generationError = payload.error;
      }
      break;
  }
}

export function refreshVoiceStatus(force = false): Promise<boolean> {
  if (!force && refreshInFlight) return refreshInFlight;
  const sequence = ++refreshSequence;
  const revision = catalogRevision;
  const operationAtStart = operationRevision;
  VOICE.statusLoading = true;
  const pending = (async () => {
    try {
      const result = await commands.voiceGetStatus(force);
      if (sequence !== refreshSequence) return false;
      if (result.status !== "ok") {
        VOICE.error = voiceErrorMessage(result.error);
        return false;
      }
      if (revision === catalogRevision) {
        VOICE.status = result.data;
        applyReconciledVoiceSettings(result.data.catalog);
      } else {
        // The status command snapshots its catalog before probing the engine.
        // A successful edit during that await is newer than this response.
        if (VOICE.status)
          VOICE.status = {
            ...result.data,
            catalog: VOICE.status.catalog,
            selectedModel: VOICE.status.selectedModel,
            model: VOICE.status.model,
            models: VOICE.status.models,
          };
        refreshQueued = true;
      }
      if (
        operationAtStart === operationRevision &&
        revision === catalogRevision &&
        !VOICE.cloudProgress.active &&
        localOperations === 0
      ) {
        VOICE.operation = result.data.operation;
      }
      VOICE.error = null;
      return VOICE.status !== null;
    } catch (error) {
      if (sequence === refreshSequence) VOICE.error = voiceErrorMessage(error);
      return false;
    } finally {
      if (sequence === refreshSequence) {
        VOICE.statusLoading = false;
        refreshInFlight = null;
        if (refreshQueued) {
          refreshQueued = false;
          void refreshVoiceStatus();
        }
      }
    }
  })();
  refreshInFlight = pending;
  return pending;
}

export async function runVoiceOperation<T>(
  operation: VoiceOperationState,
  task: () => Promise<Result<T, VoiceCommandError>>,
): Promise<Result<T, VoiceCommandError>> {
  const installing = operation.kind === "installingModel";
  if (installing && voiceOperationActive()) {
    return {
      status: "error",
      error: {
        code: "conflict",
        message: t("voice.operation.conflict"),
        retriable: true,
      },
    };
  }
  const optimistic = VOICE.operation.kind === "idle";
  localOperations++;
  operationRevision++;
  if (optimistic) VOICE.operation = operation;
  try {
    const result = installing ? await runModelDownload(task) : await task();
    if (result.status === "ok") catalogRevision++;
    return result;
  } finally {
    // Publish idle only after the operation and its catalog refresh finish.
    if (refreshInFlight) await refreshInFlight;
    const refreshed = await refreshVoiceStatus();
    localOperations--;
    operationRevision++;
    if (localOperations === 0) {
      if (refreshed && VOICE.status) VOICE.operation = VOICE.status.operation;
      else if (optimistic) VOICE.operation = { kind: "idle" };
    }
  }
}

export async function runVoiceGeneration(
  request: VoiceGenerateRequestDto,
): Promise<GenerationSummary | null> {
  if (isCloudGeneration(request.source)) {
    throw new Error("Use the cloud speech queue");
  }
  // The sidecar is serialized. A concurrent request rejected as busy must
  // leave the active request's timer alone. No content or identifiers in logs.
  const start =
    import.meta.env.DEV &&
    request.source.mode !== "http" &&
    !voiceOperationActive()
      ? performance.now()
      : null;
  if (start !== null) {
    markFirstLocalItem = () =>
      console.debug(
        "[voice] first_item_ms",
        Math.round(performance.now() - start),
      );
  }
  VOICE.generationPhase = "running";
  VOICE.generationStage = null;
  VOICE.generationStageStatus = null;
  VOICE.generationItems = {};
  VOICE.generationSummary = null;
  VOICE.generationError = null;
  try {
    const res = await runVoiceOperation(
      { kind: "generating", cancelling: false },
      () => commands.voiceGenerate(request),
    );
    if (start !== null) {
      console.debug(
        "[voice] after_catalog_refresh_ms",
        Math.round(performance.now() - start),
      );
    }
    if (res.status === "ok") {
      VOICE.generationSummary = res.data;
      VOICE.generationPhase = "done";
      // The clone voice's profile now exists: select it in place of the draft.
      if (request.source.mode === "cloneNew" && res.data.profileId) {
        SETTINGS.voice.state.selectedProfileId = res.data.profileId;
        VOICE.cloneDraft = null;
      }
      return res.data;
    }
    if (res.error.code === "cancelled") {
      VOICE.generationError = null;
      VOICE.generationPhase = "cancelled";
      return null;
    }
    VOICE.generationError = voiceErrorMessage(res.error);
    VOICE.generationPhase = "error";
    return null;
  } catch (e) {
    VOICE.generationError = voiceErrorMessage(e);
    VOICE.generationPhase = "error";
    return null;
  } finally {
    if (start !== null) markFirstLocalItem = undefined;
  }
}

export async function cancelVoiceGeneration(): Promise<void> {
  if (VOICE.cloudProgress.active) return cloudQueue.cancel();
  if (VOICE.generationPhase !== "running") return;
  VOICE.generationPhase = "cancelling";
  VOICE.operation = { kind: "generating", cancelling: true };
  try {
    await commands.voiceCancelGeneration();
  } catch (error) {
    VOICE.generationError = voiceErrorMessage(error);
    VOICE.generationPhase = "error";
  }
}

/** Cloud identities are reserved IDs, never user-configurable HTTP endpoints. */
let voiceEpoch = 0;
let cloudFetch: Promise<BptimerVoices> | null = null;

export function setCloudVoices(voices: BptimerVoices | null) {
  voiceEpoch++;
  VOICE.cloudVoices = voices;
  cloudFetch = null;
}

export function cloudErrorMessage(error: unknown) {
  if (error && typeof error === "object" && "code" in error) {
    const seconds = "retryAfterSec" in error ? Number(error.retryAfterSec) : 0;
    if (
      seconds > 0 &&
      (error.code === "unavailable" || error.code === "rate_limited")
    )
      return t("voice.cloud.wait", { seconds });
    switch (error.code) {
      case "network":
      case "unavailable":
        return t("voice.cloud.offline");
      case "unauthorized":
        return t("voice.cloud.unauthorized");
      case "rate_limited":
        return t("voice.cloud.limited");
      case "tts_disabled":
        return t("voice.cloud.disabled");
      case "tts_budget":
        return t("voice.cloud.budget");
      case "invalid_request":
        return t("voice.cloud.invalid");
      case "voice_changed":
        return t("voice.cloud.changed");
    }
  }
  return voiceErrorMessage(error);
}

function missingPreset(voices: BptimerVoices, language: BptimerLanguage) {
  if (!voices.presets.length) return t("voice.cloud.noPresets");
  const labels = {
    zh: "voice.language.zhCN",
    ja: "voice.language.jaJP",
    en: "voice.language.enUS",
  } as const;
  return t("voice.cloud.presetMissing", { language: t(labels[language]) });
}

function changedVoice() {
  return {
    code: "voice_changed",
    message: t("voice.cloud.changed"),
    retriable: false,
  };
}

export function fetchCloudVoices(): Promise<BptimerVoices> {
  if (cloudFetch) return cloudFetch;
  const epoch = voiceEpoch;
  const duringGeneration = VOICE.cloudProgress.active;
  // The metadata endpoint also owns Rust's catalog guard when retiring
  // invalidated audio. Block parallel edits until its snapshot is visible.
  const loading = duringGeneration
    ? commands.voiceBptimerVoices()
    : runVoiceOperation({ kind: "updatingCatalog" }, () =>
        commands.voiceBptimerVoices(),
      );
  cloudFetch = loading
    .then(async (result) => {
      if (voiceEpoch !== epoch) throw changedVoice();
      if (result.status === "error") {
        if (result.error.code === "unauthorized" && !identityReload) {
          await reloadCloudIdentity(false);
          if (!duringGeneration && VOICE.cloudVoices) return VOICE.cloudVoices;
        }
        throw result.error;
      }
      const old = VOICE.cloudVoices;
      const previous = old?.owner ?? VOICE.calmVoice?.owner;
      VOICE.cloudVoices = result.data;
      if (VOICE.calmVoice?.owner !== result.data.owner) VOICE.calmVoice = null;
      // Another service may already have replaced the shared credential.
      if (duringGeneration && previous && previous !== result.data.owner) {
        void cloudQueue.cancel();
        throw changedVoice();
      }
      if (
        duringGeneration &&
        (old
          ? old.personal?.revision !== result.data.personal?.revision
          : VOICE.status?.catalog.assets.some(
              (a) =>
                a.source.kind === "http" &&
                a.source.providerId === CLOUD_PERSONAL,
            ))
      ) {
        await refreshVoiceStatus(true);
      }
      return result.data;
    })
    .finally(() => {
      if (epoch === voiceEpoch) cloudFetch = null;
    });
  return cloudFetch;
}

// The calm voice is served independently. In particular, never synthesize an
// empty worker list when its endpoint fails or the worker is offline.
export async function fetchCalmVoice(
  refresh = false,
): Promise<BptimerCloudVoice> {
  const epoch = voiceEpoch;
  const previous = VOICE.calmVoice?.owner ?? VOICE.cloudVoices?.owner;
  const lookup = () => commands.voiceBptimerCloudVoice(refresh);
  const result = VOICE.cloudProgress.active
    ? await lookup()
    : await runVoiceOperation({ kind: "updatingCatalog" }, lookup);
  if (epoch !== voiceEpoch) throw changedVoice();
  VOICE.calmDisabled =
    result.status === "error" && result.error.code === "tts_disabled";
  if (result.status === "error") {
    VOICE.calmVoice = null;
    if (result.error.code === "unauthorized" && !identityReload) {
      await reloadCloudIdentity(true);
    }
    if (VOICE.calmDisabled) {
      throw {
        ...result.error,
        code: "calm_unavailable",
        message: t("voice.cloud.calmUnavailable"),
      };
    }
    throw result.error;
  }
  if (VOICE.cloudVoices?.owner !== result.data.owner) VOICE.cloudVoices = null;
  VOICE.calmVoice = result.data;
  if (previous && previous !== result.data.owner) {
    await refreshVoiceStatus(true);
    if (VOICE.cloudProgress.active) {
      void cloudQueue.cancel();
      throw changedVoice();
    }
  }
  return result.data;
}

let identityReload: Promise<void> | null = null;
function reloadCloudIdentity(
  calm = Boolean(
    calmSession ||
      (!cloudSession &&
        SETTINGS.voice.state.selectedHttpProviderId === CLOUD_CALM),
  ),
): Promise<void> {
  if (identityReload) return identityReload;
  const previous = sessionOwner ?? cloudSession?.owner ?? calmSession?.owner;
  cloudSession = null;
  calmSession = null;
  VOICE.calmVoice = null;
  VOICE.calmDisabled = false;
  setCloudVoices(null);
  if (VOICE.cloudProgress.active) {
    // A rejected first lookup has no session owner to check on resume.
    // Retire its tasks even if loading the replacement identity fails.
    if (!previous) void cloudQueue.cancel();
    else cloudQueue.pause(true);
  }
  identityReload = (async () => {
    try {
      await refreshVoiceStatus(true);
      const voices = calm
        ? await fetchCalmVoice(true)
        : await fetchCloudVoices();
      // Never replay queued text against a different identity.
      if (previous !== voices.owner && VOICE.cloudProgress.active)
        void cloudQueue.cancel();
    } catch (error) {
      VOICE.generationError = cloudErrorMessage(error);
    } finally {
      cloudEpoch = voiceEpoch;
      identityReload = null;
    }
  })();
  return identityReload;
}

export function generationBlocked(source: GenerationSource | null) {
  if (!source) return true;
  if (isCloudGeneration(source) && VOICE.cloudProgress.active) {
    return VOICE.cloudProgress.cancelling;
  }
  return voiceOperationActive();
}

let calmSession: BptimerCloudVoice | null = null;
let cloudSession: BptimerVoices | null = null;
let sessionOwner: string | null = null;
let cloudEpoch = 0;

// A managed phrase can acquire its catalog ID while its original task is still queued.
let materializedKeys: Record<string, string> = {};

const cloudQueue = createCloudQueue({
  update(progress) {
    const started = !VOICE.cloudProgress.active && progress.active;
    VOICE.cloudProgress = progress;
    if (started) {
      operationRevision++;
      cloudSession = null;
      calmSession = null;
      sessionOwner = null;
      cloudEpoch = voiceEpoch;
      VOICE.generationError = null;
      VOICE.generationSummary = null;
      VOICE.generationItems = {};
    }
    if (progress.active) {
      VOICE.operation = { kind: "generating", cancelling: progress.cancelling };
      VOICE.generationPhase = progress.cancelling ? "cancelling" : "running";
    } else {
      operationRevision++;
      VOICE.operation = { kind: "idle" };
      VOICE.generationPhase =
        VOICE.generationPhase === "cancelling" ? "cancelled" : "done";
      VOICE.generationError = progress.error;
      cloudSession = null;
      calmSession = null;
      sessionOwner = null;
      materializedKeys = {};
    }
  },
  finish: async () => {
    if (refreshInFlight) await refreshInFlight;
    await refreshVoiceStatus();
  },
  cancel: async () => {
    await commands.voiceCancelGeneration();
  },
  message: cloudErrorMessage,
});

export function pauseCloudGeneration(paused: boolean) {
  cloudQueue.pause(paused);
}

export type CloudInput = {
  providerId: string;
  name: string;
  phraseId: string | undefined;
  /** Only managed phrases need a deferred catalog upsert. */
  materialize?: () => Promise<string | null>;
};

async function speechTarget(providerId: string, language: BptimerLanguage) {
  if (providerId === CLOUD_CALM) {
    const voice = (calmSession ??= await fetchCalmVoice());
    if (!voice.languages.includes(language)) {
      throw {
        code: "missing_voice",
        message: t("voice.cloud.calmUnavailable"),
      };
    }
    return { owner: voice.owner, revision: voice.revision };
  }
  const voices = (cloudSession ??= await fetchCloudVoices());
  const personal = providerId === CLOUD_PERSONAL;
  const revision = personal
    ? voices.personal?.revision
    : voices.presets.find((p) => p.language === language)?.revision;
  if (!revision) {
    throw {
      code: "missing_voice",
      message: personal
        ? t("voice.cloud.registerFirst")
        : missingPreset(voices, language),
    };
  }
  return { owner: voices.owner, revision };
}

export async function generateCloud(
  inputs: readonly CloudInput[],
  priority: CloudPriority,
) {
  const results = await cloudQueue.enqueue(
    inputs.map((input) => {
      let seed: number | undefined;
      const idKey = (id: string) => JSON.stringify([input.providerId, id]);
      const key = input.phraseId
        ? idKey(input.phraseId)
        : JSON.stringify([input.providerId, null, input.name]);
      return {
        key: materializedKeys[key] ?? key,
        async run(priority, cancelled) {
          if (identityReload) await identityReload;
          if (cancelled()) return null;
          const phraseId = input.materialize
            ? await input.materialize()
            : input.phraseId;
          if (!phraseId || cancelled()) return null;
          if (!input.phraseId) materializedKeys[idKey(phraseId)] = key;
          if (cloudEpoch !== voiceEpoch) throw changedVoice();
          const phrase = VOICE.status?.catalog.phrases.find(
            (entry) => entry.id === phraseId,
          );
          if (!phrase || phrase.name !== input.name) throw changedVoice();
          const current = VOICE.status?.catalog.assets.find(
            (entry) => entry.id === phrase.activeAssetId,
          );
          if (
            current?.source.kind === "imported" ||
            current?.source.kind === "bundledPrompt"
          )
            return null;
          const speech = bptimerSpeech(phrase);
          const { owner, revision } = await speechTarget(
            input.providerId,
            speech.language,
          );
          sessionOwner ??= owner;
          if (sessionOwner !== owner) {
            void cloudQueue.cancel();
            throw changedVoice();
          }
          if (cancelled()) return null;
          if (cloudEpoch !== voiceEpoch) throw changedVoice();
          // Keep one seed for all retries, including a resumed task.
          seed ??=
            current && priority === "interactive"
              ? (crypto.getRandomValues(new Uint32Array(1))[0]! % 2147483600) +
                43
              : 42;
          const result = await commands.voiceBptimerGenerate({
            phraseId,
            providerId: input.providerId,
            owner,
            revision,
            priority,
            ...speech,
            seed,
          });
          if (result.status === "error") {
            if (
              input.providerId === CLOUD_CALM &&
              result.error.code === "tts_disabled"
            ) {
              VOICE.calmDisabled = true;
              VOICE.calmVoice = null;
              calmSession = null;
              throw {
                code: "calm_unavailable",
                message: t("voice.cloud.calmUnavailable"),
              };
            }
            if (
              result.error.code === "voice_changed" &&
              input.providerId === CLOUD_CALM
            ) {
              // A service revision change says nothing about personal audio.
              calmSession = null;
              VOICE.calmVoice = null;
              await fetchCalmVoice(true).catch(() => {});
            } else if (
              result.error.code === "voice_changed" ||
              result.error.code === "unauthorized"
            ) {
              await reloadCloudIdentity(input.providerId === CLOUD_CALM);
            }
            throw result.error;
          }
          if (cloudEpoch !== voiceEpoch) throw changedVoice();
          const { asset, phrase: saved } = result.data;
          const catalog = VOICE.status!.catalog;
          const i = catalog.assets.findIndex(
            (item) => item.phraseId === asset.phraseId,
          );
          if (i >= 0) catalog.assets[i] = asset;
          else catalog.assets.push(asset);
          mergeVoicePhrase(saved);
          return asset.id;
        },
      };
    }),
    priority,
  );
  const completed = results.flatMap((r) =>
    r.status === "done" ? [r.assetId] : [],
  );
  const errors = results.flatMap((r) =>
    r.status === "error" ? [r.message] : [],
  );
  return {
    completed: completed.length,
    failed: errors.length,
    error: errors[0] ?? null,
    skipped: results.filter((r) => r.status === "skipped").length,
    cancelled: results.some((r) => r.status === "cancelled"),
  };
}
