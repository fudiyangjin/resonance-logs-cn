<!--
  One buff of a buff settings list: its icon and name, where it shows and
  what it already has set; it opens the buff settings editor in place. A
  composite also names its members, whose own rows its editor lists.
-->
<script lang="ts" module>
  export type BuffUsageLabel = { label: string; muted?: boolean };
</script>

<script lang="ts">
  import EntryRow from "$lib/components/monitor/EntryRow.svelte";
  import {
    buffDisplayName,
    buffIconSrc,
    compositeMemberSummary,
  } from "$lib/buff-lookup.svelte";
  import {
    buffCustomName,
    hasBuffIconOverride,
    type BuffSettingsPage,
  } from "$lib/buff-settings.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { subjectHasBindings } from "$lib/voice-binding-subject.svelte.js";
  import BuffSettingsEditor from "./BuffSettingsEditor.svelte";

  interface Props {
    buffId: number;
    page: BuffSettingsPage;
    /** Where the page shows the buff. */
    usages?: readonly BuffUsageLabel[] | undefined;
    expanded?: boolean | undefined;
  }

  let {
    buffId,
    page,
    usages = [],
    expanded = $bindable(false),
  }: Props = $props();

  const iconSrc = $derived(buffIconSrc(buffId));
  const members = $derived(compositeMemberSummary(buffId));

  const badges = $derived.by((): string[] => {
    const subject = page.voiceSubject(buffId);
    return [
      ...(buffCustomName(buffId) && buffId > 0
        ? [t("buffSettings.badge.name")]
        : []),
      ...(page.icons && hasBuffIconOverride(buffId)
        ? [t("buffSettings.badge.icon")]
        : []),
      ...(page.alert(buffId) ? [t("buffSettings.badge.alert")] : []),
      ...(subject && subjectHasBindings(subject)
        ? [t("buffSettings.badge.voice")]
        : []),
    ];
  });
</script>

<EntryRow
  detailsLabel={t("buffSettings.settings")}
  detailsActive={badges.length > 0}
  bind:expanded
>
  {#if iconSrc}
    <img
      src={iconSrc}
      alt=""
      class="bg-muted/20 size-8 shrink-0 rounded object-contain"
    />
  {:else}
    <span class="bg-muted/30 size-8 shrink-0 rounded"></span>
  {/if}
  <div class="min-w-40 flex-1">
    <div class="text-foreground truncate text-sm">
      {buffDisplayName(buffId)}
      <span class="text-muted-foreground text-xs">#{buffId}</span>
    </div>
    {#if members}
      <div class="text-muted-foreground truncate text-xs" title={members}>
        {members}
      </div>
    {/if}
    <div class="flex flex-wrap gap-1 pt-0.5">
      {#each usages as usage, index (index)}
        <span
          class="rounded border px-1.5 text-[11px] {usage.muted
            ? 'border-border/40 text-muted-foreground/70'
            : 'border-border/60 text-muted-foreground'}"
        >
          {usage.label}
        </span>
      {/each}
      {#each badges as badge (badge)}
        <span
          class="border-primary/40 bg-primary/10 text-primary rounded border px-1.5 text-[11px]"
        >
          {badge}
        </span>
      {/each}
    </div>
  </div>
  {#snippet details()}
    <BuffSettingsEditor {buffId} {page} />
  {/snippet}
</EntryRow>
