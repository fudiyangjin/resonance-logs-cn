<script lang="ts">
  /**
   * @file "短句库" tab: the phrases audio is generated for. Phrases the
   * bindings create are hidden unless asked for; everything generates
   * with the default voice chosen on the voices tab.
   */
  import SearchIcon from "virtual:icons/lucide/search";
  import SparklesIcon from "virtual:icons/lucide/sparkles";
  import Trash2Icon from "virtual:icons/lucide/trash-2";
  import { SvelteSet } from "svelte/reactivity";
  import { commands, type VoiceLanguage } from "$lib/bindings";
  import { t } from "$lib/i18n/index.svelte";
  import {
    generationBackendPreference,
    runVoiceGeneration,
    generateCloud,
    generationBlocked,
    runVoiceOperation,
    savedGenerationSource,
    VOICE,
    voiceErrorMessage,
  } from "$lib/stores/voice-store.svelte";
  import { classifyOrphanPhrases, collectVoicePhraseRefs } from "$lib/voice/gc";
  import {
    cloudNoticeKey,
    isCloudGeneration,
  } from "$lib/voice/generation-source";
  import { parseManagedPhraseName } from "$lib/voice/phrase-key";
  import { buildVoiceGcViews } from "$lib/voice/view";
  import {
    currentDefaultVoice,
    currentVoiceLookup,
    defaultVoiceProblem,
    describeOutcome,
  } from "$lib/voice/voice-actions.svelte";
  import { openVoiceTab } from "$lib/voice/voice-page.svelte";

  import PhraseCreateForm from "./phrase-create-form.svelte";
  import { isGeneratable, phraseStatus, pickAudioFile } from "./phrase-helpers";
  import PhraseRow from "./phrase-row.svelte";

  const status = $derived(VOICE.status);
  const phrases = $derived(status?.catalog.phrases ?? []);
  const assetsById = $derived(
    new Map((status?.catalog.assets ?? []).map((asset) => [asset.id, asset])),
  );
  const operationActive = $derived(VOICE.operation.kind !== "idle");
  const lookup = $derived(currentVoiceLookup());
  const defaultVoice = $derived(currentDefaultVoice());
  /** Why the default voice can't generate right now, if it can't. */
  const source = $derived(savedGenerationSource());
  const blocked = $derived(defaultVoiceProblem());
  const cloudNotice = $derived(
    isCloudGeneration(source)
      ? t(cloudNoticeKey(source.providerId))
      : undefined,
  );

  let query = $state("");
  let showManaged = $state(true);
  let error = $state<string | null>(null);
  let message = $state<string | null>(null);
  let generatingId = $state<string | null>(null);
  const selectedIds = new SvelteSet<string>();

  const rows = $derived(
    phrases.map((phrase) => {
      const asset = phrase.activeAssetId
        ? (assetsById.get(phrase.activeAssetId) ?? null)
        : null;
      const voice = lookup.activeVoiceOf(phrase.id);
      return {
        phrase,
        asset,
        status: phraseStatus(asset),
        managed: parseManagedPhraseName(phrase.name) !== null,
        voiceLabel: voice ? lookup.label(voice) : null,
      };
    }),
  );
  const managedCount = $derived(rows.filter((row) => row.managed).length);
  const visibleRows = $derived.by(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter(
      (row) =>
        (showManaged || !row.managed) &&
        (!needle ||
          row.phrase.text.toLowerCase().includes(needle) ||
          row.phrase.name.toLowerCase().includes(needle)),
    );
  });

  // Selection only holds phrases that exist and can be generated.
  $effect(() => {
    const valid = new Set(
      rows
        .filter((row) => isGeneratable(row.status))
        .map((row) => row.phrase.id),
    );
    for (const id of selectedIds) if (!valid.has(id)) selectedIds.delete(id);
  });

  // Orphan = a phrase a binding created that no loadout profile speaks any
  // more (`$lib/voice/gc`). Hand-made phrases and imported audio never are.
  const orphanPhrases = $derived(
    classifyOrphanPhrases(
      phrases,
      status?.catalog.assets ?? [],
      collectVoicePhraseRefs(buildVoiceGcViews()),
    ),
  );
  let gcConfirmOpen = $state(false);
  let gcRunning = $state(false);

  async function generate(
    phraseIds: string[],
    priority: "interactive" | "batch" = "batch",
  ) {
    if (!source || phraseIds.length === 0) return;
    error = null;
    message = null;
    if (isCloudGeneration(source)) {
      const names = new Map(phrases.map((item) => [item.id, item.name]));
      const outcome = await generateCloud(
        phraseIds.map((id) => ({
          providerId: source.providerId,
          name: names.get(id) ?? "",
          phraseId: id,
        })),
        priority,
      );
      message = describeOutcome(outcome);
      return;
    }
    const summary = await runVoiceGeneration({
      source,
      phraseIds,
      backendPreference: generationBackendPreference(),
    });
    message = describeOutcome({
      completed: summary?.completed ?? 0,
      failed: summary?.failed ?? 0,
      skipped: 0,
      error: VOICE.generationError,
    });
  }

  async function generateOne(phraseId: string) {
    generatingId = phraseId;
    try {
      await generate([phraseId], "interactive");
    } finally {
      generatingId = null;
    }
  }

  async function saveEdit(
    id: string,
    name: string,
    text: string,
    language: VoiceLanguage,
  ): Promise<boolean> {
    error = null;
    const res = await runVoiceOperation({ kind: "updatingCatalog" }, () =>
      commands.voiceUpdatePhrase(id, name, text, language),
    );
    if (res.status === "error") error = voiceErrorMessage(res.error);
    return res.status === "ok";
  }

  async function deletePhrase(id: string) {
    error = null;
    const res = await runVoiceOperation({ kind: "updatingCatalog" }, () =>
      commands.voiceDeletePhrase(id),
    );
    if (res.status === "error") error = voiceErrorMessage(res.error);
  }

  async function importFor(phraseId: string) {
    if (operationActive) return;
    const sourcePath = await pickAudioFile();
    if (!sourcePath) return;
    error = null;
    const res = await runVoiceOperation({ kind: "updatingCatalog" }, () =>
      commands.voiceImportPhraseAudio(
        { kind: "existingPhrase", phraseId },
        sourcePath,
      ),
    );
    if (res.status === "error") error = voiceErrorMessage(res.error);
  }

  async function cleanupOrphans() {
    if (gcRunning) return;
    // Snapshot: the derived list recomputes as each delete refreshes the catalog.
    const targets = [...orphanPhrases];
    gcRunning = true;
    message = null;
    error = null;
    let removed = 0;
    let failed = 0;
    try {
      for (const phrase of targets) {
        const res = await runVoiceOperation({ kind: "updatingCatalog" }, () =>
          commands.voiceDeletePhrase(phrase.id),
        );
        if (res.status === "error") {
          failed++;
          error = voiceErrorMessage(res.error);
        } else removed++;
      }
      message =
        failed > 0
          ? t("voice.phrases.gc.failed", { count: removed, failed })
          : t("voice.phrases.gc.done", { count: removed });
    } finally {
      gcRunning = false;
      gcConfirmOpen = false;
    }
  }

  function selectVisible() {
    for (const row of visibleRows) {
      if (isGeneratable(row.status)) selectedIds.add(row.phrase.id);
    }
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
        {t("voice.phrases.title")}
      </h2>
      <p class="text-muted-foreground text-xs">
        {t("voice.phrases.description")}
      </p>
    </div>

    <PhraseCreateForm
      onfeedback={(feedback) => {
        if (feedback.error !== undefined) error = feedback.error;
        if (feedback.message !== undefined) message = feedback.message;
      }}
    />

    <div class="flex flex-wrap items-center gap-3">
      <label class="relative min-w-48 flex-1">
        <SearchIcon
          class="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          type="search"
          class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground w-full rounded border py-2 pr-3 pl-8 text-sm"
          placeholder={t("voice.phrases.search")}
          aria-label={t("voice.phrases.search")}
          bind:value={query}
        />
      </label>
      <label class="text-foreground flex items-center gap-2 text-xs">
        <input type="checkbox" bind:checked={showManaged} />
        {t("voice.phrases.showManaged", { count: managedCount })}
      </label>
      <button
        type="button"
        class="border-border/60 hover:bg-muted/40 flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs disabled:opacity-50"
        disabled={operationActive || gcRunning || orphanPhrases.length === 0}
        aria-expanded={gcConfirmOpen}
        onclick={() => (gcConfirmOpen = !gcConfirmOpen)}
      >
        <Trash2Icon class="h-3.5 w-3.5" />
        {t("voice.phrases.gc.button", { count: orphanPhrases.length })}
      </button>
    </div>

    {#if gcConfirmOpen}
      <div
        class="border-border/60 bg-background/50 space-y-2 rounded-lg border p-3 text-xs"
      >
        <p class="text-muted-foreground">
          {t("voice.phrases.gc.confirm", { count: orphanPhrases.length })}
        </p>
        <ul
          class="border-border/40 max-h-40 space-y-0.5 overflow-y-auto rounded border p-2"
        >
          {#each orphanPhrases as phrase (phrase.id)}
            <li class="text-foreground truncate" title={phrase.name}>
              {phrase.text || phrase.name}
            </li>
          {/each}
        </ul>
        <div class="flex gap-2">
          <button
            type="button"
            class="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded px-3 py-1.5 font-medium disabled:opacity-50"
            disabled={operationActive || gcRunning}
            onclick={cleanupOrphans}
          >
            {t("voice.phrases.gc.confirmAction")}
          </button>
          <button
            type="button"
            class="border-border/60 hover:bg-muted/40 rounded border px-3 py-1.5"
            disabled={gcRunning}
            onclick={() => (gcConfirmOpen = false)}
          >
            {t("voice.phrases.gc.cancel")}
          </button>
        </div>
      </div>
    {/if}

    <div
      class="border-border/60 bg-background/30 space-y-2 rounded-lg border p-3"
    >
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <span class="text-muted-foreground">
          {t("voice.phrases.generate.selectedCount", {
            count: selectedIds.size,
          })}
        </span>
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1"
          disabled={operationActive}
          onclick={selectVisible}
        >
          {t("voice.phrases.generate.selectAll")}
        </button>
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1"
          disabled={operationActive}
          onclick={() => selectedIds.clear()}
        >
          {t("voice.phrases.generate.selectNone")}
        </button>
        <button
          type="button"
          class="bg-primary text-primary-foreground hover:bg-primary/90 ml-auto flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-medium disabled:opacity-50"
          disabled={operationActive ||
            selectedIds.size === 0 ||
            blocked !== null}
          onclick={() =>
            generate(
              rows
                .filter((row) => selectedIds.has(row.phrase.id))
                .map((row) => row.phrase.id),
            )}
        >
          <SparklesIcon class="h-4 w-4" />
          {t("voice.phrases.generate.withVoice", {
            voice: lookup.label(defaultVoice),
          })}
        </button>
      </div>
      {#if cloudNotice}
        <p id="voice-phrase-cloud-notice" class="text-muted-foreground text-xs">
          {cloudNotice}
        </p>
      {:else if blocked !== null}
        <p class="text-xs text-amber-500">
          {t("voice.phrases.generate.blocked", { reason: blocked })}
          <button
            type="button"
            class="text-primary ml-1 hover:underline"
            onclick={() => openVoiceTab("voices")}
          >
            {t("voice.overview.changeVoice")}
          </button>
        </p>
      {/if}

      {#if message}
        <p class="text-muted-foreground text-xs break-all">{message}</p>
      {/if}
    </div>

    {#if visibleRows.length > 0}
      <div class="space-y-2">
        {#each visibleRows as row (row.phrase.id)}
          <PhraseRow
            phrase={row.phrase}
            status={row.status}
            asset={row.asset}
            voiceLabel={row.voiceLabel}
            managed={row.managed}
            selected={selectedIds.has(row.phrase.id)}
            locked={operationActive}
            generating={generatingId === row.phrase.id}
            generateBlocked={blocked}
            generateHint={cloudNotice}
            generationLocked={generationBlocked(source)}
            ontoggle={() => {
              if (selectedIds.has(row.phrase.id))
                selectedIds.delete(row.phrase.id);
              else selectedIds.add(row.phrase.id);
            }}
            onplay={() => void commands.voiceTestTrigger(row.phrase.id)}
            ongenerate={() => generateOne(row.phrase.id)}
            onimport={() => importFor(row.phrase.id)}
            onsave={(name, text, language) =>
              saveEdit(row.phrase.id, name, text, language)}
            ondelete={() => deletePhrase(row.phrase.id)}
          />
        {/each}
      </div>
    {:else}
      <p class="text-muted-foreground text-sm">
        {phrases.length === 0
          ? t("voice.phrases.empty")
          : t("voice.phrases.noMatch")}
      </p>
    {/if}
  </section>
</div>
