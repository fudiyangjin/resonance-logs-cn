<script lang="ts">
  /**
   * @file "播报" tab: playback settings, then every voice binding configured
   * on the feature pages with the voice its audio is in, and the two ways
   * to bring that audio up to date (generate what's missing, regenerate
   * audio made with a voice other than the one now in use).
   */
  import PlayIcon from "virtual:icons/lucide/play";
  import RefreshCwIcon from "virtual:icons/lucide/refresh-cw";
  import SparklesIcon from "virtual:icons/lucide/sparkles";
  import { commands } from "$lib/bindings";
  import VoiceLanguageSelect from "$lib/components/voice-language-select.svelte";
  import { getLocale, t, type MessageKey } from "$lib/i18n/index.svelte";
  import {
    SETTINGS,
    VOICE_PRIORITY_TIERS,
    type VoicePhraseBinding,
    type VoiceQueuePolicySetting,
  } from "$lib/settings-store";
  import { VOICE, voiceErrorMessage } from "$lib/stores/voice-store.svelte";
  import {
    listVoiceBindingOverview,
    overviewGroups,
    type VoiceBindingOverviewEntry,
  } from "$lib/voice/overview";
  import {
    isCloudProvider,
    mergeCloudNotice,
    type CloudNotice,
  } from "$lib/voice/generation-source";
  import { voiceLanguageForLocale } from "$lib/voice/phrase-key";
  import { currentFallback, currentPhraseIndex } from "$lib/voice/sync.svelte";
  import { buildVoiceBindingView } from "$lib/voice/view";
  import {
    currentDefaultVoice,
    currentVoiceLookup,
    defaultVoiceLabel,
    describeOutcome,
    generateTargets,
    languageLabel,
  } from "$lib/voice/voice-actions.svelte";
  import {
    entryVoiceState,
    expectedVoice,
    mergeVoiceStates,
    voiceMismatch,
    type EntryVoiceState,
    type VoiceIdentity,
  } from "$lib/voice/voice-identity";
  import { openRoute, openVoiceTab } from "$lib/voice/voice-page.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";

  import { PRIORITY_LABEL_KEYS } from "$lib/voice/priority-labels";

  const voice = $derived(SETTINGS.voice.state);
  const operationActive = $derived(VOICE.operation.kind !== "idle");

  const QUEUE_POLICIES: {
    value: VoiceQueuePolicySetting;
    labelKey: MessageKey;
  }[] = [
    { value: "dropLowPriority", labelKey: "voice.overview.queue.drop" },
    {
      value: "interruptForHigherPriority",
      labelKey: "voice.overview.queue.interrupt",
    },
  ];

  const TEXT_SOURCE_KEYS: Record<VoicePhraseBinding["source"], MessageKey> = {
    auto: "voice.binding.source.auto",
    custom: "voice.binding.source.custom",
    phrase: "voice.binding.source.phrase",
  };

  type Filter = "all" | "pending" | "mismatched";
  let filter = $state<Filter>("all");
  let message = $state<string | null>(null);
  let previewingId = $state<string | null>(null);

  const lookup = $derived(currentVoiceLookup());
  const defaultVoice = $derived(currentDefaultVoice());

  type Row = {
    entry: VoiceBindingOverviewEntry;
    /** The voice the first part in another voice should be in. */
    expected: VoiceIdentity | null;
    state: EntryVoiceState;
    ready: boolean;
    canGenerateMissing: boolean;
    statusKey: MessageKey;
    languages: string;
  };

  const { rows, batchNotice } = $derived.by(
    (): { rows: Row[]; batchNotice: CloudNotice | undefined } => {
      let batchNotice: CloudNotice | undefined;
      const rows: Row[] = listVoiceBindingOverview(
        buildVoiceBindingView(),
        currentPhraseIndex(),
      ).map((entry) => {
        // The base phrase and each per-tier row may be in a voice of
        // their own, so each part is judged against its own voice.
        let canGenerateMissing = false;
        let statusKey: MessageKey = entry.bundledFallback
          ? "voice.binding.bundledPending"
          : "voice.binding.waiting";
        const languages: string[] = [];
        const parts = entry.parts.map((part) => {
          const expected: VoiceIdentity | null = entry.bundledFallback
            ? { kind: "bundled" }
            : expectedVoice(part.binding, defaultVoice, part.language);
          const label = languageLabel(part.language);
          const missingReference =
            part.binding.source === "phrase" &&
            !lookup.phrase(part.binding.phraseId.trim());
          if (missingReference) statusKey = "voice.binding.missingPhrase";
          else if (!languages.includes(label)) languages.push(label);
          if (part.phrases.some((phrase) => currentFallback(phrase.name))) {
            statusKey = "voice.binding.usingFallback";
          }
          const state = entryVoiceState({
            phraseIds: part.phraseIds,
            expectedCount:
              part.binding.source === "phrase"
                ? 1
                : Math.max(1, part.phrases.length),
            bundledFallback: entry.bundledFallback,
            expected,
            activeVoiceOf: lookup.activeVoiceOf,
          });
          const hasTarget =
            !entry.bundledFallback &&
            (part.binding.source === "phrase"
              ? lookup.canGenerate(part.binding.phraseId.trim())
              : !!part.phrases.length);
          if (hasTarget && state.done < state.total) canGenerateMissing = true;
          const voice = expected ?? defaultVoice;
          if (
            hasTarget &&
            (state.done < state.total || state.mismatched) &&
            voice.kind === "http" &&
            isCloudProvider(voice.providerId)
          ) {
            batchNotice = mergeCloudNotice(batchNotice, voice.providerId);
          }
          return { expected, state };
        });
        const state = mergeVoiceStates(parts.map((part) => part.state));
        const expected =
          parts.find((part) => part.state.mismatched)?.expected ??
          parts[0]?.expected ??
          null;
        return {
          entry,
          expected,
          state,
          ready: state.done >= state.total,
          canGenerateMissing,
          statusKey,
          languages: languages.join(" · "),
        };
      });
      return { rows, batchNotice };
    },
  );

  const pendingRows = $derived(rows.filter((row) => !row.ready));
  const mismatchedRows = $derived(rows.filter((row) => row.state.mismatched));
  const readyCount = $derived(
    rows.filter((row) => row.ready && !row.state.mismatched).length,
  );

  const filters = $derived<{ id: Filter; count: number }[]>([
    { id: "all", count: rows.length },
    { id: "pending", count: pendingRows.length },
    { id: "mismatched", count: mismatchedRows.length },
  ]);

  const visibleRows = $derived(
    filter === "pending"
      ? pendingRows
      : filter === "mismatched"
        ? mismatchedRows
        : rows,
  );

  const groups = $derived(
    overviewGroups()
      .map((meta) => ({
        meta,
        rows: visibleRows.filter((row) => row.entry.navigateTo === meta.group),
      }))
      .filter((group) => group.rows.length > 0),
  );

  function priorityLabel(priority: number): string {
    const tier = VOICE_PRIORITY_TIERS.find(
      (candidate) => (candidate.value ?? 0) === priority,
    );
    return tier ? t(PRIORITY_LABEL_KEYS[tier.id]) : String(priority);
  }

  function textSourceLabel(entry: VoiceBindingOverviewEntry): string {
    if (entry.navigateTo === "alerts" && entry.binding.source === "auto") {
      return t("voice.binding.source.preset");
    }
    return t(TEXT_SOURCE_KEYS[entry.binding.source]);
  }

  function voiceText(state: EntryVoiceState): string {
    if (state.voice === null) return "—";
    if (state.voice === "mixed") return t("voice.voices.label.mixed");
    return lookup.label(state.voice);
  }

  async function tryPlay(entry: VoiceBindingOverviewEntry) {
    if (!entry.phraseId) return;
    previewingId = entry.id;
    try {
      const result = await commands.voiceTestTrigger(entry.phraseId);
      if (result.status === "error") message = voiceErrorMessage(result.error);
    } finally {
      previewingId = null;
    }
  }

  async function generate(target: Row[], mode: "missing" | "mismatched") {
    message = null;
    const selectedVoice = defaultVoice;
    const catalog = lookup;
    const parts = target
      .filter((row) => !row.entry.bundledFallback)
      .flatMap((row) => row.entry.parts)
      .filter((part) =>
        part.binding.source === "phrase"
          ? catalog.canGenerate(part.binding.phraseId.trim())
          : !!part.phrases.length,
      );
    const outcome = await generateTargets(
      parts,
      (phraseId, { binding, phrases }) => {
        const actual = catalog.activeVoiceOf(phraseId);
        if (mode === "missing") return actual === null;
        return (
          actual !== null &&
          voiceMismatch(
            actual,
            expectedVoice(binding, selectedVoice, phrases[0]?.language),
          )
        );
      },
      "batch",
    );
    message =
      describeOutcome(outcome) ?? t("voice.bindings.generateMissing.none");
  }
</script>

<div class="space-y-5">
  {#if VOICE.snapshotError}
    <p
      role="alert"
      class="border-destructive/40 bg-destructive/10 text-destructive rounded-lg border px-3 py-2 text-xs break-words"
    >
      {VOICE.snapshotError}
    </p>
  {/if}

  <section class="border-border/60 bg-card/60 space-y-4 rounded-xl border p-5">
    <SettingsSwitch
      label={t("voice.overview.enabled")}
      description={t("voice.overview.enabledDescription")}
      bind:checked={SETTINGS.voice.state.enabled}
    />
    <div class="grid items-end gap-4 px-3 md:grid-cols-2">
      <label class="text-muted-foreground text-xs">
        {t("voice.overview.volume", { value: Math.round(voice.volume * 100) })}
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          class="mt-2 w-full"
          value={voice.volume}
          oninput={(event) => {
            SETTINGS.voice.state.volume = Number(event.currentTarget.value);
          }}
        />
      </label>
      <label class="text-muted-foreground text-xs">
        {t("voice.overview.queuePolicy")}
        <select
          class="mt-2 w-full px-3 py-2 text-sm"
          value={voice.queuePolicy}
          onchange={(event) => {
            SETTINGS.voice.state.queuePolicy = event.currentTarget
              .value as VoiceQueuePolicySetting;
          }}
        >
          {#each QUEUE_POLICIES as policy (policy.value)}
            <option value={policy.value}>{t(policy.labelKey)}</option>
          {/each}
        </select>
      </label>
    </div>
  </section>

  <section class="border-border/60 bg-card/60 space-y-4 rounded-xl border p-5">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="text-foreground text-sm">
        {t("voice.overview.defaultVoice")}
        <span class="font-semibold">{defaultVoiceLabel()}</span>
        <button
          type="button"
          class="text-primary ml-2 text-xs hover:underline"
          onclick={() => openVoiceTab("voices")}
        >
          {t("voice.overview.changeVoice")}
        </button>
      </div>
      <div class="flex min-w-0 max-w-full flex-[0_1_19rem]">
        <VoiceLanguageSelect
          scope="global"
          value={voice.defaultLanguage}
          inherited={voiceLanguageForLocale(getLocale())}
          onchange={(language) => {
            SETTINGS.voice.state.defaultLanguage = language ?? null;
            message = null;
          }}
        />
      </div>
    </div>
    <p class="text-muted-foreground text-xs">
      {t("voice.overview.languageHint")}
    </p>
    <div
      class="border-border/50 flex flex-wrap items-center justify-between gap-3 border-t pt-3"
    >
      <p class="text-muted-foreground text-xs">
        {t("voice.overview.counts", {
          total: rows.length,
          ready: readyCount,
          pending: pendingRows.length,
          mismatched: mismatchedRows.length,
        })}
      </p>
      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="bg-primary text-primary-foreground hover:bg-primary/90 flex items-center gap-1.5 rounded px-3 py-2 text-sm font-medium disabled:opacity-50"
          disabled={operationActive ||
            !pendingRows.some((row) => row.canGenerateMissing)}
          onclick={() => generate(pendingRows, "missing")}
        >
          <SparklesIcon class="h-4 w-4" />
          {t("voice.bindings.generateMissing")}
        </button>
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 flex items-center gap-1.5 rounded border px-3 py-2 text-sm font-medium disabled:opacity-50"
          disabled={operationActive || mismatchedRows.length === 0}
          title={t("voice.overview.regenerateMismatched.hint")}
          onclick={() => generate(mismatchedRows, "mismatched")}
        >
          <RefreshCwIcon class="h-4 w-4" />
          {t("voice.overview.regenerateMismatched", {
            count: mismatchedRows.length,
          })}
        </button>
      </div>
    </div>

    {#if batchNotice}
      <p class="text-muted-foreground text-xs">
        {t(batchNotice)}
      </p>
    {/if}
    {#if message}
      <p class="text-muted-foreground text-xs break-all">{message}</p>
    {/if}
  </section>

  {#if rows.length === 0}
    <section class="border-border/60 bg-card/60 rounded-xl border p-5">
      <p class="text-muted-foreground text-sm">{t("voice.bindings.empty")}</p>
    </section>
  {:else}
    <div class="flex flex-wrap gap-2" role="radiogroup">
      {#each filters as { id, count } (id)}
        <button
          type="button"
          role="radio"
          aria-checked={filter === id}
          class="rounded-full border px-3 py-1 text-xs transition-colors {filter ===
          id
            ? 'border-primary bg-primary/10 text-primary'
            : 'border-border/60 text-muted-foreground hover:bg-muted/40'}"
          onclick={() => (filter = id)}
        >
          {t(`voice.overview.filter.${id}`)} ({count})
        </button>
      {/each}
    </div>

    {#each groups as group (group.meta.group)}
      <section
        class="border-border/60 bg-card/60 space-y-3 rounded-xl border p-5"
      >
        <div class="flex items-center justify-between gap-3">
          <h3 class="text-foreground text-sm font-semibold">
            {t(group.meta.titleKey)}
          </h3>
          <button
            type="button"
            class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs"
            onclick={() => openRoute(group.meta.route)}
          >
            {t(group.meta.navigateKey)}
          </button>
        </div>

        <div class="border-border/50 overflow-x-auto rounded-lg border">
          <table class="w-full text-left text-xs">
            <thead class="bg-muted/20 text-muted-foreground">
              <tr>
                <th class="px-3 py-2 font-medium"
                  >{t("voice.bindings.column.subject")}</th
                >
                <th class="px-3 py-2 font-medium"
                  >{t("voice.bindings.column.event")}</th
                >
                <th class="px-3 py-2 font-medium"
                  >{t("voice.bindings.column.source")}</th
                >
                <th class="px-3 py-2 font-medium"
                  >{t("voice.bindings.column.voice")}</th
                >
                <th class="px-3 py-2 font-medium"
                  >{t("voice.bindings.column.priority")}</th
                >
                <th class="px-3 py-2 font-medium"
                  >{t("voice.bindings.column.status")}</th
                >
                <th class="px-3 py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody class="divide-border/40 divide-y">
              {#each group.rows as row (row.entry.id)}
                {@const entry = row.entry}
                <tr class="hover:bg-muted/10">
                  <td class="text-foreground px-3 py-2 font-medium">
                    <div class="flex items-center gap-2">
                      <span>{entry.subjectLabel}</span>
                      {#if entry.monsterBuffSourceScope}
                        <span
                          class="bg-primary/10 text-primary shrink-0 rounded px-1.5 py-0.5 text-[10px] font-normal"
                        >
                          {entry.monsterBuffSourceScope === "localPlayerSource"
                            ? t(
                                "monsterMonitor.buffVoice.scope.localPlayerSource",
                              )
                            : t("monsterMonitor.buffVoice.scope.anySource")}
                        </span>
                      {/if}
                    </div>
                  </td>
                  <td class="text-muted-foreground px-3 py-2"
                    >{t(entry.eventLabelKey)}</td
                  >
                  <td class="text-muted-foreground px-3 py-2">
                    <div>{textSourceLabel(entry)}</div>
                    <div class="mt-0.5">{row.languages}</div>
                  </td>
                  <td class="px-3 py-2">
                    {#if row.state.mismatched && row.expected}
                      <span
                        class="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-500"
                        title={t("voice.voices.mismatchHint", {
                          voice: lookup.label(row.expected),
                        })}
                      >
                        {voiceText(row.state)}
                      </span>
                    {:else}
                      <span class="text-muted-foreground"
                        >{!row.state.voice && row.expected
                          ? lookup.label(row.expected)
                          : voiceText(row.state)}</span
                      >
                    {/if}
                  </td>
                  <td class="text-muted-foreground px-3 py-2"
                    >{priorityLabel(entry.priority)}</td
                  >
                  <td class="px-3 py-2">
                    {#if row.ready}
                      <span
                        class="rounded bg-emerald-500/15 px-1.5 py-0.5 text-emerald-500"
                      >
                        {t("voice.bindings.status.ready")}
                      </span>
                    {:else if row.state.done > 0}
                      <span
                        class="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-500"
                      >
                        {t("voice.bindings.status.partial", {
                          done: row.state.done,
                          total: row.state.total,
                        })}
                      </span>
                    {:else}
                      <span
                        class="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-500"
                      >
                        {t(row.statusKey)}
                      </span>
                    {/if}
                  </td>
                  <td class="px-3 py-2 text-right">
                    <button
                      type="button"
                      class="border-border/60 hover:bg-muted/40 inline-flex items-center gap-1 rounded border px-2 py-1 disabled:opacity-50"
                      disabled={!entry.phraseId ||
                        !row.ready ||
                        previewingId === entry.id}
                      onclick={() => tryPlay(entry)}
                    >
                      <PlayIcon class="h-3 w-3" />
                      {t("voice.bindings.tryPlay")}
                    </button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </section>
    {/each}
  {/if}
</div>
