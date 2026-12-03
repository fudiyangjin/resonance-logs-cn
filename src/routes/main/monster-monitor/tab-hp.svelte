<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import MonsterPanelStyle from "./monster-panel-style.svelte";
</script>

<MonsterPanelStyle
  panel="hp"
  title={t("monsterMonitor.hp.styleTitle")}
  description={t("monsterMonitor.hp.displayDescription")}
  open
/>
