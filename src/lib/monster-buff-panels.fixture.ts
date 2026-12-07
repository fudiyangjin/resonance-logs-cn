import { createDefaultMonsterMonitorConfig } from "./settings-store";
import type { MonsterBuffScope } from "./monster-buff-panels";

export function buffPanelFixture(global: number[], self: number[] = []) {
  const panel = createDefaultMonsterMonitorConfig().monsterBuffPanels[0]!;
  const entries = (ids: number[], scope: MonsterBuffScope) =>
    ids.map((buffId) => ({ buffId, scope }));
  return [
    {
      ...panel,
      entries: [...entries(global, "global"), ...entries(self, "self")],
    },
  ];
}
