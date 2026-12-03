<!--
  The buff settings editor opened from a buff row of any monitor tab, so
  a buff's name, icon, alert and voice are set without leaving the tab.
  Open while `buffId` is set; closing clears it.
-->
<script lang="ts">
  import * as Dialog from "$lib/components/ui/dialog";
  import { buffDisplayName } from "$lib/buff-lookup.svelte";
  import type { BuffSettingsPage } from "$lib/buff-settings.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import BuffSettingsEditor from "./BuffSettingsEditor.svelte";

  interface Props {
    buffId: number | null;
    page: BuffSettingsPage;
  }

  let { buffId = $bindable(null), page }: Props = $props();
</script>

<Dialog.Root
  open={buffId !== null}
  onOpenChange={(open) => {
    if (!open) buffId = null;
  }}
>
  <Dialog.Content class="sm:max-w-2xl">
    {#if buffId !== null}
      <Dialog.Header>
        <Dialog.Title>
          {buffDisplayName(buffId)}
          <span class="text-muted-foreground text-sm font-normal">#{buffId}</span>
        </Dialog.Title>
        <Dialog.Description>{t("buffSettings.dialogHint")}</Dialog.Description>
      </Dialog.Header>
      <BuffSettingsEditor {buffId} {page} />
    {/if}
  </Dialog.Content>
</Dialog.Root>
