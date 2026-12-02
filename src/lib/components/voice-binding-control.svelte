<script lang="ts">
  /**
   * @file Inline voice-binding control: one collapsible block per subject
   * (a monitored buff / counter slot / boss DBM mechanic), each with
   * a row per configurable event (enabled toggle, phrase source picker,
   * for expiring events the "seconds before" with its two timing switches
   * (finish by then / count down), and a preview button).
   * Generated text (auto or custom) also gets a voice picker and a
   * generate button; an alert's auto line is a bundled recording and
   * gets neither. An event that knows a fantasy tier also gets per-tier
   * rows (`voice-tier-ranges.svelte`).
   *
   * Self-contained: reads and writes settings directly via
   * `voice-binding-subject.svelte.ts` based on `subject`, so parent pages
   * only need to pass which subject this instance represents.
   *
   * Typed fields commit on `change` (blur / Enter), never per keystroke:
   * managed phrases are named by their text, so every intermediate text
   * would otherwise land in the phrase library as a phrase of its own.
   */
  import PlayIcon from "virtual:icons/lucide/play";
  import { t } from "$lib/i18n/index.svelte";
  import {
    resolveVoicePriority,
    VOICE_PRIORITY_TIERS,
    type VoicePhraseBinding,
  } from "$lib/settings-store";
  import { VOICE } from "$lib/stores/voice-store.svelte";
  import { blurOnEnter } from "$lib/utils.svelte";
  import { tierPlan, type BindingPhraseInput } from "$lib/voice/phrase-key";
  import { previewPhraseBinding } from "$lib/voice/preview.svelte";
  import { PRIORITY_LABEL_KEYS } from "$lib/voice/priority-labels";
  import type { VoiceEventConfigAny } from "$lib/voice/subject-types";
  import {
    subjectEvents,
    updateSubjectEvent,
    type VoiceBindingEventDef,
    type VoiceBindingSubject,
  } from "$lib/voice-binding-subject.svelte.js";
  import VoiceGenerationRow from "./voice-generation-row.svelte";
  import VoiceTierRanges from "./voice-tier-ranges.svelte";

  let { subject }: { subject: VoiceBindingSubject } = $props();

  const events = $derived(subjectEvents(subject));
  const phrases = $derived(VOICE.status?.catalog.phrases ?? []);

  let previewingKey = $state<string | null>(null);

  /** What the event's phrases are planned from: the one source of names. */
  function phraseInput(
    event: VoiceBindingEventDef,
    config: VoiceEventConfigAny | undefined,
    binding: VoicePhraseBinding,
    autoText: string,
  ): BindingPhraseInput {
    return {
      ruleKey: event.key,
      phrase: binding,
      autoText,
      language: event.language ?? "zhCn",
      supportsTier: event.supportsTier,
      tierRanges: config?.tierRanges,
      fixedName: event.fixedPhraseName,
    };
  }

  async function tryPlay(
    event: VoiceBindingEventDef,
    input: BindingPhraseInput,
  ) {
    previewingKey = event.key;
    try {
      await previewPhraseBinding(input);
    } finally {
      previewingKey = null;
    }
  }

  function setSource(
    event: VoiceBindingEventDef,
    binding: VoicePhraseBinding,
    source: VoicePhraseBinding["source"],
  ) {
    // The pinned voice doesn't depend on where the text comes from, except
    // for an alert's auto line, which is a bundled recording.
    const pinned =
      binding.source === "phrase" ||
      (source === "auto" && event.fixedPhraseName)
        ? undefined
        : binding.generationSource;
    const voice = pinned ? { generationSource: pinned } : {};
    const phrase: VoicePhraseBinding =
      source === "custom"
        ? { source: "custom", text: "", ...voice }
        : source === "phrase"
          ? { source: "phrase", phraseId: phrases[0]?.id ?? "" }
          : { source: "auto", ...voice };
    updateSubjectEvent(subject, event.eventKind, { phrase });
  }
</script>

<div class="space-y-2">
  {#each events as event (event.key)}
    {@const config = event.config}
    {@const enabled = config?.enabled ?? false}
    {@const binding = config?.phrase ?? { source: "auto" }}
    {@const priority = config?.priority}
    {@const hasKnownPriority = VOICE_PRIORITY_TIERS.some(
      (tier) => tier.value === priority,
    )}
    {@const expiringConfig =
      event.expiring && config && "secondsBefore" in config ? config : null}
    {@const seconds = expiringConfig?.secondsBefore ?? 5}
    {@const autoText = event.autoText(seconds)}
    {@const input = phraseInput(event, config, binding, autoText)}
    {@const basePhrases = tierPlan(input).base}
    {@const autoSourceLabelKey =
      event.autoSourceLabelKey ?? "voice.binding.source.auto"}
    <div class="border-border/50 bg-muted/10 space-y-2 rounded border p-2.5">
      <div class="flex flex-wrap items-center gap-2">
        <label class="flex items-center gap-1.5 text-xs font-medium">
          <input
            type="checkbox"
            checked={enabled}
            onchange={(ev) =>
              updateSubjectEvent(subject, event.eventKind, {
                enabled: (ev.currentTarget as HTMLInputElement).checked,
                phrase: binding,
              })}
          />
          {t(event.labelKey)}
        </label>

        {#if enabled}
          <select
            class="px-1.5 py-1 text-xs"
            value={binding.source}
            onchange={(ev) =>
              setSource(
                event,
                binding,
                (ev.currentTarget as HTMLSelectElement)
                  .value as VoicePhraseBinding["source"],
              )}
          >
            <option value="auto">{t(autoSourceLabelKey)}</option>
            <option value="custom">{t("voice.binding.source.custom")}</option>
            <option value="phrase">{t("voice.binding.source.phrase")}</option>
          </select>

          <label class="flex items-center gap-1 text-xs text-muted-foreground">
            <span>{t("voice.binding.priority")}</span>
            <select
              class="px-1.5 py-1 text-xs"
              value={priority ?? ""}
              onchange={(ev) => {
                const value = (ev.currentTarget as HTMLSelectElement).value;
                updateSubjectEvent(subject, event.eventKind, {
                  priority:
                    value === ""
                      ? undefined
                      : resolveVoicePriority(Number(value)),
                });
              }}
            >
              {#if priority !== undefined && !hasKnownPriority}
                <option value={priority}>{priority}</option>
              {/if}
              {#each VOICE_PRIORITY_TIERS as tier (tier.id)}
                <option value={tier.value ?? ""}>
                  {t(PRIORITY_LABEL_KEYS[tier.id])}
                </option>
              {/each}
            </select>
          </label>

          {#if subject.kind === "buff" && event.eventKind === "gained"}
            {@const minimumStacks = config?.minimumBuffStacks}
            {@const label = t("voice.binding.minimumBuffStacks", {
              stacks: "x",
            })}
            {@const [beforeStacks, afterStacks] = t(
              "voice.binding.minimumBuffStacks",
              { stacks: "{stacks}" },
            ).split("{stacks}")}
            <div class="text-muted-foreground flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                aria-label={label}
                checked={minimumStacks !== undefined}
                onchange={(ev) =>
                  updateSubjectEvent(subject, event.eventKind, {
                    minimumBuffStacks: ev.currentTarget.checked ? 1 : undefined,
                  })}
              />
              {#if beforeStacks}<span aria-hidden="true">{beforeStacks}</span
                >{/if}
              <input
                type="number"
                min="1"
                max="2147483647"
                step="1"
                aria-label={label}
                class="border-border/60 bg-muted/30 text-foreground w-20 rounded border px-1.5 py-1 text-center text-xs"
                placeholder="x"
                disabled={minimumStacks === undefined}
                value={minimumStacks}
                {@attach blurOnEnter}
                onchange={(ev) => {
                  const input = ev.currentTarget;
                  const next = Math.min(
                    2147483647,
                    Math.max(1, Math.trunc(input.valueAsNumber) || 1),
                  );
                  input.value = String(next);
                  updateSubjectEvent(subject, event.eventKind, {
                    minimumBuffStacks: next,
                  });
                }}
              />
              {#if afterStacks}<span aria-hidden="true">{afterStacks}</span
                >{/if}
            </div>
          {/if}

          {#if subject.kind === "monsterSkill" && event.eventKind === "onCast"}
            {@const delay = event.config?.castDelaySeconds}
            {@const [beforeDelay, afterDelay] = t(
              "monsterMonitor.monsterSkill.voice.delay",
              { seconds: "{seconds}" },
            ).split("{seconds}")}
            <div class="text-muted-foreground flex items-center gap-1 text-xs">
              <input
                type="checkbox"
                aria-label={t("monsterMonitor.monsterSkill.voice.delay", {
                  seconds: "x",
                })}
                checked={delay !== undefined}
                onchange={(ev) =>
                  updateSubjectEvent(subject, event.eventKind, {
                    castDelaySeconds: ev.currentTarget.checked ? 1 : undefined,
                  })}
              />
              {#if beforeDelay}<span aria-hidden="true">{beforeDelay}</span
                >{/if}
              <input
                type="number"
                min="0.1"
                max="60"
                step="0.1"
                aria-label={t("monsterMonitor.monsterSkill.voice.delay", {
                  seconds: "x",
                })}
                class="border-border/60 bg-muted/30 text-foreground w-16 rounded border px-1.5 py-1 text-center text-xs"
                placeholder="x"
                disabled={delay === undefined}
                value={delay}
                {@attach blurOnEnter}
                onchange={(ev) => {
                  const input = ev.currentTarget;
                  const seconds = Math.min(
                    60,
                    Math.max(0.1, Number(input.value) || 0.1),
                  );
                  input.value = String(seconds);
                  updateSubjectEvent(subject, event.eventKind, {
                    castDelaySeconds: seconds,
                  });
                }}
              />
              {#if afterDelay}<span aria-hidden="true">{afterDelay}</span>{/if}
            </div>
            <label
              class="text-muted-foreground flex items-center gap-1 text-xs"
              title={t("monsterMonitor.monsterSkill.voice.countdownHint")}
            >
              <input
                type="checkbox"
                checked={event.config?.castCountdown ?? false}
                onchange={(ev) =>
                  updateSubjectEvent(subject, event.eventKind, {
                    castCountdown: ev.currentTarget.checked,
                  })}
              />
              {t("monsterMonitor.monsterSkill.voice.countdown")}
            </label>
          {/if}

          {#if event.expiring}
            <input
              type="number"
              min="1"
              max="120"
              class="border-border/60 bg-muted/30 text-foreground w-16 rounded border px-1.5 py-1 text-xs"
              value={seconds}
              title={t("voice.binding.secondsBefore", { seconds })}
              {@attach blurOnEnter}
              onchange={(ev) => {
                const input = ev.currentTarget as HTMLInputElement;
                const next = Math.max(1, Number(input.value) || 1);
                // A one-way `value` won't repaint a clamp onto the current value.
                input.value = String(next);
                if (next !== seconds) {
                  updateSubjectEvent(subject, event.eventKind, {
                    secondsBefore: next,
                  });
                }
              }}
            />
            <label
              class="text-muted-foreground flex items-center gap-1 text-xs"
              title={t("voice.binding.finishBefore.hint", { seconds })}
            >
              <input
                type="checkbox"
                checked={expiringConfig?.finishBefore ?? false}
                onchange={(ev) =>
                  updateSubjectEvent(subject, event.eventKind, {
                    finishBefore: ev.currentTarget.checked,
                  })}
              />
              {t("voice.binding.finishBefore")}
            </label>
            <label
              class="text-muted-foreground flex items-center gap-1 text-xs"
              title={t("voice.binding.countdown.hint")}
            >
              <input
                type="checkbox"
                checked={expiringConfig?.countdown ?? false}
                onchange={(ev) =>
                  updateSubjectEvent(subject, event.eventKind, {
                    countdown: ev.currentTarget.checked,
                  })}
              />
              {t("voice.binding.countdown")}
            </label>
          {/if}

          <button
            type="button"
            class="border-border/60 hover:bg-muted/40 ml-auto flex items-center gap-1 rounded border px-2 py-1 text-xs disabled:opacity-50"
            disabled={previewingKey === event.key}
            onclick={() => tryPlay(event, input)}
          >
            <PlayIcon class="h-3 w-3" />
            {t("voice.binding.tryPlay")}
          </button>
        {/if}
      </div>

      {#if enabled}
        {#if binding.source === "auto"}
          <div class="text-muted-foreground text-xs">
            {t("voice.binding.autoPreview", { text: autoText })}
          </div>
          {#if !event.fixedPhraseName}
            <VoiceGenerationRow
              {binding}
              phrases={basePhrases}
              language={event.language ?? "zhCn"}
              busy={previewingKey !== null}
              onchange={(phrase) =>
                updateSubjectEvent(subject, event.eventKind, { phrase })}
            />
          {/if}
        {:else if binding.source === "custom"}
          <input
            class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground w-full rounded border px-2 py-1 text-xs"
            placeholder={t("voice.binding.customPlaceholder")}
            value={binding.text}
            {@attach blurOnEnter}
            onchange={(ev) =>
              updateSubjectEvent(subject, event.eventKind, {
                phrase: {
                  ...binding,
                  source: "custom",
                  text: (ev.currentTarget as HTMLInputElement).value,
                },
              })}
          />
          <VoiceGenerationRow
            {binding}
            phrases={basePhrases}
            language={event.language ?? "zhCn"}
            busy={previewingKey !== null}
            onchange={(phrase) =>
              updateSubjectEvent(subject, event.eventKind, { phrase })}
          />
          {#if event.supportsTier}
            <p class="text-muted-foreground text-[11px]">
              {t("voice.binding.tierPlaceholderHint")}
            </p>
          {/if}
        {:else}
          <select
            class="w-full px-2 py-1 text-xs"
            value={binding.phraseId}
            onchange={(ev) =>
              updateSubjectEvent(subject, event.eventKind, {
                phrase: {
                  source: "phrase",
                  phraseId: (ev.currentTarget as HTMLSelectElement).value,
                },
              })}
          >
            <option value="">{t("voice.binding.pickPhrase")}</option>
            {#each phrases as phrase (phrase.id)}
              <option value={phrase.id}>{phrase.name}</option>
            {/each}
          </select>
        {/if}
        {#if event.supportsTier}
          <VoiceTierRanges {subject} {event} {input} />
        {/if}
      {/if}
    </div>
  {/each}
</div>
