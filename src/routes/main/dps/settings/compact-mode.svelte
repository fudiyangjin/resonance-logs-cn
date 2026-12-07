<script lang="ts">
  import type { Snippet } from "svelte";
  let { children }: { children: Snippet } = $props();
  import SettingsSelect from "$lib/components/settings/settings-select.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
</script>

<SettingsCard title={t("themes.compact.title")}>
  <div class="space-y-3">
    <p class="text-xs text-muted-foreground">
      {t("themes.compact.description")}
    </p>
    <SettingsSwitch
      bind:checked={SETTINGS.live.tableCustomization.state.compactMode}
      label={t("themes.compact.enable")}
      description={t("themes.compact.enableDescription")}
    />
    {#if SETTINGS.live.tableCustomization.state.compactMode}
      <SettingsSwitch
        bind:checked={
          SETTINGS.live.tableCustomization.state.compactIncludeDetails
        }
        label={t("themes.compact.includeDetails")}
        description={t("themes.compact.includeDetailsDescription")}
      />
      <SettingsSelect
        bind:selected={SETTINGS.live.tableCustomization.state.compactDpsKey}
        label={t("themes.compact.dpsKey")}
        description={t("themes.compact.dpsKeyDescription")}
        values={[
          { label: t("themes.compact.option.dps"), value: "dps" },
          { label: t("themes.compact.option.tdps"), value: "tdps" },
        ]}
      />
    {/if}
  </div>
  <div class="border-border/50 border-t pt-3">{@render children()}</div>
</SettingsCard>
