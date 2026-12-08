<script lang="ts">
  import { untrack } from "svelte";
  import * as Dialog from "$lib/components/ui/dialog";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import { profileDisplayName } from "$lib/profile-switcher-utils";
  import type { LoadoutPart } from "$lib/loadout-lifecycle";
  import {
    fillableProfiles,
    invalidNameField,
    saveLoadoutNames,
    type LoadoutNameEditor,
  } from "$lib/loadout-names";

  let {
    editor,
    open = $bindable(false),
    returnFocus,
  }: {
    editor: LoadoutNameEditor;
    open: boolean;
    returnFocus: () => void;
  } = $props();

  // The page mounts a fresh, keyed editor for each opening.
  let draft = $state(untrack(() => ({ ...editor.names })));
  let touched = $state<Partial<Record<LoadoutPart, boolean>>>({});
  let submitted = $state(false);
  let stale = $state(false);
  let filledCount = $state<number | null>(null);
  let nameInput = $state<HTMLInputElement | null>(null);
  const prefix = $props.id();
  const eligible = $derived(fillableProfiles(editor, touched));
  const invalid = $derived(submitted ? invalidNameField(editor, draft) : null);
  const dirty = $derived(
    draft.loadout.trim() !== editor.names.loadout ||
      editor.profiles.some(
        ({ kind }) => draft[kind].trim() !== editor.names[kind],
      ),
  );

  function fill() {
    for (const { kind } of eligible) {
      draft[kind] = t("loadout.names.pattern", {
        name: draft.loadout.trim(),
        kind: t(`loadout.names.${kind}`),
      });
    }
    filledCount = eligible.length;
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    if (stale || !dirty) return;
    submitted = true;
    const field = invalidNameField(editor, draft);
    if (field) {
      document.getElementById(`${prefix}-${field}`)?.focus();
      return;
    }
    if (!saveLoadoutNames(editor, draft)) {
      stale = true;
      return;
    }
    open = false;
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content
    class="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg"
    onOpenAutoFocus={(event) => {
      event.preventDefault();
      nameInput?.focus();
      nameInput?.select();
    }}
    onCloseAutoFocus={(event) => {
      event.preventDefault();
      returnFocus();
    }}
    onEscapeKeydown={(event) => {
      if (event.isComposing || event.keyCode === 229) event.preventDefault();
    }}
  >
    <Dialog.Header class="px-5 pt-5 pb-3">
      <Dialog.Title>{t("loadout.names.title")}</Dialog.Title>
      <Dialog.Description class="break-words"
        >{editor.names.loadout}</Dialog.Description
      >
    </Dialog.Header>
    <form onsubmit={save} novalidate class="flex min-h-0 flex-col">
      <div class="min-h-0 space-y-4 overflow-y-auto px-5 pt-1 pb-4">
        <div class="grid gap-1.5">
          <label class="text-sm font-medium" for={prefix + "-loadout"}
            >{t("loadout.names.loadout")}</label
          >
          <Input
            id={prefix + "-loadout"}
            required
            bind:ref={nameInput}
            bind:value={draft.loadout}
            aria-invalid={invalid === "loadout"}
            aria-describedby={invalid === "loadout"
              ? prefix + "-error"
              : undefined}
            oninput={() => (filledCount = null)}
          />
          {#if invalid === "loadout"}
            <p
              id={prefix + "-error"}
              role="alert"
              class="text-destructive text-xs"
            >
              {t("loadout.page.namePrompt")}
            </p>
          {/if}
        </div>
        <section
          class="space-y-2.5 border-t pt-3"
          aria-labelledby={prefix + "-profiles"}
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 id={prefix + "-profiles"} class="text-sm font-medium">
              {t("loadout.names.profiles")}
            </h3>
            <Button
              variant="outline"
              size="sm"
              disabled={!draft.loadout.trim() || !eligible.length}
              onclick={fill}
            >
              {t("loadout.names.fill")}
            </Button>
          </div>
          {#each editor.profiles as row (row.kind)}
            {@const fieldId = prefix + "-" + row.kind}
            {@const description = [
              row.sharedWith.length ? fieldId + "-shared" : "",
              invalid === row.kind ? prefix + "-error" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            <div
              class="grid min-w-0 gap-1.5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-baseline sm:gap-x-3"
            >
              <label class="text-sm" for={fieldId}
                >{t(`loadout.names.${row.kind}`)}</label
              >
              <Input
                id={fieldId}
                bind:value={draft[row.kind]}
                placeholder={profileDisplayName(row.kind, "", row.index)}
                aria-invalid={invalid === row.kind}
                aria-describedby={description || undefined}
                oninput={() => {
                  touched[row.kind] = true;
                  filledCount = null;
                }}
              />
              {#if row.sharedWith.length}
                <p
                  id={fieldId + "-shared"}
                  class="text-muted-foreground text-xs break-words sm:col-start-2"
                >
                  {t("loadout.names.shared", {
                    names: new Intl.ListFormat(getLocale()).format(
                      row.sharedWith.map(({ name }) => name),
                    ),
                  })}
                </p>
              {/if}
              {#if invalid === row.kind}
                <p
                  id={prefix + "-error"}
                  role="alert"
                  class="text-destructive text-xs sm:col-start-2"
                >
                  {t("loadout.names.required")}
                </p>
              {/if}
            </div>
          {/each}
        </section>
        <p role="status" class="text-muted-foreground empty:hidden text-xs">
          {#if filledCount !== null}{t("loadout.names.filled", {
              count: filledCount,
            })}{/if}
        </p>
        {#if stale}<p role="alert" class="text-destructive text-sm">
            {t("loadout.names.stale")}
          </p>{/if}
      </div>
      <Dialog.Footer class="border-t px-5 py-3">
        <Button variant="outline" onclick={() => (open = false)}
          >{t("common.cancel")}</Button
        >
        <Button type="submit" disabled={!dirty || stale}
          >{t("common.save")}</Button
        >
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
