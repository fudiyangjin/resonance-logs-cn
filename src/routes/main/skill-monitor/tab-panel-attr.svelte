<!--
  The character panel: the attribute rows it shows, in order and color,
  and its style.
-->
<script lang="ts">
  import ColorField from "$lib/components/ColorField.svelte";
  import PanelStyleSection from "$lib/components/hud/PanelStyleSection.svelte";
  import EntryList from "$lib/components/monitor/EntryList.svelte";
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import { resolvePanelAttrLabel } from "$lib/i18n/panel-attrs";
  import { t } from "$lib/i18n/index.svelte";
  import {
    movePanelAttr,
    panelAttrStyle,
    patchPanelAttrStyle,
    setPanelAttrColor,
    setPanelAttrEnabled,
  } from "$lib/panel-attr-edits";
  import { ensureOverlayTextStyle } from "$lib/settings-store";
  import {
    ensurePanelAreaRowOrder,
    ensurePanelAttrs,
  } from "$lib/skill-monitor-normalize";
  import {
    activeProfileOrDefault,
    editActiveSkillProfile,
  } from "$lib/skill-monitor-profile.svelte.js";

  const profile = $derived(activeProfileOrDefault());
  const attrs = $derived(ensurePanelAttrs(profile));
  /** Shown attributes in row order. */
  const shown = $derived(
    ensurePanelAreaRowOrder(profile, attrs).flatMap((row) =>
      attrs.filter((attr) => attr.attrId === row.attrId),
    ),
  );
  const hidden = $derived(attrs.filter((attr) => !attr.enabled));
  const style = $derived(panelAttrStyle(profile));
  const base = $derived(ensureOverlayTextStyle(profile.overlayTextStyle));
</script>

<SettingsCard
  title={t("skillMonitor.panelAttr.title")}
  description={t("panelAttr.description")}
>
  <EntryList
    items={shown}
    key={(attr) => attr.attrId}
    empty={t("skillMonitor.panelAttr.noRows")}
  >
    {#snippet row(attr, index)}
      <EntryRow
        {index}
        count={shown.length}
        onmove={(direction) =>
          editActiveSkillProfile((current) =>
            movePanelAttr(current, attr.attrId, direction),
          )}
        onremove={() =>
          editActiveSkillProfile((current) =>
            setPanelAttrEnabled(current, attr.attrId, false),
          )}
        removeLabel={t("panelAttr.hide")}
      >
        <span class="text-foreground min-w-32 flex-1 text-sm">
          {resolvePanelAttrLabel(attr)}
        </span>
        <ColorField
          value={attr.color}
          ariaLabel={`${resolvePanelAttrLabel(attr)} ${t("skillMonitor.panelAttr.displayColor")}`}
          onchange={(color) =>
            editActiveSkillProfile((current) =>
              setPanelAttrColor(current, attr.attrId, color),
            )}
        />
      </EntryRow>
    {/snippet}
  </EntryList>

  {#if hidden.length > 0}
    <div class="border-border/40 space-y-2 border-t pt-3">
      <div class="text-foreground text-sm font-medium">
        {t("panelAttr.addTitle")}
      </div>
      <div class="flex flex-wrap gap-2">
        {#each hidden as attr (attr.attrId)}
          <button
            type="button"
            class="border-border/60 bg-muted/20 text-foreground hover:bg-muted/40 cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors"
            onclick={() =>
              editActiveSkillProfile((current) =>
                setPanelAttrEnabled(current, attr.attrId, true),
              )}
          >
            + {resolvePanelAttrLabel(attr)}
          </button>
        {/each}
      </div>
    </div>
  {/if}
</SettingsCard>

<PanelStyleSection
  {style}
  {base}
  onchange={(patch) =>
    editActiveSkillProfile((current) => patchPanelAttrStyle(current, patch))}
  columnGapMax={240}
  showColors={false}
/>
