<!--
  Everything about one buff: its name and icon (shared by every page and
  profile, for any buff), and the page's alert rule and voice binding for
  it, which only a buff the page shows can have (a member of a composite it
  shows, or a buff a resource stack ring draws: the binding alone). The same editor opens in the buff settings tab
  and from any buff row elsewhere; a composite's lists its members' rows,
  each opening this editor for the member.
-->
<script lang="ts">
  import BuffAlertThresholdInput from "$lib/components/buff-alert-threshold-input.svelte";
  import ColorField from "$lib/components/ColorField.svelte";
  import NameField from "$lib/components/monitor/NameField.svelte";
  import VoiceBindingControl from "$lib/components/voice-binding-control.svelte";
  import { isBuffCompositeId } from "$lib/buff-composites";
  import {
    buffDefaultName,
    buffIconSrc,
    compositeMemberIds,
  } from "$lib/buff-lookup.svelte";
  import {
    buffCustomName,
    chooseBuffIcon,
    hasBuffIconOverride,
    resetBuffIcon,
    setBuffName,
    type BuffSettingsPage,
  } from "$lib/buff-settings.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import BuffSettingsEntry from "./BuffSettingsEntry.svelte";

  interface Props {
    buffId: number;
    page: BuffSettingsPage;
  }

  let { buffId, page }: Props = $props();

  const composite = $derived(isBuffCompositeId(buffId));
  const name = $derived(buffCustomName(buffId));
  const members = $derived(compositeMemberIds(buffId));
  const rule = $derived(page.alert(buffId));
  const alertable = $derived(page.alertable(buffId));
  const voiceSubject = $derived(page.voiceSubject(buffId));
  const iconSrc = $derived(buffIconSrc(buffId));

  const sectionClass = "space-y-1.5";
  const headingClass = "text-foreground text-xs font-medium";
  const buttonClass =
    "border-border/60 text-foreground hover:bg-muted/50 cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40";
</script>

<div class="space-y-4">
  <div class="grid gap-4 md:grid-cols-2">
    <div class={sectionClass}>
      <div class="flex items-baseline gap-2">
        <span class={headingClass}>{t("buffSettings.name")}</span>
        <span class="text-muted-foreground text-[11px]">
          {t("buffSettings.shared")}
        </span>
      </div>
      <NameField
        class="w-full"
        value={name}
        placeholder={composite ? name : buffDefaultName(buffId)}
        ariaLabel={t("buffSettings.name")}
        empty={composite ? "restore" : "clear"}
        onchange={(next) => setBuffName(buffId, next)}
      />
    </div>

    {#if page.icons && !composite}
      <div class={sectionClass}>
        <div class="flex items-baseline gap-2">
          <span class={headingClass}>{t("buffSettings.icon")}</span>
          <span class="text-muted-foreground text-[11px]">
            {t("buffSettings.shared")}
          </span>
        </div>
        <div class="flex items-center gap-2">
          {#if iconSrc}
            <img
              src={iconSrc}
              alt=""
              class="border-border/40 bg-muted/20 size-8 rounded border object-contain"
            />
          {:else}
            <span class="text-muted-foreground text-xs">
              {t("skillMonitor.buff.icon.noIcon")}
            </span>
          {/if}
          <button
            type="button"
            class={buttonClass}
            onclick={() => void chooseBuffIcon(buffId)}
          >
            {t("skillMonitor.buff.icon.choose")}
          </button>
          <button
            type="button"
            class={buttonClass}
            disabled={!hasBuffIconOverride(buffId)}
            onclick={() => void resetBuffIcon(buffId)}
          >
            {t("skillMonitor.buff.icon.reset")}
          </button>
        </div>
      </div>
    {/if}
  </div>

  {#if members.length > 0}
    <div class={sectionClass}>
      <div class="flex items-baseline gap-2">
        <span class={headingClass}>{t("buffSettings.members")}</span>
        <span class="text-muted-foreground text-[11px]">
          {t("buffSettings.membersHint")}
        </span>
      </div>
      <div class="space-y-1.5">
        {#each members as memberId (memberId)}
          <BuffSettingsEntry buffId={memberId} {page} />
        {/each}
      </div>
    </div>
  {/if}

  {#if alertable}
    <div class={sectionClass}>
      <span class={headingClass}>{t("buffSettings.alert")}</span>
      {#if rule}
        <div class="flex flex-wrap items-end gap-3">
          <label class="text-muted-foreground flex flex-col gap-1 text-xs">
            {t("skillMonitor.buff.alert.threshold", {
              seconds: rule.thresholdSeconds,
            })}
            <BuffAlertThresholdInput
              class="border-border/60 bg-background/60 text-foreground w-24 rounded-md border px-2 py-1 text-sm"
              value={rule.thresholdSeconds}
              onCommit={(thresholdSeconds) =>
                page.setAlert(buffId, { thresholdSeconds })}
            />
          </label>
          <ColorField
            label={t("skillMonitor.buff.alert.highlightColor")}
            value={rule.highlightColor}
            onchange={(highlightColor) =>
              page.setAlert(buffId, { highlightColor })}
          />
          <label class="text-foreground flex items-center gap-2 pb-1 text-xs">
            <input
              type="checkbox"
              class="accent-primary"
              checked={rule.flash}
              onchange={(event) =>
                page.setAlert(buffId, { flash: event.currentTarget.checked })}
            />
            {t("skillMonitor.buff.alert.flash")}
          </label>
          <button
            type="button"
            class="{buttonClass} hover:border-destructive/50 hover:text-destructive"
            onclick={() => page.setAlert(buffId, null)}
          >
            {t("buffSettings.alertRemove")}
          </button>
        </div>
      {:else}
        <div>
          <button
            type="button"
            class={buttonClass}
            onclick={() => page.setAlert(buffId, {})}
          >
            {t("buffSettings.alertAdd")}
          </button>
        </div>
      {/if}
    </div>
  {:else if voiceSubject}
    <p class="text-muted-foreground text-xs">
      {t("buffSettings.voiceOnlyAlertNote")}
    </p>
  {/if}

  {#if voiceSubject}
    <div class={sectionClass}>
      <span class={headingClass}>{t("monitorUi.voice")}</span>
      <VoiceBindingControl subject={voiceSubject} />
    </div>
  {:else}
    <p class="text-muted-foreground text-xs">{t(page.watchFirstKey)}</p>
  {/if}
</div>
