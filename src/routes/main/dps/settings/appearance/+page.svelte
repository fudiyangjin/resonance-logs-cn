<script lang="ts">
  import { afterNavigate, goto } from "$app/navigation";
  import Presets from "../appearance-presets.svelte";

  // Older links opened the shared death columns on the appearance page.
  afterNavigate(({ to }) => {
    if (to?.url.hash === "#death-columns")
      void goto("/main/dps/settings/history#death-columns", {
        replaceState: true,
      });
  });
</script>

<Presets />
