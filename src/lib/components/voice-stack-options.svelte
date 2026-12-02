<script lang="ts">
  /**
   * @file A local buff's stack event settings, inline in its event row:
   * "from N layers" and whether it speaks once per climb past N or on every
   * layer at or above it. The number commits on `change`, like the rest of
   * the control, clamped the same way `stacksOf` reads it.
   */
  import type { BuffStackRepeat } from "$lib/bindings";
  import { t } from "$lib/i18n/index.svelte";
  import { blurOnEnter } from "$lib/utils.svelte";
  import type { VoiceEventConfigAny } from "$lib/voice/subject-types";
  import {
    clampMinStacks,
    MAX_BUFF_STACKS,
    stacksOf,
  } from "$lib/voice/subjects/buff";
  import {
    updateSubjectEvent,
    type VoiceBindingSubject,
  } from "$lib/voice-binding-subject.svelte.js";

  interface Props {
    subject: VoiceBindingSubject;
    config: VoiceEventConfigAny | undefined;
  }

  let { subject, config }: Props = $props();

  const stacks = $derived(stacksOf(config));
  const [beforeMin, afterMin] = $derived(
    t("voice.binding.stacks.min", { stacks: "{stacks}" }).split("{stacks}"),
  );
</script>

<div class="text-muted-foreground flex items-center gap-1 text-xs">
  {#if beforeMin}<span aria-hidden="true">{beforeMin}</span>{/if}
  <input
    type="number"
    min="1"
    max={MAX_BUFF_STACKS}
    step="1"
    aria-label={t("voice.binding.stacks.min", { stacks: "x" })}
    class="border-border/60 bg-muted/30 text-foreground w-14 rounded border px-1.5 py-1 text-center text-xs"
    value={stacks.minStacks}
    {@attach blurOnEnter}
    onchange={(ev) => {
      const input = ev.currentTarget;
      const minStacks = clampMinStacks(input.valueAsNumber);
      // A one-way `value` won't repaint a clamp onto the current value.
      input.value = String(minStacks);
      if (minStacks !== stacks.minStacks) {
        updateSubjectEvent(subject, "stacks", { minStacks });
      }
    }}
  />
  {#if afterMin}<span aria-hidden="true">{afterMin}</span>{/if}
</div>
<select
  class="px-1.5 py-1 text-xs"
  title={t("voice.binding.stacks.repeat.hint")}
  value={stacks.repeat}
  onchange={(ev) =>
    updateSubjectEvent(subject, "stacks", {
      repeat: ev.currentTarget.value as BuffStackRepeat,
    })}
>
  <option value="once">{t("voice.binding.stacks.repeat.once")}</option>
  <option value="everyLayer">
    {t("voice.binding.stacks.repeat.everyLayer")}
  </option>
</select>
