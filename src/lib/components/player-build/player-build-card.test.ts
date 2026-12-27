import { render } from "svelte/server";
import { expect, it, vi } from "vitest";
import type { PlayerBuildSnapshot, TeammateDetail } from "$lib/bindings";
import { t } from "$lib/i18n/index.svelte";
import { hideBuildIdentity } from "$lib/name-display";
import PlayerBuildCard from "./PlayerBuildCard.svelte";

// SSR renders an await block synchronously when its resource is already loaded.
vi.mock("./teammate-detail", async (importOriginal) => {
  const detail = await importOriginal<typeof import("./teammate-detail")>();
  const names = await detail.loadDetailNames("zh-CN");
  return { ...detail, loadDetailNames: () => names };
});

const snapshot: PlayerBuildSnapshot = {
  detail: {
    uuid: "42",
    name: "PrivateName",
    classId: 13,
    schoolId: 119,
    abilityScore: null,
    seasonStrength: null,
    equipment: [],
    fantasies: [],
    seasonId: 4,
    selfBuffIds: [],
  },
  talentNodeIds: [2401],
  templateIds: [],
  factorItemIds: [],
};

it("keeps recorded talent semantics in the fixed HUD layout without leaking the name", () => {
  const hud = render(PlayerBuildCard, {
    props: { snapshot, hud: true, hideName: true },
  }).body;
  expect(hud).toContain(t("teammateDetail.inactive"));
  expect(hud).toContain(t("teammateDetail.notRecorded"));
  expect(hud).not.toContain("PrivateName");
  expect(hud).not.toContain("viewer");

  const main = render(PlayerBuildCard, { props: { snapshot } }).body;
  expect(main).toContain('title="PrivateName"');
  expect(main).toContain("viewer");
});

function renderBuild(detail: TeammateDetail, hud = false) {
  return render(PlayerBuildCard, {
    props: { snapshot: hud ? detail : { ...snapshot, detail }, hud },
  }).body;
}

it.each([false, true])(
  "uses one compact title and preserves S4 factors (hud %s)",
  (hud) => {
    const html = renderBuild(
      {
        ...snapshot.detail,
        imprints: {
          source: hud ? "observed" : "direct",
          entries: [
            { groupId: 6, quality: 2, count: 1 },
            { groupId: 101, quality: 3, count: 1 },
            { groupId: 101, quality: 4, count: 4 },
            { groupId: 318, quality: 5, count: 10 },
          ],
        },
      },
      hud,
    );
    expect(html).toContain(t("teammateDetail.factors"));
    expect(html).toContain(t("teammateDetail.imprints"));
    expect(html).toContain("full-row");
    expect(html).toContain("暴击↑精通↓");
    expect(html.match(/幸运一击/g)).toHaveLength(1);
    const counts = Array.from(
      html.matchAll(
        /<b data-quality="(\d)" title="([^"]+)"[^>]*><span class="sr-only">([^<]+)<\/span>×(\d+)<\/b>/g,
      ),
      (match) => match.slice(1),
    );
    expect(counts).toEqual([
      ["5", "红", "红", "10"],
      ["4", "金", "金", "4"],
      ["3", "紫", "紫", "1"],
      ["2", "蓝", "蓝", "1"],
    ]);
    expect(html).not.toMatch(/可见印痕|空槽|已镶嵌|枚|种/);
  },
);

it.each([
  [1, 1],
  [4, 4],
  [5, 4],
  [8, 4],
  [9, 5],
  [10, 5],
])(
  "gives %i S5 effects up to %i columns instead of an empty factor row",
  (size, columns) => {
    const html = renderBuild({
      ...snapshot.detail,
      seasonId: 5,
      imprints: {
        source: "direct",
        entries: Array.from({ length: size }, (_, index) => ({
          groupId: 10001 + index,
          quality: 4,
          count: 1,
        })),
      },
    });
    expect(html).not.toContain(t("teammateDetail.factors"));
    expect(html).not.toContain("full-row");
    expect(html).toContain("compact");
    expect(html).toMatch(new RegExp(`--columns:\\s*${columns}`));
    expect(html.match(/<\/span>×1<\/b>/g)).toHaveLength(size);
  },
);

it("does not reserve imprint space for old snapshots or confirmed empty slots", () => {
  for (const seasonId of [4, 5]) {
    const detail = { ...snapshot.detail, seasonId };
    for (const html of [
      renderBuild(detail),
      renderBuild({ ...detail, imprints: { source: "direct", entries: [] } }),
      renderBuild(
        { ...detail, imprints: { source: "observed", entries: [] } },
        true,
      ),
    ]) {
      expect(html).not.toContain(t("teammateDetail.imprints"));
      expect(html).not.toContain("compact");
      expect(html).toContain(t("burst.fantasy"));
    }
  }
});

it.each([
  "Hide Your Name",
  "Hide Others' Name",
  "Show Your Class",
  "Show Others' Class",
  "隐藏你的名称",
  "隐藏他人名称",
  "显示你的职业",
  "显示他人职业",
])("keeps the main build card anonymous for %s", (setting) => {
  const html = render(PlayerBuildCard, {
    props: { snapshot, hideName: hideBuildIdentity(setting) },
  }).body;
  expect(html).toContain("viewer");
  expect(html).not.toContain("PrivateName");
});

it.each([
  "Show Your Name",
  "Show Others' Name - Spec",
  "显示你的名称 - 职业",
  "显示他人名称",
])("preserves player names for %s", (setting) => {
  expect(hideBuildIdentity(setting)).toBe(false);
});
