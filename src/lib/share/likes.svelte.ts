/**
 * @file The player's likes as the market last reported them, by listing id,
 * so the discover cards and a share's details page show and change the same
 * state.
 */
import { commands, type LikeState, type MarketError } from "$lib/bindings";

const known = $state<Record<string, LikeState>>({});

/** What the market last said about `id`, else `fallback`. */
export function likeOf(id: string, fallback: LikeState): LikeState {
  return known[id] ?? fallback;
}

/** Remembers what a page of the market said (`liked` is `null` without a
 * credential: not liked). */
export function rememberLikes(
  cards: readonly { id: string; likes: number; liked: boolean | null }[],
): void {
  for (const card of cards) {
    known[card.id] = { likes: card.likes, liked: card.liked === true };
  }
}

/** Likes `id`, or takes the like back; the error, if any. */
export async function toggleLike(
  id: string,
  current: LikeState,
): Promise<MarketError | null> {
  const result = await commands.marketLike(id, !current.liked);
  if (result.status === "error") return result.error;
  known[id] = result.data;
  return null;
}
