<script lang="ts">
  import { tick } from "svelte";
  import { Button } from "$lib/components/ui/button";
  import { formatDateTime, getLocale, t } from "$lib/i18n/index.svelte";
  import {
    importHistory,
    previewUndo,
    undoImport,
    persistImport,
  } from "$lib/share/history";
  let { id }: { id: string } = $props();
  let preview = $state.raw<ReturnType<typeof previewUndo>>(null);
  let removeMoved = $state(false);
  let message = $state("");
  let region = $state<HTMLElement>();
  let trigger = $state<HTMLElement | null>(null);
  let status = $state<HTMLElement>();
  async function cancel() {
    preview = null;
    message = "";
    await tick();
    trigger?.focus();
  }
  const record = $derived(importHistory().find((r) => r.id === id));
  const names = $derived(new Intl.ListFormat(getLocale()));
  async function commit(value: NonNullable<typeof preview>) {
    if (undoImport(id, removeMoved, value.token)) {
      preview = null;
      await tick();
      status?.focus();
      try {
        await persistImport();
        message = t("share.undo.done");
      } catch {
        message = t("share.history.saveFailed");
      }
    } else {
      preview = previewUndo(id, removeMoved);
      message = t("share.undo.changed");
    }
  }
  async function open() {
    removeMoved = false;
    const value = previewUndo(id);
    if (!value) return;
    if (!value.confirm && !value.blocked.length) commit(value);
    else {
      preview = value;
      await tick();
      region?.focus();
    }
  }
</script>

{#if record && !record.undone}
  {#if preview}
    <section
      bind:this={region}
      tabindex="-1"
      aria-label={t("share.undo.title")}
      class="border-border grid min-w-0 max-w-full grid-cols-1 gap-2 rounded border p-3 text-sm break-words"
    >
      {#if preview.blocked.length}
        <p>
          {t("share.undo.blocked", {
            names: names.format(
              preview.blocked.map((r) =>
                [
                  r.title,
                  r.rev && "V" + r.rev,
                  formatDateTime(r.time, {
                    dateStyle: "short",
                    timeStyle: "medium",
                  }),
                ]
                  .filter(Boolean)
                  .join(" · "),
              ),
            ),
          })}
        </p>
      {:else}
        {#if preview.keepCurrent && !preview.keptChanges}<p>
            {t("share.undo.noChanges")}
          </p>{/if}
        {#if preview.shared.length}<p>
            {t("share.import.sharedWith", {
              names: names.format(preview.shared),
            })}
          </p>{/if}
        {#if preview.keptChanges}<p>
            {t("share.undo.keep", {
              names: names.format(preview.kept) || record.title,
            })}
          </p>{/if}
        {#if preview.moved.length}
          <label class="flex items-start gap-2"
            ><input
              type="checkbox"
              checked={removeMoved}
              onchange={(e) => {
                removeMoved = e.currentTarget.checked;
                preview = previewUndo(id, removeMoved);
              }}
            />
            {t("share.undo.removeMoved", {
              names: names.format(preview.moved),
            })}</label
          >
        {/if}
        {#if preview.removeTarget}<p>
            {t("share.undo.deleteTarget", { name: preview.view.name })}
          </p>{/if}
      {/if}
      <div class="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onclick={cancel}
          >{t("common.cancel")}</Button
        >
        {#if !preview.blocked.length}<Button
            size="sm"
            class="h-auto min-w-0 max-w-full whitespace-normal py-1.5"
            onclick={() => preview && commit(preview)}
            >{t(
              preview.keepCurrent
                ? "share.undo.finishKept"
                : "share.undo.confirm",
            )}</Button
          >{/if}
      </div>
    </section>
  {:else}
    <Button bind:ref={trigger} variant="outline" size="sm" onclick={open}
      >{t("share.undo.title")}</Button
    >
  {/if}
{/if}
<p
  bind:this={status}
  tabindex="-1"
  role="status"
  class="text-muted-foreground empty:hidden text-sm"
>
  {message || (record?.undone ? t("share.undo.done") : "")}
</p>
