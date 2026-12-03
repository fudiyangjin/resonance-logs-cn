<!--
  A name typed by the player, saved when the field is left (Enter leaves
  it) or the page goes away, never per keystroke. The default name shows
  as the placeholder. Cleared, the field saves "" (the default applies)
  unless the name may not be empty: then it falls back to the default.
-->
<script lang="ts">
  import { onDestroy } from "svelte";
  import { cn } from "$lib/utils";
  import { blurOnEnter } from "$lib/utils.svelte";

  interface Props {
    value: string;
    /** The default name: the placeholder, and the fallback of "restore". */
    placeholder: string;
    ariaLabel: string;
    /** "clear" saves an empty name; "restore" puts the default back. */
    empty?: "clear" | "restore" | undefined;
    onchange: (value: string) => void;
    class?: string | undefined;
  }

  let {
    value,
    placeholder,
    ariaLabel,
    empty = "clear",
    onchange,
    class: className,
  }: Props = $props();

  let input = $state<HTMLInputElement>();

  function commit() {
    if (!input) return;
    let next = input.value.trim();
    if (!next && empty === "restore") next = placeholder;
    input.value = next;
    if (next !== value) onchange(next);
  }

  onDestroy(commit);
</script>

<input
  bind:this={input}
  type="text"
  {value}
  {placeholder}
  aria-label={ariaLabel}
  class={cn(
    "border-border/60 bg-background/60 text-foreground placeholder:text-muted-foreground focus:border-primary min-w-0 rounded-md border px-2 py-1 text-sm transition-colors outline-none",
    className,
  )}
  {@attach blurOnEnter}
  onchange={commit}
/>
