import type { BuffUpdateState } from "$lib/bindings";
import type { StackRingResourceDefinition } from "$lib/skill-mappings";

/**
 * What one stack ring shows. Each part mirrors one buff as the server sends
 * it: the ring and the number are the stack buff's layers, the disc is
 * whether the charge buff is held. Nothing is inferred from the threshold
 * beyond how full the ring is drawn.
 */
export type StackRingState = {
  layer: number;
  /** Ring fill, 0–1. */
  progress: number;
  /** The ring is closed: layers reached the threshold. */
  full: boolean;
  /** The charge buff is held. */
  charged: boolean;
};

export function stackRingState(
  layer: number,
  charged: boolean,
  threshold: number,
): StackRingState {
  const progress = Math.min(1, layer / threshold);
  return { layer, progress, full: progress >= 1, charged };
}

/** The ring's state, or `null` while neither buff is present. */
export function readStackRing(
  buffMap: ReadonlyMap<number, BuffUpdateState>,
  definition: Pick<
    StackRingResourceDefinition,
    "stackBuffId" | "threshold" | "chargeBuffId"
  >,
): StackRingState | null {
  const stack = buffMap.get(definition.stackBuffId);
  const charged =
    definition.chargeBuffId !== undefined &&
    buffMap.has(definition.chargeBuffId);
  if (!stack && !charged) return null;
  return stackRingState(stack?.layer ?? 0, charged, definition.threshold);
}
