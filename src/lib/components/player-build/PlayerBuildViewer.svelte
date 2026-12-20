<script lang="ts">
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import {
    commands,
    type BuildPlayerCandidate,
    type HistoryPlayerBuild,
  } from "$lib/bindings";
  import { toSpecLabel } from "$lib/class-labels";
  import * as Dialog from "$lib/components/ui/dialog";
  import {
    TALENT_STAGE_SPECS,
    talentStageIconPath,
  } from "$lib/config/talent-stages";
  import {
    resolveFantasyDisplayName,
    resolveFantasyIcon,
  } from "$lib/fantasy-icons";
  import { formatDateTime, t } from "$lib/i18n/index.svelte";
  import { hideBuildIdentity } from "$lib/name-display";
  import { SETTINGS } from "$lib/settings-store";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { tick, untrack } from "svelte";
  import type { ReferenceElement } from "tippy.js";
  import type { BuildGroup, EncounterBuildTarget } from "./history";

  type Target = BuildPlayerCandidate | EncounterBuildTarget;
  let { target, onclose }: { target: Target; onclose: () => void } = $props();

  // One instance per opening. Keep the original snapshot while browsing recent builds.
  const player = untrack(() => target);
  const hideName = $derived(
    hideBuildIdentity(
      player.isLocalPlayer
        ? SETTINGS.history.general.state.showYourName
        : SETTINGS.history.general.state.showOthersName,
    ),
  );
  const opener = document.activeElement;
  const card = import("./PlayerBuildCard.svelte");
  const first = "encounterId" in player ? single(player.encounterId) : null;
  let recent = $state.raw(
    "distribution" in player ? list(player.distribution) : null,
  );
  let open = $state(true);
  let width = $state(window.innerWidth);
  let selected = $state<number | null>(null);
  let heading = $state<HTMLHeadingElement | null>(null);
  let lastRow: HTMLButtonElement;
  const compact = $derived(width < 1080);
  const inDetail = $derived(compact && selected !== null);
  const canBack = $derived(!!recent && (!!first || inDetail));

  async function single(id: number) {
    const result = await commands.getEncounterPlayerBuild(id, player.uid);
    if (result.status === "error") throw new Error(result.error);
    return result.data;
  }

  async function list(distribution: string) {
    const [result, { groupBuilds }] = await Promise.all([
      commands.listPlayerBuilds(distribution, player.uid),
      import("./history"),
    ]);
    if (result.status === "error") throw new Error(result.error);
    return { groups: groupBuilds(result.data), count: result.data.length };
  }

  function back() {
    if (inDetail) {
      selected = null;
      void tick().then(() => lastRow?.focus());
    } else if (canBack) {
      recent = null;
      selected = null;
      heading?.focus();
    } else open = false;
  }

  function visit(id: number) {
    onclose();
    if ("encounterId" in player && id === player.encounterId) return;
    void goto(`/main/dps/history/${id}${page.url.search}`);
  }

  function date(ms: number) {
    return formatDateTime(ms, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
</script>

<svelte:window bind:innerWidth={width} />

{#snippet status(message: string)}
  <p
    class="text-muted-foreground m-auto py-12 text-center text-sm"
    role="status"
  >
    {message}
  </p>
{/snippet}

{#snippet showCard(build: HistoryPlayerBuild)}
  {#await card}
    {@render status(t("history.detail.loading"))}
  {:then module}
    <module.default snapshot={build.snapshot} {hideName} />
  {:catch}
    {@render status(t("history.build.failed"))}
  {/await}
{/snippet}

{#snippet groupRow(group: BuildGroup, index: number, active: boolean)}
  {@const detail = group.latest.snapshot.detail}
  {@const spec = TALENT_STAGE_SPECS[detail.schoolId ?? 0]}
  <button
    type="button"
    class="group-row hover:bg-muted focus-visible:outline-ring flex w-full flex-col gap-2 rounded-lg border p-3 text-left text-sm focus-visible:outline-2"
    aria-pressed={active}
    onclick={(event) => {
      lastRow = event.currentTarget;
      selected = index;
      if (compact) heading?.focus();
    }}
  >
    <span class="flex w-full items-center gap-2">
      {#if spec && detail.schoolId}
        <img
          class="size-6 object-contain"
          src={talentStageIconPath(detail.schoolId)}
          alt=""
        />
      {/if}
      <strong class="truncate"
        >{spec ? toSpecLabel(spec) : t("history.build.action")} · {index +
          1}</strong
      >
      <span
        class="text-primary ml-auto shrink-0 text-xs font-medium tabular-nums"
        >{t("history.build.uses", { count: group.encounters.length })}</span
      >
    </span>
    <span class="flex w-full items-center gap-1.5">
      {#each detail.fantasies as fantasy (fantasy.skillId)}
        <img
          class="size-6 rounded"
          src={resolveFantasyIcon(fantasy.skillId).iconPath}
          alt={resolveFantasyDisplayName(fantasy.skillId)}
        />
      {/each}
      <span
        class="text-muted-foreground ml-auto text-right text-xs tabular-nums"
        >{date(group.latest.capturedAtMs)}</span
      >
    </span>
  </button>
{/snippet}

<Dialog.Root
  bind:open
  onOpenChangeComplete={(visible) => {
    if (!visible) onclose();
  }}
>
  <Dialog.Content
    class="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(860px,calc(100vw-2rem))]"
    style={recent && !compact
      ? "max-width:min(1120px, calc(100vw - 2rem))"
      : ""}
    onCloseAutoFocus={(event) => {
      event.preventDefault();
      if (!(opener instanceof HTMLElement)) return;
      // Returning focus is not a new request for the class icon's tooltip.
      const hint = (opener as ReferenceElement)._tippy;
      hint?.disable();
      opener.focus({ preventScroll: true });
      hint?.enable();
    }}
    onEscapeKeydown={(event) => {
      if (canBack) {
        event.preventDefault();
        back();
      }
    }}
    oncontextmenu={(event) => {
      event.stopPropagation();
      event.preventDefault();
      back();
    }}
  >
    <div
      class="border-border flex shrink-0 items-center gap-3 border-b py-3 pr-12 pl-4"
    >
      {#if canBack}
        <button
          type="button"
          class="hover:bg-muted rounded-md p-1.5"
          onclick={back}
          aria-label={t("history.build.back")}
        >
          <ArrowLeft class="size-4" />
        </button>
      {/if}
      <Dialog.Title
        bind:ref={heading}
        tabindex={-1}
        class="shrink-0 text-base outline-none"
      >
        {recent ? t("history.build.recent") : t("history.build.single")}
      </Dialog.Title>
      <Dialog.Description class="truncate text-sm">
        {#if hideName}
          {t("live.table.player")}{#if player.isLocalPlayer}{t(
              "history.detail.player.you",
            )}{/if}
        {:else}
          {player.name ?? ""} · #{player.uid}
          {#if "distribution" in player}
            · {player.distribution.toUpperCase()}{/if}
        {/if}
      </Dialog.Description>
    </div>
    {#if recent}
      {#await recent}
        {@render status(t("history.detail.loading"))}
      {:then data}
        {@const current = data.groups[selected ?? 0]}
        {#if current}
          <div class="flex h-[min(680px,calc(100dvh-6rem))] min-h-0">
            <aside
              class="border-border min-h-0 shrink-0 overflow-y-auto border-r p-3 {compact
                ? 'w-full'
                : 'w-64'}"
              hidden={inDetail}
            >
              <p class="text-muted-foreground mb-3 px-1 text-sm">
                {t("history.build.counts", {
                  builds: data.groups.length,
                  count: data.count,
                })}
              </p>
              <div class="space-y-2">
                {#each data.groups as group, index (group.latest.encounterId)}
                  {@render groupRow(
                    group,
                    index,
                    !compact && current === group,
                  )}
                {/each}
              </div>
            </aside>
            {#if !compact || inDetail}
              {#key current.latest.encounterId}
                <div class="min-w-0 flex-1 overflow-y-auto p-3">
                  <details class="mb-2 text-sm">
                    <summary
                      class="text-muted-foreground hover:text-foreground cursor-pointer px-1 py-1"
                    >
                      {t("history.build.lastUsed", {
                        date: date(current.latest.capturedAtMs),
                      })}
                      <span class="text-primary ml-2"
                        >{t("history.build.encounters")} ({current.encounters
                          .length})</span
                      >
                    </summary>
                    <div
                      class="bg-muted/40 mt-1 max-h-40 overflow-y-auto rounded-md p-1"
                    >
                      {#each current.encounters as entry (entry.encounterId)}
                        <button
                          type="button"
                          class="hover:bg-muted flex w-full items-center gap-2 rounded px-3 py-2"
                          onclick={() => visit(entry.encounterId)}
                        >
                          {date(entry.capturedAtMs)}
                          <span class="ml-auto"
                            >{t("history.build.openEncounter", {
                              id: entry.displayIndex,
                            })}</span
                          >
                          <ChevronRight class="size-4" />
                        </button>
                      {/each}
                    </div>
                  </details>
                  {@render showCard(current.latest)}
                </div>
              {/key}
            {/if}
          </div>
        {:else}
          {@render status(t("history.build.none"))}
        {/if}
      {:catch}
        {@render status(t("history.build.failed"))}
      {/await}
    {:else if first}
      {#await first}
        {@render status(t("history.detail.loading"))}
      {:then record}
        {#if record}
          <div class="min-h-0 overflow-y-auto p-3">
            <div class="mb-2 flex items-center justify-between px-1 text-sm">
              <span class="text-muted-foreground"
                >{date(record.capturedAtMs)}</span
              >
              {#if record.distribution}
                {@const distribution = record.distribution}
                <button
                  type="button"
                  class="text-primary hover:bg-muted flex items-center gap-1 rounded px-2 py-1 font-medium"
                  onclick={() => {
                    recent = list(distribution);
                    heading?.focus();
                  }}
                >
                  {t("history.build.recent")}<ChevronRight class="size-4" />
                </button>
              {/if}
            </div>
            {@render showCard(record)}
          </div>
        {:else}
          {@render status(t("history.build.unavailable"))}
        {/if}
      {:catch}
        {@render status(t("history.build.failed"))}
      {/await}
    {/if}
  </Dialog.Content>
</Dialog.Root>

<style>
  .group-row {
    border-color: var(--border);
  }
  .group-row[aria-pressed="true"] {
    border-color: var(--primary);
    background: color-mix(in oklab, var(--primary) 8%, transparent);
  }
</style>
