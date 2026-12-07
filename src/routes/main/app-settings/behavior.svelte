<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import { SETTINGS } from "$lib/settings-store";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import {
    UPDATE,
    setAutoUpdateEnabled,
  } from "$lib/stores/update-store.svelte";

  let autoUpdate = $derived(UPDATE.status?.autoUpdateEnabled ?? false);

  async function changeAutoUpdate(enabled: boolean) {
    await setAutoUpdateEnabled(enabled);
    autoUpdate = UPDATE.status?.autoUpdateEnabled ?? false;
  }
</script>

<div class="space-y-3">
  <div
    class="border-border/60 bg-card/40 overflow-hidden rounded-lg border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
  >
    <div class="px-4 py-3">
      <h2 class="text-foreground mb-1 text-base font-semibold">
        {t("appSettings.behavior.title")}
      </h2>
      <SettingsSwitch
        label={t("appSettings.behavior.exitOnClose")}
        description={t("appSettings.behavior.exitOnCloseDescription")}
        bind:checked={SETTINGS.accessibility.state.exitOnClose}
      />
      <SettingsSwitch
        label={t("appSettings.behavior.autoUpdate")}
        description={t("appSettings.behavior.autoUpdateDescription")}
        bind:checked={autoUpdate}
        disabled={!UPDATE.status || UPDATE.preferencePending}
        onCheckedChange={changeAutoUpdate}
      />
      {#if UPDATE.preferenceError}
        <p role="alert" class="px-3 text-xs text-destructive">
          {t("appSettings.behavior.autoUpdateSaveFailed", {
            error: UPDATE.preferenceError,
          })}
        </p>
      {/if}
    </div>
  </div>
</div>
