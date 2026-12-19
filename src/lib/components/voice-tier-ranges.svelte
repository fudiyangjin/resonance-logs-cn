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
  import { t } from "$lib/i18n/index.svelte";
  import type { VoicePhraseBinding, VoiceTierRange } from "$lib/settings-store";
  import { VOICE } from "$lib/stores/voice-store.svelte";
  import { switchPhraseSource } from "$lib/voice/generation-source";
  import {
    normalizeBinding,
    type BindingPhraseInput,
    type TierPlan,
  } from "$lib/voice/phrase-key";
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
    plan: TierPlan;
  }

  let { subject, event, input, plan }: Props = $props();

  const ranges = $derived(plan.rows.map((row) => row.range));
  const next = $derived(nextTierRange(ranges));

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
</script>

<div class="space-y-1.5">
  {#each plan.rows as row, index (row.range.fromTier)}
    {@const range = row.range}
    {@const binding = normalizeBinding(range.phrase)}
    {@const span = tierSpanOf(ranges, index)}
    <div class="border-border/40 bg-muted/20 space-y-1.5 rounded border p-2">
      <div class="flex flex-wrap items-center gap-2 text-xs">
        <select
          class="px-1.5 py-1 text-xs"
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
          class="px-1.5 py-1 text-xs"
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
          class="px-1.5 py-1 text-xs"
          aria-label={t("voice.bindings.column.source")}
          value={binding.source}
          onchange={(ev) =>
            update(index, {
              phrase: switchPhraseSource(
                binding,
                ev.currentTarget.value as VoicePhraseBinding["source"],
                VOICE.status?.catalog.phrases[0]?.id ?? "",
              ),
            })}
        >
          <option value="auto">{t("voice.binding.source.auto")}</option>
          <option value="custom">{t("voice.binding.source.custom")}</option>
          <option value="phrase">{t("voice.binding.source.phrase")}</option>
        </select>
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 ml-auto rounded border px-2 py-1 text-xs"
          onclick={() => write(ranges.filter((_, at) => at !== index))}
          >{t("voice.binding.tierRanges.remove")}</button
        >
      </div>
      <VoiceGenerationRow
        {binding}
        phrases={row.phrases}
        language={input.language}
        usesNameFallback={event.usesNameFallback}
        placeholder={t("voice.binding.tierRanges.textPlaceholder")}
        onpreview={() => previewPhraseBinding(input, index)}
        onchange={(phrase) => update(index, { phrase })}
      />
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
