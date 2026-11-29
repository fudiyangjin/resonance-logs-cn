<script lang="ts">
  /**
   * @file Per-tier rows of one voice event that knows a fantasy tier: "tier
   * X to Y speaks …" — the auto text, custom text (which may use the tier
   * placeholder) or a library phrase, generated like the event's own
   * phrase. Tiers no row covers, and an unknown tier, keep the event's own
   * phrase.
   *
   * Rows are stored normalized (sorted, never overlapping); each row's
   * bounds only offer tiers up to its neighbours, so an edit cannot make two
   * rows overlap. Text commits on `change`, like the rest of the control.
   */
  import PlayIcon from "virtual:icons/lucide/play";
  import { t } from "$lib/i18n/index.svelte";
  import type { VoicePhraseBinding, VoiceTierRange } from "$lib/settings-store";
  import { VOICE } from "$lib/stores/voice-store.svelte";
  import { blurOnEnter } from "$lib/utils.svelte";
  import { tierPlan, type BindingPhraseInput } from "$lib/voice/phrase-key";
  import { previewPhraseBinding } from "$lib/voice/preview.svelte";
  import {
    nextTierRange,
    normalizeTierRanges,
    TIER_LEVELS,
    tierSpanOf,
  } from "$lib/voice/tier-ranges";
  import {
    updateSubjectEvent,
    type VoiceBindingEventDef,
    type VoiceBindingSubject,
  } from "$lib/voice-binding-subject.svelte.js";
  import VoiceGenerationRow from "./voice-generation-row.svelte";

  interface Props {
    subject: VoiceBindingSubject;
    event: VoiceBindingEventDef;
    /** The event's own phrase plan input (rows included). */
    input: BindingPhraseInput;
  }

  let { subject, event, input }: Props = $props();

  type GeneratedPhrase = Exclude<VoicePhraseBinding, { source: "phrase" }>;

  const phrases = $derived(VOICE.status?.catalog.phrases ?? []);
  const plan = $derived(tierPlan(input));
  const ranges = $derived(plan.rows.map((row) => row.range));
  const next = $derived(nextTierRange(ranges));

  let previewingRow = $state<number | null>(null);

  function tiersBetween(min: number, max: number): number[] {
    return TIER_LEVELS.filter((tier) => min <= tier && tier <= max);
  }

  function write(rows: VoiceTierRange[]) {
    const tierRanges = normalizeTierRanges(rows);
    updateSubjectEvent(subject, event.eventKind, {
      tierRanges: tierRanges.length > 0 ? tierRanges : undefined,
    });
  }

  function update(index: number, patch: Partial<VoiceTierRange>) {
    write(
      ranges.map((range, at) =>
        at === index ? { ...range, ...patch } : range,
      ),
    );
  }

  function add() {
    if (!next) return;
    write([...ranges, { ...next, phrase: { source: "custom", text: "" } }]);
  }

  function setSource(index: number, source: VoicePhraseBinding["source"]) {
    update(index, {
      phrase:
        source === "custom"
          ? { source: "custom", text: "" }
          : source === "phrase"
            ? { source: "phrase", phraseId: phrases[0]?.id ?? "" }
            : { source: "auto" },
    });
  }

  async function preview(index: number) {
    previewingRow = index;
    try {
      await previewPhraseBinding(input, index);
    } finally {
      previewingRow = null;
    }
  }
</script>

<div class="space-y-1.5">
  {#each plan.rows as row, index (row.range.fromTier)}
    {@const range = row.range}
    {@const span = tierSpanOf(ranges, index)}
    <div class="border-border/40 bg-muted/20 space-y-1.5 rounded border p-2">
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <select
          class="border-border/60 bg-muted/30 text-foreground rounded border px-1.5 py-1 text-xs"
          aria-label={t("voice.binding.tierRanges.from")}
          value={range.fromTier}
          onchange={(ev) =>
            update(index, { fromTier: Number(ev.currentTarget.value) })}
        >
          {#each tiersBetween(span.min, range.toTier) as tier (tier)}
            <option value={tier}
              >{t("voice.binding.tierRanges.tier", { tier })}</option
            >
          {/each}
        </select>
        <span class="text-muted-foreground"
          >{t("voice.binding.tierRanges.to")}</span
        >
        <select
          class="border-border/60 bg-muted/30 text-foreground rounded border px-1.5 py-1 text-xs"
          aria-label={t("voice.binding.tierRanges.until")}
          value={range.toTier}
          onchange={(ev) =>
            update(index, { toTier: Number(ev.currentTarget.value) })}
        >
          {#each tiersBetween(range.fromTier, span.max) as tier (tier)}
            <option value={tier}
              >{t("voice.binding.tierRanges.tier", { tier })}</option
            >
          {/each}
        </select>
        <select
          class="border-border/60 bg-muted/30 text-foreground rounded border px-1.5 py-1 text-xs"
          value={range.phrase.source}
          onchange={(ev) =>
            setSource(
              index,
              ev.currentTarget.value as VoicePhraseBinding["source"],
            )}
        >
          <option value="auto">{t("voice.binding.source.auto")}</option>
          <option value="custom">{t("voice.binding.source.custom")}</option>
          <option value="phrase">{t("voice.binding.source.phrase")}</option>
        </select>
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 ml-auto flex items-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-50"
          disabled={previewingRow !== null}
          onclick={() => preview(index)}
        >
          <PlayIcon class="h-3 w-3" />
          {t("voice.binding.tryPlay")}
        </button>
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs"
          onclick={() => write(ranges.filter((_, at) => at !== index))}
          >{t("voice.binding.tierRanges.remove")}</button
        >
      </div>
      {#if range.phrase.source === "auto"}
        <div class="text-muted-foreground text-xs">
          {t("voice.binding.autoPreview", { text: input.autoText })}
        </div>
        <VoiceGenerationRow
          binding={range.phrase}
          phrases={row.phrases}
          language={event.language ?? "zhCn"}
          busy={previewingRow !== null}
          onchange={(next: GeneratedPhrase) => update(index, { phrase: next })}
        />
      {:else if range.phrase.source === "custom"}
        {@const phrase = range.phrase}
        <input
          class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground w-full rounded border px-2 py-1 text-xs"
          placeholder={t("voice.binding.tierRanges.textPlaceholder")}
          value={phrase.text}
          {@attach blurOnEnter}
          onchange={(ev) =>
            update(index, {
              phrase: { ...phrase, text: ev.currentTarget.value },
            })}
        />
        <VoiceGenerationRow
          binding={phrase}
          phrases={row.phrases}
          language={event.language ?? "zhCn"}
          busy={previewingRow !== null}
          onchange={(next: GeneratedPhrase) => update(index, { phrase: next })}
        />
      {:else}
        <select
          class="border-border/60 bg-muted/30 text-foreground w-full rounded border px-2 py-1 text-xs"
          value={range.phrase.phraseId}
          onchange={(ev) =>
            update(index, {
              phrase: { source: "phrase", phraseId: ev.currentTarget.value },
            })}
        >
          <option value="">{t("voice.binding.pickPhrase")}</option>
          {#each phrases as option (option.id)}
            <option value={option.id}>{option.name}</option>
          {/each}
        </select>
      {/if}
    </div>
  {/each}
  <div class="flex flex-wrap items-center gap-2">
    <button
      type="button"
      class="border-border/60 hover:bg-muted/40 rounded border px-2 py-1 text-xs disabled:opacity-50"
      disabled={next === null}
      onclick={add}>{t("voice.binding.tierRanges.add")}</button
    >
    <p class="text-muted-foreground text-[11px]">
      {t("voice.binding.tierRanges.hint")}
    </p>
  </div>
</div>
