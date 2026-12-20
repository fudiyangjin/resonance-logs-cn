import { render } from "svelte/server";
import { expect, it, vi } from "vitest";
import type { PlayerBuildSnapshot } from "$lib/bindings";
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
