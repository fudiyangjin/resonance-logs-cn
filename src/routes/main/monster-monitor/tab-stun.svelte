<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import MonsterPanelStyle from "./monster-panel-style.svelte";
</script>

<MonsterPanelStyle
  panel="stun"
  title={t("monsterMonitor.stun.styleTitle")}
  description={t("monsterMonitor.stun.displayDescription")}
  open
/>
