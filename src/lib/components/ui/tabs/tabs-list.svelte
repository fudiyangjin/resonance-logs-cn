<script lang="ts">
  import { Tabs as TabsPrimitive } from "bits-ui";
  import { cn } from "$lib/utils.js";
  import { TABS_LIST_CLASS } from "./tabs-styles";

  let { ref = $bindable(null), class: className, ...restProps }: TabsPrimitive.ListProps = $props();
</script>

<TabsPrimitive.List bind:ref data-slot="tabs-list" class={cn(TABS_LIST_CLASS, className)} {...restProps} />
