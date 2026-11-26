<script lang="ts">
  /** Market tags: Enter or a comma adds one, × removes it (≤8 × 12 chars). */
  import { Input } from "$lib/components/ui/input";
  import { t } from "$lib/i18n/index.svelte";
  import { MAX_TAG_CHARS, MAX_TAGS, normalizeTags } from "$lib/share/market";

  let { tags = $bindable([]) }: { tags: string[] } = $props();

  let draft = $state("");

  function add() {
    const next = normalizeTags([...tags, ...draft.split(/[,，、]/)]);
    tags = next;
    draft = "";
  }

  function remove(tag: string) {
    tags = tags.filter((item) => item !== tag);
  }

  function onkeydown(event: KeyboardEvent) {
    if (event.key === "Enter" || event.key === "," || event.key === "，") {
      event.preventDefault();
      add();
    } else if (event.key === "Backspace" && !draft && tags.length > 0) {
      tags = tags.slice(0, -1);
    }
  }
</script>

<div class="space-y-1.5">
  {#if tags.length > 0}
    <div class="flex flex-wrap gap-1.5">
      {#each tags as tag (tag)}
        <span class="bg-muted/50 border-border/60 flex items-center gap-1 rounded border px-2 py-0.5 text-xs">
          {tag}
          <button
            type="button"
            class="text-muted-foreground hover:text-foreground"
            aria-label={t("share.market.tags.remove", { tag })}
            onclick={() => remove(tag)}>×</button
          >
        </span>
      {/each}
    </div>
  {/if}
  {#if tags.length < MAX_TAGS}
    <Input
      bind:value={draft}
      maxlength={MAX_TAG_CHARS * 3}
      placeholder={t("share.market.tags.placeholder")}
      {onkeydown}
      onblur={() => draft.trim() && add()}
    />
  {/if}
</div>
