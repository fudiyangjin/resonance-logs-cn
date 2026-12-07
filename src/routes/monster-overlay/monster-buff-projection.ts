import type { BuffUpdateState } from "$lib/api";
import type { EntityId } from "$lib/entity-id";
import {
  DEFAULT_MONSTER_BUFF_PANEL,
  type indexMonsterBuffs,
} from "$lib/monster-buff-panels";
import type { TextBuffDisplay } from "../game-overlay/overlay-types";
import type { MonsterBossBuffSection } from "./monster-types";

/** Pinned first, followed by manual members in configuration order. */
export function indexBuffPriority(
  pins: readonly number[],
  members: Iterable<number>,
) {
  const ids = new Set([...pins, ...members]);
  return new Map(Array.from(ids, (id, index) => [id, index]));
}

/** The backend already selected the target and filtered the caster. Build each
 * visible row once and publish its section under exactly one panel ID. */
export function projectMonsterBuffs(input: {
  buffs: ReadonlyMap<EntityId, ReadonlyMap<number, BuffUpdateState>>;
  members: ReturnType<typeof indexMonsterBuffs>;
  priority: ReadonlyMap<number, number>;
  monitorAll: boolean;
  title: (target: EntityId) => string;
  row: (
    target: EntityId,
    buff: BuffUpdateState,
    panelId: string,
  ) => TextBuffDisplay | null;
}) {
  const sections = new Map<string, MonsterBossBuffSection[]>();
  for (const target of [...input.buffs.keys()].sort()) {
    const groups = new Map<string, TextBuffDisplay[]>();
    const buffs = [...input.buffs.get(target)!.values()].sort(
      (a, b) =>
        (input.priority.get(a.baseId) ?? Infinity) -
          (input.priority.get(b.baseId) ?? Infinity) || a.baseId - b.baseId,
    );
    for (const buff of buffs) {
      const member = input.members.get(buff.baseId);
      if (!member && !input.monitorAll) continue;
      const panelId = member?.panel.id ?? DEFAULT_MONSTER_BUFF_PANEL;
      const row = input.row(target, buff, panelId);
      if (!row) continue;
      const rows = groups.get(panelId);
      if (rows) rows.push(row);
      else groups.set(panelId, [row]);
    }
    if (!groups.size) continue;
    const title = input.title(target);
    for (const [id, rows] of groups) {
      const section: MonsterBossBuffSection = {
        bossEntityUuid: target,
        title,
        rows,
        kind: "monster",
      };
      const group = sections.get(id);
      if (group) group.push(section);
      else sections.set(id, [section]);
    }
  }
  return sections;
}
