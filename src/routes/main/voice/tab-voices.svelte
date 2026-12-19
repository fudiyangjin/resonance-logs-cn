<script lang="ts">
  /**
   * @file "音色" tab: the voice generation uses by default, chosen from the
   * preset and the user's own voices (clone, fine-tuned, HTTP services),
   * plus adding voices, the local model they may need, and the countdown
   * digits. Bindings can still pin a preset language or an HTTP service on
   * the feature pages.
   */
  import PencilIcon from "virtual:icons/lucide/pencil";
  import PlusIcon from "virtual:icons/lucide/plus";
  import Trash2Icon from "virtual:icons/lucide/trash-2";
  import XIcon from "virtual:icons/lucide/x";
  import {
    commands,
    type HttpProviderInput,
    type HttpProviderMeta,
  } from "$lib/bindings";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import VoiceCountdownControl from "$lib/components/voice-countdown-control.svelte";
  import { getLocale, t, type MessageKey } from "$lib/i18n/index.svelte";
  import { LOCALE_NATIVE_NAMES } from "$lib/i18n/locales";
  import {
    runVoiceOperation,
    VOICE,
    voiceErrorMessage,
  } from "$lib/stores/voice-store.svelte";
  import {
    createHttpProviderPreset,
    HTTP_PROVIDER_PRESET_IDS,
    type HttpProviderPresetId,
  } from "$lib/voice/http-provider-presets";
  import {
    addCloneDraft,
    currentDefaultVoice,
    discardCloneDraft,
    setDefaultVoice,
  } from "$lib/voice/voice-actions.svelte";
  import {
    sameVoice,
    selectableVoices,
    type VoiceOption,
  } from "$lib/voice/voice-identity";
  import { openVoiceTab } from "$lib/voice/voice-page.svelte";
  import CloneCreateForm from "./clone-create-form.svelte";
  import FinetunedActions from "./finetuned-actions.svelte";
  import HttpProviderForm from "./http-provider-form.svelte";
  import ModelInstallCard from "./model-install-card.svelte";
  import VoiceOptionRow from "./voice-option-row.svelte";
  import BptimerVoices from "./bptimer-voices.svelte";

  const HTTP_PRESET_LABELS: Record<HttpProviderPresetId, MessageKey> = {
    openaiCompatible: "voice.http.preset.openaiCompatible",
    googleCloud: "voice.http.preset.googleCloud",
    customGet: "voice.http.preset.customGet",
  };

  const status = $derived(VOICE.status);
  const operationActive = $derived(VOICE.operation.kind !== "idle");
  const model = $derived(status?.model ?? null);
  const modelReady = $derived(model?.kind === "ready");
  const defaultVoice = $derived(currentDefaultVoice());
  const options = $derived(
    selectableVoices({
      catalog: status?.catalog,
      fineTuned: status?.fineTunedVoice,
      cloneDraft: VOICE.cloneDraft,
      locale: getLocale(),
    }),
  );

  let adding = $state<"clone" | "http" | null>(null);
  let httpPresetId = $state<HttpProviderPresetId>("openaiCompatible");
  /** The HTTP service in the editor (`id: null` = new). */
  let editingHttp = $state<HttpProviderInput | null>(null);
  let error = $state<string | null>(null);
  let message = $state<string | null>(null);

  let confirmOpen = $state(false);
  let confirmTitle = $state("");
  let confirmDescription = $state("");
  let confirmResolve: (value: boolean) => void = () => {};

  function askConfirm(title: string, description: string): Promise<boolean> {
    confirmTitle = title;
    confirmDescription = description;
    confirmOpen = true;
    return new Promise((resolve) => {
      confirmResolve = resolve;
    });
  }

  function needsModel(option: VoiceOption): boolean {
    return option.voice.kind !== "http";
  }

  function titleOf(option: VoiceOption): string {
    if ("profile" in option) return option.profile.name;
    if ("draft" in option) return option.draft.name;
    if ("state" in option) return option.state.voice.displayName;
    if ("provider" in option) return option.provider.name;
    return t("voice.voices.preset.title");
  }

  function endpointOf(provider: HttpProviderMeta): string {
    try {
      return `${provider.request.method.toUpperCase()} ${new URL(provider.request.url).host}`;
    } catch {
      return provider.request.url;
    }
  }

  function subtitleOf(option: VoiceOption): string {
    if ("profile" in option) return t("voice.voices.clone.subtitle");
    if ("draft" in option) return t("voice.voices.clone.draftSubtitle");
    if ("state" in option) {
      return t("voice.voices.fineTuned.subtitle", {
        speaker: option.state.voice.speakerName,
      });
    }
    if ("provider" in option) {
      return t("voice.voices.http.subtitle", {
        endpoint: endpointOf(option.provider),
      });
    }
    return t("voice.voices.preset.subtitle", {
      language: LOCALE_NATIVE_NAMES[getLocale()],
    });
  }

  function badgeOf(
    option: VoiceOption,
  ): { text: string; tone: "muted" | "warning" | "danger" } | null {
    if ("state" in option && option.state.kind !== "ready") {
      return {
        text:
          option.state.kind === "missing"
            ? t("voice.model.finetuned.missing")
            : t("voice.model.finetuned.modified"),
        tone: "danger",
      };
    }
    if (needsModel(option) && !modelReady) {
      return { text: t("voice.voices.badge.needsModel"), tone: "warning" };
    }
    if ("draft" in option) {
      return { text: t("voice.voices.badge.notGenerated"), tone: "muted" };
    }
    return null;
  }

  async function deleteProfile(id: string, name: string) {
    if (
      !(await askConfirm(
        t("voice.voices.clone.delete"),
        t("voice.voices.clone.deleteConfirm", { name }),
      ))
    ) {
      return;
    }
    error = null;
    const res = await runVoiceOperation({ kind: "updatingCatalog" }, () =>
      commands.voiceDeleteProfile(id),
    );
    if (res.status === "error") error = voiceErrorMessage(res.error);
  }

  async function deleteProvider(provider: HttpProviderMeta) {
    if (
      !(await askConfirm(
        t("voice.http.deleteConfirm.title"),
        t("voice.http.deleteConfirm.description", { name: provider.name }),
      ))
    ) {
      return;
    }
    error = null;
    const res = await runVoiceOperation({ kind: "updatingCatalog" }, () =>
      commands.voiceDeleteHttpProvider(provider.id),
    );
    if (res.status === "error") error = voiceErrorMessage(res.error);
    else if (editingHttp?.id === provider.id) editingHttp = null;
  }

  function startEditProvider(provider: HttpProviderMeta) {
    adding = null;
    editingHttp = {
      id: provider.id,
      name: provider.name,
      request: provider.request,
      secret: provider.secret,
      maxConcurrency: provider.maxConcurrency,
    };
  }

  function openAdd(kind: "clone" | "http") {
    editingHttp = null;
    adding = adding === kind ? null : kind;
  }
</script>

<div class="space-y-5">
  {#if error}
    <div
      class="border-destructive/40 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-xs"
    >
      {error}
    </div>
  {/if}

  <section class="border-border/60 bg-card/60 space-y-4 rounded-xl border p-5">
    <div class="space-y-1">
      <h2 class="text-foreground text-base font-semibold">
        {t("voice.voices.title")}
      </h2>
      <p class="text-muted-foreground text-xs">
        {t("voice.voices.description")}
      </p>
    </div>

    <div
      class="space-y-2"
      role="radiogroup"
      aria-label={t("voice.voices.title")}
    >
      <BptimerVoices />
      {#each options as option (option.key)}
        <VoiceOptionRow
          title={titleOf(option)}
          subtitle={subtitleOf(option)}
          badge={badgeOf(option)}
          selected={sameVoice(option.voice, defaultVoice)}
          disabled={operationActive}
          onselect={() => setDefaultVoice(option.voice)}
        >
          {#snippet actions()}
            {#if "profile" in option}
              <button
                type="button"
                class="border-border/60 text-destructive hover:bg-destructive/10 rounded border px-2 py-1 text-xs disabled:opacity-50"
                title={t("voice.voices.clone.delete")}
                disabled={operationActive}
                onclick={() =>
                  deleteProfile(option.profile.id, option.profile.name)}
              >
                <Trash2Icon class="h-3.5 w-3.5" />
              </button>
            {:else if "draft" in option}
              <button
                type="button"
                class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs disabled:opacity-50"
                title={t("voice.voices.clone.discard")}
                disabled={operationActive}
                onclick={discardCloneDraft}
              >
                <XIcon class="h-3.5 w-3.5" />
              </button>
            {:else if "state" in option}
              <FinetunedActions
                variant="manage"
                onfeedback={(feedback) => {
                  if (feedback.error !== undefined) error = feedback.error;
                  message = feedback.message ?? null;
                }}
              />
            {:else if "provider" in option}
              <button
                type="button"
                class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs disabled:opacity-50"
                title={t("voice.http.edit")}
                disabled={operationActive}
                onclick={() => startEditProvider(option.provider)}
              >
                <PencilIcon class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                class="border-border/60 text-destructive hover:bg-destructive/10 rounded border px-2 py-1 text-xs disabled:opacity-50"
                title={t("voice.http.delete")}
                disabled={operationActive}
                onclick={() => deleteProvider(option.provider)}
              >
                <Trash2Icon class="h-3.5 w-3.5" />
              </button>
            {/if}
          {/snippet}
        </VoiceOptionRow>
      {/each}
    </div>

    {#if message}
      <p class="text-xs text-emerald-500">{message}</p>
    {/if}

    <div class="flex flex-wrap gap-2">
      <button
        type="button"
        class="border-border/60 hover:bg-muted/40 flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm disabled:opacity-50"
        aria-expanded={adding === "clone"}
        disabled={operationActive}
        onclick={() => openAdd("clone")}
      >
        <PlusIcon class="h-4 w-4" />
        {t("voice.voices.addClone")}
      </button>
      <button
        type="button"
        class="border-border/60 hover:bg-muted/40 flex items-center gap-1.5 rounded border px-3 py-1.5 text-sm disabled:opacity-50"
        aria-expanded={adding === "http"}
        disabled={operationActive}
        onclick={() => openAdd("http")}
      >
        <PlusIcon class="h-4 w-4" />
        {t("voice.voices.addHttp")}
      </button>
      {#if status?.fineTunedVoice.kind === "notConfigured"}
        <FinetunedActions
          variant="import"
          onfeedback={(feedback) => {
            if (feedback.error !== undefined) error = feedback.error;
            message = feedback.message ?? null;
          }}
        />
      {/if}
    </div>

    {#if adding === "clone"}
      <CloneCreateForm
        onadd={(draft) => {
          addCloneDraft(draft);
          adding = null;
        }}
        oncancel={() => (adding = null)}
      />
    {:else if adding === "http"}
      <div
        class="border-border/60 bg-background/50 space-y-2 rounded-lg border p-3"
      >
        <p class="text-muted-foreground text-xs">
          {t("voice.http.description")}
        </p>
        <div class="flex flex-wrap items-center gap-2">
          <select
            class="px-3 py-2 text-sm"
            aria-label={t("voice.voices.http.template")}
            bind:value={httpPresetId}
          >
            {#each HTTP_PROVIDER_PRESET_IDS as id (id)}
              <option value={id}>{t(HTTP_PRESET_LABELS[id])}</option>
            {/each}
          </select>
          <button
            type="button"
            class="bg-primary text-primary-foreground hover:bg-primary/90 rounded px-3 py-2 text-sm font-medium"
            onclick={() => {
              editingHttp = createHttpProviderPreset(
                httpPresetId,
                t(HTTP_PRESET_LABELS[httpPresetId]),
              );
              adding = null;
            }}
          >
            {t("voice.http.add")}
          </button>
        </div>
      </div>
    {/if}

    {#if editingHttp}
      {#key editingHttp}
        <HttpProviderForm
          initial={editingHttp}
          onsaved={() => (editingHttp = null)}
          oncancel={() => (editingHttp = null)}
        />
      {/key}
    {/if}
  </section>

  {#if model && model.kind !== "ready"}
    <section
      class="border-border/60 bg-card/60 space-y-3 rounded-xl border p-5"
    >
      <div class="space-y-1">
        <h2 class="text-foreground text-base font-semibold">
          {t("voice.model.title")}
        </h2>
        {#if model.kind === "corrupt"}
          <p class="text-destructive text-xs">
            {t("voice.voices.model.corrupt", { reason: model.reason })}
            <button
              type="button"
              class="text-primary ml-1 hover:underline"
              onclick={() => openVoiceTab("advanced")}
            >
              {t("voice.voices.model.openAdvanced")}
            </button>
          </p>
        {:else}
          <p class="text-muted-foreground text-xs">
            {t("voice.voices.model.needed")}
          </p>
        {/if}
      </div>
      {#if model.kind !== "corrupt"}
        <ModelInstallCard onerror={(text) => (error = text)} />
      {/if}
    </section>
  {/if}

  <section class="border-border/60 bg-card/60 space-y-3 rounded-xl border p-5">
    <div>
      <h3 class="text-sm font-semibold">{t("voice.countdown.title")}</h3>
      <p class="text-muted-foreground mt-1 text-xs">
        {t("voice.countdown.description")}
      </p>
    </div>
    <VoiceCountdownControl />
  </section>
</div>

<ConfirmDialog
  bind:open={confirmOpen}
  title={confirmTitle}
  description={confirmDescription}
  confirmText={t("common.confirm")}
  cancelText={t("common.cancel")}
  variant="destructive"
  onconfirm={() => confirmResolve(true)}
  oncancel={() => confirmResolve(false)}
/>
