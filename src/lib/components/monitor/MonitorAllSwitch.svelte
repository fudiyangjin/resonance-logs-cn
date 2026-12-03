<!--
  A "show everything" switch over a list of picks. While it is on the
  picks stay editable but are dimmed, with a note that they do not apply.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import { t } from "$lib/i18n/index.svelte";

  interface Props {
    checked: boolean;
    onchange: (checked: boolean) => void;
    label: string;
    description?: string | undefined;
    /** The picks the switch overrides. */
    children?: Snippet | undefined;
  }

  let { checked, onchange, label, description, children }: Props = $props();
</script>

<SettingsSwitch {checked} onCheckedChange={onchange} {label} {description} />
{#if children}
  {#if checked}
    <p class="text-muted-foreground px-3 text-xs" role="status">
      {t("monitorUi.monitorAllActive")}
    </p>
  {/if}
  <div class={checked ? "opacity-50" : undefined}>
    {@render children()}
  </div>
{/if}
