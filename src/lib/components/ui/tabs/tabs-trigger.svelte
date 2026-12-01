<script lang="ts">
  import { Tabs as TabsPrimitive } from "bits-ui";
  import { cn } from "$lib/utils.js";
  import { TABS_TRIGGER_CLASS } from "./tabs-styles";

  let { ref = $bindable(null), class: className, ...restProps }: TabsPrimitive.TriggerProps = $props();
</script>

<TabsPrimitive.Trigger bind:ref data-slot="tabs-trigger" class={cn(TABS_TRIGGER_CLASS, className)} {...restProps} />
