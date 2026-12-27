import { readdirSync } from "node:fs";
import { render } from "svelte/server";
import { expect, it } from "vitest";
import type { PlayerBuildSnapshot, TeammateDetail } from "$lib/bindings";
import {
  TALENT_STAGE_SPECS,
  talentStageIconPath,
} from "$lib/config/talent-stages";
import catalog from "$lib/config/teammate_detail.json";
import { buildKey } from "./build-key";
import { loadDetailNames, teammateDetailView } from "./teammate-detail";
import TeammateTalentTree from "./TeammateTalentTree.svelte";

const names = await loadDetailNames("zh-CN");
const teammate: TeammateDetail = {
  uuid: "9007199254740993",
  name: "栖风",
  classId: 13,
  schoolId: 119,
  abilityScore: null,
  seasonStrength: null,
  equipment: [],
  fantasies: [],
  seasonId: 4,
  selfBuffIds: [],
};

const local: PlayerBuildSnapshot = {
  detail: { ...teammate, selfBuffIds: [2207120, 3002410, 3059280] },
  talentNodeIds: [2401, 2405, 23248],
  templateIds: [13],
  factorItemIds: [20031181, 20031203, 20031293],
};

function renderTree(view: ReturnType<typeof teammateDetailView>) {
  return render(TeammateTalentTree, {
    props: {
      tree: view.spec!,
      activeIds: view.activeIds,
      directTalents: view.directTalents,
      label: "tree",
    },
  }).body;
}

const specIcons = new Set(
  readdirSync("static/images/class_specs").map(
    (file) => `/images/class_specs/${file}`,
  ),
);
it.each(Object.keys(TALENT_STAGE_SPECS).map(Number))(
  "ships the specialization icon for school %i",
  (school) => {
    expect(specIcons).toContain(talentStageIconPath(school));
  },
);

it("ships the icons and class artwork used in the detail card", () => {
  const stems = new Set([
    ...Object.values(catalog.partIcons),
    ...Object.values(catalog.equipment).map((item) => item.icon),
    ...Object.values(catalog.factors).map((item) => item.icon),
    ...["active", "genre", "red", "green", "blue"].map(
      (name) => `talent_icon_${name}`,
    ),
    ...Object.values(catalog.specs).flatMap(({ classId }) => [
      `talent_bg_left_${classId}`,
      `talent_bg_right_${classId}`,
    ]),
  ]);
  const files = new Set(readdirSync("static/images/teammate"));
  expect([...stems].filter((stem) => !files.has(`${stem}.png`))).toEqual([]);
});

it("keeps fixed slots and distinguishes absent gear, unknown ids and level ranges", () => {
  const { rows } = teammateDetailView(
    {
      ...teammate,
      equipment: [
        { slot: 203, equipId: null },
        { slot: 201, equipId: 2011940 },
        { slot: 210, equipId: 99999999 },
        { slot: 200, equipId: 2002018 },
      ],
    },
    names,
  );
  expect(rows).toHaveLength(11);
  expect(rows[0]).toMatchObject({
    part: "武器",
    name: "焰歌焕世琴",
    level: "370",
    quality: 5,
  });
  expect(rows[1]).toMatchObject({ name: "[照愿]溯光之昭", level: "360–370" });
  expect(rows[2]?.name).toBeUndefined();
  expect(rows[3]?.name).toBeUndefined();
  expect(rows[2]?.icon).toBe("/images/teammate/site_icon_3.png");
  expect(rows[0]?.icon).toBe("/images/teammate/ch_wp_guitar_02_01.png");
  expect(rows[10]).toMatchObject({
    part: "护符",
    name: "#99999999",
    level: "—",
    icon: "/images/teammate/site_icon_11.png",
    stats: [],
  });
});

it("shows the two separate stat caps and keeps the observed item's level range", () => {
  const { rows } = teammateDetailView(
    {
      ...teammate,
      classId: 4,
      schoolId: 108,
      equipment: [
        { slot: 201, equipId: 2011904 },
        { slot: 202, equipId: 2021940 },
        { slot: 206, equipId: 2061942 },
      ],
    },
    names,
  );
  expect(rows[1]?.stats).toEqual([
    { rating: 11122, label: "game.panelAttr.11930", maximum: 13500 },
    { rating: 11112, label: "teammateDetail.crit", maximum: 6750 },
  ]);
  expect(rows[2]).toMatchObject({
    level: "360–370",
    stats: [
      { rating: 11112, maximum: 14875 },
      { rating: 11132, maximum: 14875 },
    ],
  });
  expect(rows[6]?.stats).toEqual([
    { rating: 11142, label: "game.panelAttr.11940", maximum: 18187 },
  ]);
});

it("chooses stats by confirmed school without guessing a missing or mismatched spec", () => {
  function weapon(equipId: number, schoolId: number | null, classId: number) {
    return teammateDetailView(
      { ...teammate, classId, schoolId, equipment: [{ slot: 200, equipId }] },
      names,
    ).rows[0]!.stats.map(({ rating, maximum }) => [rating, maximum]);
  }
  expect(weapon(2002018, 119, 13)).toEqual([
    [11122, 35000],
    [11132, 35000],
  ]);
  expect(weapon(2002018, 120, 13)).toEqual([
    [11122, 35000],
    [11112, 35000],
  ]);
  expect(weapon(2002018, null, 13)).toEqual([]);
  expect(weapon(2002018, 119, 4)).toEqual([]);
  expect(weapon(2002010, 101, 1)).toEqual([
    [11112, 35000],
    [11142, 35000],
  ]);
});

it("distinguishes a random stat from an item with no advanced stats", () => {
  const { rows } = teammateDetailView(
    {
      ...teammate,
      schoolId: null,
      equipment: [
        { slot: 200, equipId: 2000111 },
        { slot: 205, equipId: 2051937 },
        { slot: 206, equipId: 2061942 },
      ],
    },
    names,
  );
  expect(rows[0]).toMatchObject({ stats: [], randomStats: false });
  expect(rows[5]).toMatchObject({ stats: [], randomStats: true });
  expect(rows[6]?.stats).toHaveLength(1);
});

it("matches only S4 factor buffs in stable display order independently of the root", () => {
  const factors = (selfBuffIds: number[]) =>
    teammateDetailView({ ...teammate, selfBuffIds }, names).factors;
  const ids = [3051560, 3051580, 3051510, 3051570, 3059280];
  const items = factors(ids);
  expect(items.map(({ label, index }) => [label, index])).toEqual([
    ["teammateDetail.inspiration", 5],
    ["teammateDetail.inspiration", 6],
    ["teammateDetail.singularity", 4],
    ["teammateDetail.classStasis", 1],
    ["teammateDetail.stasis", 1],
  ]);
  expect(items[0]?.icon).toBe("/images/teammate/yinzi_s2_04_009.png");
  expect(factors([...ids.reverse(), 3051560, 3002410])).toEqual(items);
  expect(factors([3005700, 3005703, 3050011, 3057620])).toEqual([]);
  expect(factors([3059280])).toEqual([items[4]]);
  expect(
    teammateDetailView({ ...teammate, seasonId: null, selfBuffIds: ids }, names)
      .factors,
  ).toEqual(items);
  expect(
    factors([3056530, 3056490, 3056500]).map((item) => item.index),
  ).toEqual([4, 5, 8]);
});

it.each([4, null, 0])(
  "keeps S4 factor items and Buff inference for season %s",
  (seasonId) => {
    const detail = { ...teammate, seasonId, selfBuffIds: [3057520] };
    const inferred = { ...local, detail, factorItemIds: null };
    const direct = { ...local, detail, factorItemIds: [20031181] };
    const empty = { ...local, detail, factorItemIds: [] };
    expect(teammateDetailView(detail, names).factorIds).toEqual([3057520]);
    expect(teammateDetailView(inferred, names).factors).toMatchObject([
      { id: 3057520, grade: undefined },
    ]);
    expect(teammateDetailView(direct, names).factors).toMatchObject([
      { id: 20031181, grade: 1 },
    ]);
    expect(teammateDetailView(empty, names)).toMatchObject({
      directFactors: true,
      factors: [],
      factorIds: [],
    });
    expect(buildKey(inferred)).not.toBe(buildKey(empty));
    expect(buildKey(direct)).not.toBe(buildKey(empty));
  },
);

it.each([3, 5, 6])(
  "ignores S4 factor items and Buffs in season %i without losing unknown item IDs",
  (seasonId) => {
    const detail = { ...teammate, seasonId, selfBuffIds: [3057520] };
    const inferred = { ...local, detail, factorItemIds: null };
    const direct = { ...local, detail, factorItemIds: [20031181] };
    const empty = { ...local, detail, factorItemIds: [] };
    for (const source of [detail, inferred, direct]) {
      expect(teammateDetailView(source, names)).toMatchObject({
        factors: [],
        factorIds: [],
      });
    }
    expect(teammateDetailView(direct, names).directFactors).toBe(true);
    expect(buildKey(inferred)).toBe(buildKey(empty));
    expect(buildKey(direct)).toBe(buildKey(empty));

    const mixed = { ...direct, factorItemIds: [20031181, 99999999] };
    expect(teammateDetailView(mixed, names)).toMatchObject({
      factorIds: [99999999],
      factors: [],
    });
    expect(buildKey(mixed)).toBe(
      buildKey({ ...empty, factorItemIds: [99999999] }),
    );
    expect(buildKey(mixed)).not.toBe(buildKey(empty));
  },
);

it("loads the selected language without changing item identifiers", async () => {
  expect((await loadDetailNames("en-US")).equipment[2002018]).toBe(
    "Phoenix Flame Harp",
  );
  expect((await loadDetailNames("ja-JP")).equipment[2002018]).toBe("照世の弦");
  expect((await loadDetailNames("en-US")).factors[20031183]).toBe(
    "Beat Performer Inspiration Factor X7 - G3",
  );
  expect((await loadDetailNames("ja-JP")).factors[20031183]).toBe(
    "ビートパフォーマー・想像因子X7・G3",
  );
});

it.each([
  ["zh-CN", "暴击↑精通↓", "幸运一击"],
  ["en-US", "Crit↑Mastery↓", "Lucky Strike"],
  ["ja-JP", "会心↑器用さ↓", "幸運の一撃"],
] as const)(
  "groups qualities within localized effects in %s",
  async (locale, crit, lucky) => {
    const localized = await loadDetailNames(locale);
    for (const [seasonId, base] of [
      [4, 0],
      [5, 10000],
    ] as const) {
      const view = teammateDetailView(
        {
          ...teammate,
          seasonId,
          imprints: {
            source: "observed",
            entries: [
              { groupId: base + 6, quality: 5, count: 1 },
              { groupId: base + 101, quality: 3, count: 1 },
              { groupId: base + 101, quality: 4, count: 4 },
            ],
          },
        },
        localized,
      );
      expect(view.imprints).toMatchObject([
        {
          name: lucky,
          qualities: [
            { quality: 4, count: 4 },
            { quality: 3, count: 1 },
          ],
        },
        { name: crit, qualities: [{ quality: 5, count: 1 }] },
      ]);
    }
  },
);

it("uses the correct skill name when an imprint changes between seasons", async () => {
  const en = (await loadDetailNames("en-US")).imprints;
  const ja = (await loadDetailNames("ja-JP")).imprints;
  expect(en[4]?.[419]).toBe("Wind Rift Diffusion");
  expect(en[5]?.[10419]).toBe("Spear Thrust");
  expect(ja[4]?.[1110]).toBe("ディスラプトショット");
  expect(ja[5]?.[11110]).toBe("雷撃衝撃");
});

it("keeps distinct imprints separate when their localized names match", async () => {
  const localized = await loadDetailNames("en-US");
  const { imprints } = teammateDetailView(
    {
      ...teammate,
      seasonId: 4,
      imprints: {
        source: "direct",
        entries: [904, 919].map((groupId) => ({
          groupId,
          quality: 4,
          count: 1,
        })),
      },
    },
    localized,
  );
  expect(imprints).toMatchObject([
    { groupId: 904, name: "Countercrush" },
    { groupId: 919, name: "Countercrush" },
  ]);
});

it("ignores stale groups from another season and unknown grades", () => {
  const detail: TeammateDetail = {
    ...teammate,
    seasonId: 5,
    imprints: {
      source: "observed",
      entries: [
        { groupId: 6, quality: 5, count: 1 },
        { groupId: 10006, quality: 1, count: 1 },
        { groupId: 10006, quality: 4, count: 0 },
        { groupId: 10006, quality: 2, count: 2 },
      ],
    },
  };
  expect(teammateDetailView(detail, names).imprints).toMatchObject([
    { name: "暴击↑精通↓", qualities: [{ quality: 2, count: 2 }] },
  ]);
  expect(
    teammateDetailView({ ...detail, seasonId: null }, names).imprints,
  ).toEqual([]);
});

it("uses the current season's root, never the triggered effect", () => {
  const seasonName = (seasonId: number | null, buff: number) =>
    teammateDetailView({ ...teammate, seasonId, selfBuffIds: [buff] }, names)
      .seasonName;
  expect(seasonName(4, 3005700)).toBe("激励圣咏");
  expect(seasonName(4, 3005703)).toBeUndefined();
  expect(seasonName(3, 3002410)).toBe("梦幻之箭");
  expect(seasonName(4, 3002410)).toBe("梦幻箭雨");
  expect(seasonName(null, 3002410)).toBeUndefined();
});

it("keeps every spec icon visible and only lights up exact Buff matches", () => {
  const view = teammateDetailView(
    {
      ...teammate,
      selfBuffIds: [2207010, 2207130, 2207130, 2207190, 2207121],
    },
    names,
  );
  const spec = renderTree(view);
  expect(spec).not.toContain("gita1300_");
  expect(spec.match(/talent_icon_active.png/g)).toHaveLength(30);
  expect(spec.match(/talent_icon_green.png/g)).toHaveLength(29);
  expect(spec.match(/talent_icon_genre.png/g)).toHaveLength(1);
  expect(spec.match(/<image /g)).toHaveLength(120);
  expect(spec.match(/opacity="1"/g)).toHaveLength(1);
  const group = (prefix: string) =>
    spec.split("</g>").find((node) => node.includes(prefix));
  expect(group("gita1312_")).toContain('opacity="1"');
  // 2207121 is not 2207120. The other node has no corresponding Buff.
  expect(group("gita1311_")).toContain('opacity="0.4"');
  expect(group("gita1329_")).toContain('opacity="0.4"');
  expect(spec).not.toContain("?");
  expect(
    renderTree(teammateDetailView(teammate, names)).match(/opacity="0\.4"/g),
  ).toHaveLength(30);
});

it("lights local stat nodes and branches from the active spec only", () => {
  const view = teammateDetailView(local, names);
  expect(view.activeIds).toEqual(new Set([2401, 2405]));
  const tree = renderTree(view);
  expect(tree.match(/opacity="1"/g)).toHaveLength(2);
  expect(tree.match(/opacity="0\.4"/g)).toHaveLength(58);
  expect(tree).toMatch(/<path d="M[^M"]+" fill="none" stroke="#6dffcb"/);
});

it("distinguishes empty direct lists from unavailable data", () => {
  const empty = teammateDetailView(
    { ...local, talentNodeIds: [], templateIds: [], factorItemIds: [] },
    names,
  );
  expect(empty.directTalents).toBe(true);
  expect(empty.activeIds.size).toBe(0);
  expect(empty.factors).toEqual([]);
  expect(empty.seasonName).toBeUndefined();
  const observed = teammateDetailView(
    { ...local, talentNodeIds: null, templateIds: null, factorItemIds: null },
    names,
  );
  expect(observed.directTalents).toBe(false);
  expect(observed.activeIds).toEqual(new Set([6557]));
  expect(observed.seasonName).toBe("梦幻箭雨");
  expect(observed.factors).toHaveLength(1);
  expect(observed.factors[0]?.grade).toBeUndefined();
});

it("shows all embedded factors, their grades and class and school restrictions", () => {
  const view = teammateDetailView(
    { ...local, factorItemIds: [...local.factorItemIds!, 20030002, 20031232] },
    names,
  );
  expect(view.seasonName).toBe("激励圣咏");
  expect(view.factors).toMatchObject([
    { name: "雷影灵感因子X1·G2", grade: 2, unsuited: true },
    { name: "灵魂灵感因子X7·G1", grade: 1, unsuited: false },
    { name: "灵魂奇点因子X1·G3", grade: 3, unsuited: false },
    { name: "灵魂奇点因子X4·G2", grade: 2, unsuited: true },
    { name: "稳态因子X4·G3", grade: 3, unsuited: false },
  ]);
});

it.each([
  [108, "red", "#ff7c6d"],
  [120, "green", "#6dffcb"],
  [122, "blue", "#6dd3ff"],
] as const)(
  "uses the game's talent frames and branch color for school %i",
  (schoolId, frame, line) => {
    const { spec } = teammateDetailView(
      { ...teammate, schoolId, classId: null },
      names,
    );
    expect(spec?.theme).toMatchObject({ frame, line });
  },
);

it("lights a direct branch only when both end nodes are confirmed", () => {
  const litPath = (selfBuffIds: number[]) =>
    renderTree(
      teammateDetailView(
        { ...teammate, classId: 1, schoolId: 101, selfBuffIds },
        names,
      ),
    ).match(/<path d="([^"]*)" fill="none" stroke="#ff7c6d"/)?.[1];
  expect(litPath([2200510])).toBe("");
  expect(litPath([2200510, 2200420])).toMatch(/^M[^M]+$/);
});

it("omits the tree when the spec is missing or belongs to another class", () => {
  const unknown = teammateDetailView({ ...teammate, schoolId: null }, names);
  expect(unknown.spec).toBeUndefined();
  expect(
    teammateDetailView({ ...teammate, classId: 1 }, names).spec,
  ).toBeUndefined();
});

it("keeps all nodes and edges inside the current spec tree for each school", () => {
  for (const school of Object.keys(TALENT_STAGE_SPECS)) {
    const view = teammateDetailView(
      { ...teammate, schoolId: Number(school), classId: null },
      names,
    );
    const nodes = view.spec!.nodes;
    expect(nodes.filter((node) => node.type === 1)).toHaveLength(30);
    expect(nodes.filter((node) => node.type === 4)).toHaveLength(29);
    expect(nodes.filter((node) => node.type === 5)).toHaveLength(1);
    expect(nodes.find((node) => node.type === 5)?.y).toBe(
      Math.min(...nodes.map((node) => node.y)),
    );
    const ids = new Set(nodes.map((node) => node.id));
    expect(
      nodes.every(
        ({ x, y, next }) =>
          x >= 10 &&
          x <= 230 &&
          y >= 10 &&
          y <= 410 &&
          next.every((id) => ids.has(id)),
      ),
    ).toBe(true);
  }
});

it("distinguishes S5 breakthrough caps from unresolved rolls", () => {
  const weapon = (equipId: number) =>
    teammateDetailView(
      { ...teammate, seasonId: 5, equipment: [{ slot: 200, equipId }] },
      names,
    ).rows[0];
  expect(weapon(2000653)).toMatchObject({
    level: "400–490",
    randomStats: false,
    stats: [
      { rating: 11122, maximum: 45000 },
      { rating: 11132, maximum: 45000 },
    ],
  });
  expect(weapon(2002110)).toMatchObject({
    level: "400–470",
    randomStats: true,
    stats: [],
  });
  expect(weapon(2002173)).toMatchObject({
    level: "400–470",
    stats: [
      { rating: 11112, maximum: 90000 },
      { rating: 11142, maximum: 90000 },
    ],
  });
});

it("resolves S5 gear and the current root in all languages", async () => {
  for (const locale of ["zh-CN", "en-US", "ja-JP"] as const) {
    const localized = await loadDetailNames(locale);
    const view = teammateDetailView(
      {
        ...teammate,
        seasonId: 5,
        selfBuffIds: [3005700, 3050011, 3057520],
        equipment: [{ slot: 200, equipId: 2002173 }],
      },
      localized,
    );
    expect(view.templateIds).toEqual([21]);
    expect(view.seasonName).toBeTruthy();
    expect(view.seasonName).toBe(localized.seasonRoots[21]);
    expect(view.factors).toEqual([]);
    expect(view.rows[0]?.name).toBeTruthy();
    expect(view.rows[0]?.name).toBe(localized.equipment[2002173]);
  }
});

it("keeps legacy buff inference local to the changed talent branch", () => {
  const active = (schoolId: number, seasonId: number | null, id: number) =>
    teammateDetailView(
      { ...teammate, schoolId, seasonId, selfBuffIds: [id] },
      names,
    ).activeIds;
  expect(active(119, 5, 2207490)).toEqual(new Set([1348001]));
  expect(active(119, 5, 2207491).size).toBe(0);
  expect(active(120, 5, 2207491)).toEqual(new Set([1366001]));
  expect(active(120, 5, 2207490).size).toBe(0);
  expect(active(120, 4, 2207490)).toEqual(new Set([1366001]));
  expect(active(120, null, 2207490)).toEqual(new Set([1366001]));
  expect(active(120, null, 2207491)).toEqual(new Set([1366001]));
  const explicit = teammateDetailView(
    {
      ...local,
      detail: { ...teammate, schoolId: 120, selfBuffIds: [2207490] },
      talentNodeIds: [],
    },
    names,
  );
  expect(explicit.activeIds.size).toBe(0);
});
