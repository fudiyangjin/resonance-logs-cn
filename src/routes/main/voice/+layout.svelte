<script lang="ts">
  import PageHeader from "$lib/components/page/PageHeader.svelte";
  import MicIcon from "virtual:icons/lucide/mic";
  import { t } from "$lib/i18n/index.svelte";

  let { children } = $props();
</script>

<div class="space-y-6">
  <PageHeader
    icon={MicIcon}
    title={t("voice.title")}
    description={t("voice.description")}
  />

  <div class="min-h-0">
    {@render children()}
  </div>
</div>
