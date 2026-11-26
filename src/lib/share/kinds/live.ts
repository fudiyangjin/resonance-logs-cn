/**
 * @file DPS meter items: forbidden-damage watch groups. The meter's looks
 * are singleton blocks (`kinds/blocks.ts`).
 */
import * as v from "valibot";
import {
  normalizeChallengeWatch,
  type ChallengeGroup,
} from "$lib/challenge-watch";
import { clone, defineKind } from "../kind";

type ChallengeData = Omit<ChallengeGroup, "id"> & { index: number | null };

export const challengeGroupKind = defineKind<ChallengeData>({
  id: "challenge.group",
  version: 1,
  domain: "live",
  category: "content",
  singleton: false,
  placement: ["index"],
  schema: v.pipe(
    v.looseObject({ name: v.string(), damageIds: v.array(v.number()) }),
    v.transform((value): ChallengeData => {
      const index = typeof value["index"] === "number" ? value["index"] : null;
      const [group] = normalizeChallengeWatch({
        groups: [{ ...value, id: "share" }],
      }).groups;
      const { id: _id, ...rest } = group ?? {
        id: "",
        name: "",
        presetId: null,
        damageIds: [],
      };
      void _id;
      return { ...rest, index };
    }),
  ),
  list: (set) => set.live.challengeWatch.groups.map((group) => group.id),
  extract: (set, key) => {
    const groups = set.live.challengeWatch.groups;
    const index = groups.findIndex((group) => group.id === key);
    const { id: _id, ...group } = clone(groups[index]!);
    void _id;
    return { ...group, index };
  },
  apply: (set, key, data, ctx) => {
    const { index, ...group } = clone(data);
    set.live.challengeWatch = {
      ...set.live.challengeWatch,
      groups: ctx.orders.placeBy(
        "live.challengeWatch.groups",
        set.live.challengeWatch.groups,
        { ...group, id: key },
        (item) => item.id,
        index,
      ),
    };
  },
  describe: (_set, key, data) => ({
    title: data.name.trim() || data.presetId || key,
    subtitle: String(data.damageIds.length),
  }),
});
