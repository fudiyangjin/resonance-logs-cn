/**
 * @file Whole v2 loadouts (built-in presets, `importLoadout`) imported
 * through the item pipeline, so presets and shared files take one path.
 */
import type { LoadoutExport } from "$lib/loadout-import";
import { SETTINGS } from "$lib/settings-store";
import { applyPlan } from "./apply";
import { bundleFromLegacyExport } from "./bundle";
import { commitImport, fontResolver } from "./commit";
import { defaultSelectionOf, planImport, resolveSelection } from "./plan";
import { emptyProfileSet, readGlobals } from "./profile-set";
import { unpackBundle } from "./unpack";

/** Creates a loadout holding everything in `data`; returns its id. */
export function importLegacyLoadout(
  data: LoadoutExport,
  options: { name: string; activate: boolean },
): string {
  const bundle = bundleFromLegacyExport(
    data,
    SETTINGS.skillMonitor.state.buffComposites ?? [],
  );
  const plan = planImport(
    unpackBundle(bundle),
    emptyProfileSet(readGlobals()),
    {
      mode: "new",
    },
  );
  const { rows } = resolveSelection(plan, defaultSelectionOf(plan));
  const fonts = fontResolver(plan.fonts);
  const draft = applyPlan(plan, rows, {
    useAuthorAudio: false,
    clipPhraseIds: null,
    resolveFontId: fonts.resolve,
  });
  draft.name = options.name;
  const result = commitImport({ mode: "new" }, draft, fonts.fontsFor(draft), {
    linkedTalentStageCfgId: data.linkedTalentStageCfgId ?? null,
    activate: options.activate,
  });
  if (!result) throw new Error("loadout import failed");
  return result.loadoutId;
}
