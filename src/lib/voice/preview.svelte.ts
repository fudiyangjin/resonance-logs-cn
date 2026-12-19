/**
 * @file Event-handler side of phrase resolution: "试听" previews and the
 * overview's "generate missing" both need to *await* phrase creation instead
 * of returning `null` while an upsert is pending (which is what the reactive
 * compile path does). Shares `sync.svelte.ts`'s index and upsert channel so
 * no duplicate phrases are created, and `bindingPhrases` so a preview names
 * the same phrase the compiled rule plays.
 */
import { commands } from "$lib/bindings";
import type { VoicePhraseBinding } from "$lib/settings-store";
import {
  tierPlan,
  type BindingPhrase,
  type BindingPhraseInput,
} from "./phrase-key";
import { exactPhrase, type ResolvedPhrase } from "./phrase-index";
import { currentPhraseIndex, upsertManagedPhrase } from "./sync.svelte";

/** The displayed example and the preview button use the highest ready tier.
 * Old text, a different language and live-only fallbacks are ineligible. */
export function previewCandidate(
  phrases: readonly BindingPhrase[],
): ResolvedPhrase | undefined {
  const index = currentPhraseIndex();
  for (let i = phrases.length - 1; i >= 0; i--) {
    const hit = exactPhrase(phrases[i]!, index);
    if (hit?.hasAudio) return hit;
  }
  return undefined;
}

/** Only built-in alerts can request an existing recording on demand. */
export async function previewPhraseBinding(
  input: BindingPhraseInput,
  row?: number,
): Promise<void> {
  const plan = tierPlan(input);
  const range = row === undefined ? undefined : plan.rows[row];
  if (row !== undefined && !range) return;
  const binding = range?.range.phrase ?? input.phrase;
  let phraseId: string | undefined;
  if (binding.source === "phrase") {
    phraseId = binding.phraseId.trim();
  } else {
    phraseId = previewCandidate(range?.phrases ?? plan.base)?.phraseId;
    const bundled = plan.base[0];
    if (!phraseId && input.fixedName && binding.source === "auto" && bundled) {
      const id = await upsertManagedPhrase(
        bundled.name,
        bundled.text,
        bundled.language,
      );
      // An old request for the same fixed alert name may have just completed.
      if (id && exactPhrase(bundled, currentPhraseIndex())?.phraseId === id)
        phraseId = id;
    }
  }
  if (!phraseId) return;
  const result = await commands.voiceTestTrigger(phraseId);
  if (result.status === "error") throw result.error;
}

/**
 * Every phrase id behind a binding, awaiting upserts that haven't landed:
 * the phrase it picked from the library, or each of its managed `phrases`
 * (`VoiceBinding.phrases`; up to 7 for tier-placeholder text).
 */
export async function materializeBindingPhraseIds(
  binding: VoicePhraseBinding,
  phrases: readonly BindingPhrase[],
): Promise<string[]> {
  if (binding.source === "phrase") {
    const id = binding.phraseId.trim();
    return id ? [id] : [];
  }
  const ids: string[] = [];
  for (const { name, text, language } of phrases) {
    const id = await upsertManagedPhrase(name, text, language);
    if (id) ids.push(id);
  }
  return ids;
}
