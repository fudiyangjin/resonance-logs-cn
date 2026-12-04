/**
 * @file Buff names, icons and search as both monitor settings pages show
 * them: the player's names over composite names over the game's, the
 * player's icons over the game's. Reactive: each call reads the current
 * settings, so templates and `$derived` follow name and icon edits.
 */
import { buffIconDirUrlPrefix } from "$lib/buff-icon-dir.svelte";
import {
  buffIconSourceId,
  ensureBuffComposites,
  isSequenceComposite,
} from "$lib/buff-composites";
import { ensureBuffIconOverrides, resolveBuffIconSrc } from "$lib/buff-icons";
import {
  getAvailableBuffMap,
  lookupBuffMeta,
  lookupDefaultBuffName,
  resolveBuffDisplayName,
  searchBuffCandidates,
  searchBuffsByName,
  type BuffDefinition,
  type BuffNameInfo,
} from "$lib/config/buff-name-table";
import { SETTINGS, getGlobalBuffAliases } from "$lib/settings-store";

const aliases = $derived(getGlobalBuffAliases());
const composites = $derived(
  ensureBuffComposites(SETTINGS.skillMonitor.state.buffComposites),
);
const iconOverrides = $derived(
  ensureBuffIconOverrides(SETTINGS.skillMonitor.state.buffIconOverrides),
);

/** Name shown for `buffId` (composites included). */
export function buffDisplayName(buffId: number): string {
  return resolveBuffDisplayName(buffId, aliases);
}

/** The game's name, ignoring the player's; `#id` when unknown. */
export function buffDefaultName(buffId: number): string {
  return lookupDefaultBuffName(buffId) ?? `#${buffId}`;
}

/** Icon for pickers and lists: the player's > the game's > `null`.
 * A composite shows its icon member's, the player's icon for it included. */
export function buffIconSrc(buffId: number): string | null {
  const sourceId = buffIconSourceId(buffId, composites);
  return resolveBuffIconSrc(
    sourceId,
    lookupBuffMeta(sourceId)?.spriteFile,
    iconOverrides,
    buffIconDirUrlPrefix(),
  );
}

/** The members of composite `buffId` in their order; none for any other
 * buff. */
export function compositeMemberIds(buffId: number): readonly number[] {
  return (
    composites.find((composite) => composite.id === buffId)?.memberIds ?? []
  );
}

/** Composite `buffId`'s members by name ("A → B" when shown in turn,
 * "A + B" otherwise); `null` for any other buff. */
export function compositeMemberSummary(buffId: number): string | null {
  const composite = composites.find((candidate) => candidate.id === buffId);
  if (!composite) return null;
  return composite.memberIds
    .map(buffDisplayName)
    .join(isSequenceComposite(composite) ? " → " : " + ");
}

/** Buffs matching `keyword` by name or id; with `composites`, also the
 * composite buffs (for lists the skill page builds from buffs). */
export function searchBuffs(
  keyword: string,
  options: { composites?: boolean } = {},
): BuffNameInfo[] {
  if (!keyword.trim()) return [];
  return options.composites
    ? searchBuffCandidates(keyword, aliases, composites)
    : searchBuffsByName(keyword, aliases);
}

/** Every game buff by id, for the search result grids. */
export function buffDefinitionMap(): ReadonlyMap<number, BuffDefinition> {
  return getAvailableBuffMap();
}
