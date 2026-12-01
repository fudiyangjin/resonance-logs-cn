<script lang="ts">
  import type { SkillMonitorEditor } from "./skill-monitor-editor.svelte";
  import ChevronDown from "virtual:icons/lucide/chevron-down";
  import type {
    PanelAreaRowRef,
  } from "$lib/settings-store";
  import { t } from "$lib/i18n/index.svelte";
  import { resolvePanelAttrLabel } from "$lib/i18n/panel-attrs";
  import OverlayTextStyleFields from "$lib/components/hud/overlay-text-style-fields.svelte";
  import ColorField from "$lib/components/ColorField.svelte";


  interface Props {
    editor: SkillMonitorEditor;
  }

  let { editor }: Props = $props();

  const attrSectionExpanded = $derived(editor.attrSectionExpanded);
  const monitoredPanelAttrs = $derived(editor.monitoredPanelAttrs);
  const panelAttrGap = $derived(editor.panelAttrGap);
  const panelAttrFontSize = $derived(editor.panelAttrFontSize);
  const panelAttrColumnGap = $derived(editor.panelAttrColumnGap);
  const panelAttrTextStyle = $derived(editor.panelAttrTextStyle);
  const panelAreaRowOrder = $derived(editor.panelAreaRowOrder);
  const setAttrSectionExpanded = $derived(editor.setAttrSectionExpanded);
  const setPanelAttrEnabled = $derived(editor.setPanelAttrEnabled);
  const setPanelAttrColor = $derived(editor.setPanelAttrColor);
  const setPanelAttrGap = $derived(editor.setPanelAttrGap);
  const setPanelAttrFontSize = $derived(editor.setPanelAttrFontSize);
  const setPanelAttrColumnGap = $derived(editor.setPanelAttrColumnGap);
  const setPanelAttrTextShadowEnabled = $derived(editor.setPanelAttrTextShadowEnabled);
  const setPanelAttrBackgroundEnabled = $derived(editor.setPanelAttrBackgroundEnabled);
  const setPanelAttrBackgroundOpacity = $derived(editor.setPanelAttrBackgroundOpacity);
  const movePanelAreaRow = $derived(editor.movePanelAreaRow);

  const enabledPanelAttrs = $derived(monitoredPanelAttrs.filter((item) => item.enabled));
  const rowList = $derived.by(() => {
    const rows: Array<{ ref: PanelAreaRowRef; label: string }> = [];
    const seen = new Set<number>();
    for (const row of panelAreaRowOrder) {
      const attr = enabledPanelAttrs.find((item) => item.attrId === row.attrId);
      if (!attr || seen.has(attr.attrId)) continue;
      seen.add(attr.attrId);
      rows.push({ ref: row, label: resolvePanelAttrLabel(attr) });
    }
    for (const attr of enabledPanelAttrs) {
      if (seen.has(attr.attrId)) continue;
      rows.push({
        ref: { type: "attr", attrId: attr.attrId },
        label: resolvePanelAttrLabel(attr),
      });
    }
    return rows;
  });
</script>

<div class="rounded-lg border border-border/60 bg-card/40 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]">
  <button
    type="button"
    class="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/30 transition-colors"
    onclick={() => setAttrSectionExpanded(!attrSectionExpanded)}
  >
    <div class="text-left">
      <h2 class="text-base font-semibold text-foreground">{t("skillMonitor.panelAttr.title")}</h2>
      <p class="text-xs text-muted-foreground mt-1">
        {t("skillMonitor.panelAttr.enabledSummary", {
          enabled: enabledPanelAttrs.length,
          total: monitoredPanelAttrs.length,
        })}
      </p>
    </div>
    <ChevronDown
      class="w-5 h-5 text-muted-foreground transition-transform duration-200 {attrSectionExpanded
        ? 'rotate-180'
        : ''}"
    />
  </button>
  {#if attrSectionExpanded}
    <div class="px-4 pb-4 space-y-4">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        {#each monitoredPanelAttrs as attr (attr.attrId)}
          <div class="rounded-lg border border-border/60 bg-muted/20 px-3 py-2 space-y-2">
            <label class="flex items-center justify-between gap-3 text-sm text-foreground">
              <span>{resolvePanelAttrLabel(attr)}</span>
              <input
                type="checkbox"
                checked={attr.enabled}
                onchange={(event) =>
                  setPanelAttrEnabled(attr.attrId, (event.currentTarget as HTMLInputElement).checked)}
              />
            </label>
            <div class="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>{t("skillMonitor.panelAttr.displayColor")}</span>
              <ColorField
                value={attr.color}
                ariaLabel={`${resolvePanelAttrLabel(attr)} ${t("skillMonitor.panelAttr.displayColor")}`}
                onchange={(hex) => setPanelAttrColor(attr.attrId, hex)}
              />
            </div>
          </div>
        {/each}
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        <label class="text-xs text-muted-foreground">
          {t("skillMonitor.style.gap", { value: panelAttrGap })}
          <input
            class="w-full mt-1"
            type="range"
            min="0"
            max="24"
            step="1"
            value={panelAttrGap}
            oninput={(event) =>
              setPanelAttrGap(Number((event.currentTarget as HTMLInputElement).value))}
          />
        </label>
        <label class="text-xs text-muted-foreground">
          {t("skillMonitor.style.fontSize", { value: panelAttrFontSize })}
          <input
            class="w-full mt-1"
            type="range"
            min="10"
            max="28"
            step="1"
            value={panelAttrFontSize}
            oninput={(event) =>
              setPanelAttrFontSize(Number((event.currentTarget as HTMLInputElement).value))}
          />
        </label>
        <label class="text-xs text-muted-foreground">
          {t("skillMonitor.style.columnGap", { value: panelAttrColumnGap })}
          <input
            class="w-full mt-1"
            type="range"
            min="0"
            max="240"
            step="1"
            value={panelAttrColumnGap}
            oninput={(event) =>
              setPanelAttrColumnGap(Number((event.currentTarget as HTMLInputElement).value))}
          />
        </label>
      </div>

      <div class="space-y-3 border-t border-border/40 pt-3">
        <div class="text-sm font-medium text-foreground">
          {t("skillMonitor.panelAttr.textStyle")}
        </div>
        <OverlayTextStyleFields
          textShadowEnabled={panelAttrTextStyle.textShadowEnabled}
          backgroundEnabled={panelAttrTextStyle.backgroundEnabled}
          backgroundOpacity={panelAttrTextStyle.backgroundOpacity}
          onTextShadowEnabled={setPanelAttrTextShadowEnabled}
          onBackgroundEnabled={setPanelAttrBackgroundEnabled}
          onBackgroundOpacity={setPanelAttrBackgroundOpacity}
          followBase={panelAttrTextStyle.followBase}
          onFollowBase={editor.setPanelAttrFollowBase}
          base={editor.overlayTextStyle}
        />
      </div>

      <div class="rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2">
        <div class="text-sm font-medium text-foreground">{t("skillMonitor.panelAttr.rowOrder")}</div>
        {#if rowList.length === 0}
          <div class="text-xs text-muted-foreground">{t("skillMonitor.panelAttr.noRows")}</div>
        {/if}
        {#each rowList as row, idx}
          <div class="flex items-center gap-2 rounded border border-border/60 bg-muted/20 px-2 py-1">
            <span class="w-6 text-center text-xs text-muted-foreground">{idx + 1}</span>
            <span class="flex-1 text-sm text-foreground truncate">{row.label}</span>
            <button
              type="button"
              class="text-xs px-2 py-0.5 rounded border border-border/60 hover:bg-muted/40 disabled:opacity-50"
              onclick={() => movePanelAreaRow(row.ref, "up")}
              disabled={idx === 0}
            >
              {t("skillMonitor.common.moveUp")}
            </button>
            <button
              type="button"
              class="text-xs px-2 py-0.5 rounded border border-border/60 hover:bg-muted/40 disabled:opacity-50"
              onclick={() => movePanelAreaRow(row.ref, "down")}
              disabled={idx === rowList.length - 1}
            >
              {t("skillMonitor.common.moveDown")}
            </button>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>
