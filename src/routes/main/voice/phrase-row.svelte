<script lang="ts">
  /**
   * @file One phrase of the library: what it says, its audio's state and
   * voice, and its actions (the rarely used ones behind "⋯").
   */
  import EllipsisIcon from "virtual:icons/lucide/ellipsis";
  import PlayIcon from "virtual:icons/lucide/play";
  import RefreshCwIcon from "virtual:icons/lucide/refresh-cw";
  import type {
    VoiceAssetMeta,
    VoiceLanguage,
    VoicePhraseMeta,
  } from "$lib/bindings";
  import * as Popover from "$lib/components/ui/popover/index.js";
  import {
    languageLabel,
    VOICE_LANGUAGES,
  } from "$lib/voice/voice-actions.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { phraseTitle, type PhraseStatus } from "./phrase-helpers";

  interface Props {
    phrase: VoicePhraseMeta;
    status: PhraseStatus;
    canGenerate: boolean;
    asset: VoiceAssetMeta | null;
    /** The voice of its audio; `null` while it has none. */
    voiceLabel: string | null;
    /** Created by a binding rather than by hand. */
    managed: boolean;
    selected: boolean;
    /** Disables every action (another voice operation is running). */
    locked: boolean;
    generating: boolean;
    generationLocked: boolean;
    /** Why it can't be generated with the default voice, if it can't. */
    generateBlocked: string | null;
    generateHint: string | undefined;
    ontoggle: () => void;
    onplay: () => void;
    ongenerate: () => void;
    onimport: () => void;
    onsave: (
      name: string,
      text: string,
      language: VoiceLanguage,
    ) => Promise<boolean>;
    ondelete: () => void;
  }

  let {
    phrase,
    status,
    canGenerate,
    asset,
    voiceLabel,
    managed,
    selected,
    locked,
    generating,
    generationLocked,
    generateBlocked,
    generateHint,
    ontoggle,
    onplay,
    ongenerate,
    onimport,
    onsave,
    ondelete,
  }: Props = $props();

  let editing = $state(false);
  let editName = $state("");
  let editText = $state("");
  let editLanguage = $state<VoiceLanguage>("zhCn");
  let saving = $state(false);

  const STATUS_CLASSES: Record<PhraseStatus, string> = {
    ready: "bg-emerald-500/15 text-emerald-500",
    stale: "bg-amber-500/15 text-amber-500",
    imported: "bg-sky-500/15 text-sky-500",
    bundled: "bg-muted/50 text-muted-foreground",
    pending: "bg-muted/50 text-muted-foreground",
  };

  function startEdit() {
    editName = phrase.name;
    editText = phrase.text;
    editLanguage = phrase.language;
    editing = true;
  }

  async function save() {
    if (saving) return;
    saving = true;
    try {
      if (await onsave(editName.trim(), editText.trim(), editLanguage)) {
        editing = false;
      }
    } finally {
      saving = false;
    }
  }

  const buttonClass =
    "border-border/60 hover:bg-muted/40 flex items-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-50";
  const menuItemClass =
    "hover:bg-muted w-full rounded px-2 py-1.5 text-left text-sm disabled:opacity-50";
</script>

<div
  class="border-border/60 bg-background/50 flex items-center gap-2 rounded-lg border p-3"
>
  <input
    type="checkbox"
    aria-label={phraseTitle(phrase)}
    checked={selected}
    disabled={locked || !canGenerate}
    title={canGenerate
      ? undefined
      : t(
          status === "imported"
            ? "voice.phrases.import.notGeneratable"
            : "voice.voices.label.bundled",
        )}
    onchange={ontoggle}
  />

  {#if editing}
    <input
      class="border-border/60 bg-muted/30 text-foreground w-32 rounded border px-2 py-1 text-sm"
      aria-label={t("voice.phrases.namePlaceholder")}
      bind:value={editName}
    />
    <input
      class="border-border/60 bg-muted/30 text-foreground min-w-0 flex-1 rounded border px-2 py-1 text-sm"
      aria-label={t("voice.phrases.textPlaceholder")}
      bind:value={editText}
    />
    <select
      class="px-2 py-1 text-sm"
      aria-label={t("voice.phrases.language")}
      bind:value={editLanguage}
    >
      {#each VOICE_LANGUAGES as lang (lang.value)}
        <option value={lang.value}>{t(lang.labelKey)}</option>
      {/each}
    </select>
    <button
      type="button"
      class={buttonClass}
      disabled={locked || saving}
      onclick={save}
    >
      {t("voice.phrases.save")}
    </button>
    <button type="button" class={buttonClass} onclick={() => (editing = false)}>
      {t("voice.phrases.cancelEdit")}
    </button>
  {:else}
    <div class="min-w-0 flex-1">
      <div
        class="text-foreground flex items-center gap-1.5 text-sm font-medium"
      >
        <span class="truncate" title={phrase.text}>{phraseTitle(phrase)}</span>
        <span
          class="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-normal {STATUS_CLASSES[
            status
          ]}"
          title={status === "imported" && asset?.source.kind === "imported"
            ? asset.source.originalFileName
            : undefined}
        >
          {status === "bundled"
            ? t("voice.voices.label.bundled")
            : t(`voice.phrases.status.${status}`)}
          {#if asset && (status === "ready" || status === "imported")}
            · {asset.durationSec.toFixed(1)}s
          {/if}
        </span>
      </div>
      <div class="text-muted-foreground truncate text-xs">
        {languageLabel(phrase.language)}
        {#if voiceLabel && status !== "bundled"}· {voiceLabel}{/if}
        {#if !managed && phrase.text.trim()}· {phrase.name}{/if}
      </div>
    </div>

    {#if status !== "pending"}
      <button type="button" class={buttonClass} onclick={onplay}>
        <PlayIcon class="h-3.5 w-3.5" />
        {t("voice.phrases.tryPlay")}
      </button>
    {/if}

    {#if canGenerate}
      <button
        type="button"
        class={buttonClass}
        disabled={generationLocked || generating || generateBlocked !== null}
        title={generateBlocked ?? generateHint}
        aria-describedby={generateHint
          ? "voice-phrase-cloud-notice"
          : undefined}
        onclick={ongenerate}
      >
        <RefreshCwIcon class="h-3.5 w-3.5 {generating ? 'animate-spin' : ''}" />
        {status === "pending"
          ? t("voice.phrases.generateOne")
          : t("voice.phrases.regenerateOne")}
      </button>
    {/if}

    <Popover.Root>
      <Popover.Trigger
        class="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-7 w-7 items-center justify-center rounded-md disabled:opacity-50"
        aria-label={t("voice.phrases.more")}
        disabled={locked}
      >
        <EllipsisIcon class="h-4 w-4" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Content class="w-44 p-1" align="end">
        <Popover.Close
          class={menuItemClass}
          title={t("voice.phrases.import.rowHint")}
          onclick={onimport}
        >
          {t("voice.phrases.import.rowButton")}
        </Popover.Close>
        <Popover.Close class={menuItemClass} onclick={startEdit}>
          {t("voice.phrases.edit")}
        </Popover.Close>
        <div class="bg-border/60 my-1 h-px" role="separator"></div>
        <Popover.Close
          class="text-destructive hover:bg-destructive/10 w-full rounded px-2 py-1.5 text-left text-sm"
          onclick={ondelete}
        >
          {t("common.delete")}
        </Popover.Close>
      </Popover.Content>
    </Popover.Root>
  {/if}
</div>
