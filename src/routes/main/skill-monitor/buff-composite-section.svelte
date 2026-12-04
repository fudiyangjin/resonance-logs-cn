<script lang="ts">
  import ChevronDown from "virtual:icons/lucide/chevron-down";
  import BuffSearchResultGrid from "$lib/components/BuffSearchResultGrid.svelte";
  import ConfirmDialog from "$lib/components/ConfirmDialog.svelte";
  import {
    allocateBuffCompositeId,
    collectProfileBuffIds,
    ensureBuffComposites,
    isBuffCompositeId,
    isMostUrgentComposite,
    isSequenceComposite,
    MAX_BUFF_COMPOSITE_MEMBERS,
    MAX_BUFF_COMPOSITES,
    pruneUnknownCompositeRefs,
    type BuffComposite,
  } from "$lib/buff-composites";
  import { moveItem } from "$lib/list-ops";
  import {
    buffDefinitionMap,
    buffDisplayName,
    buffIconSrc,
    compositeMemberSummary,
    searchBuffs,
  } from "$lib/buff-lookup.svelte";
  import { t } from "$lib/i18n/index.svelte";
  import { pruneSkillProfileAssociations } from "$lib/profile-associations";
  import { SETTINGS } from "$lib/settings-store";

  const availableBuffMap = $derived(buffDefinitionMap());

  type Draft = {
    /** `null` while creating. */
    id: number | null;
    name: string;
    memberIds: number[];
    /** Below the member count; `undefined` requires every member. */
    minActive: number | undefined;
    iconBuffId: number | undefined;
    mode: BuffComposite["mode"];
    /** Kept while another mode is picked; saved for a sequence only. */
    showReady: boolean;
  };

  let expanded = $state(false);
  let draft = $state<Draft | null>(null);
  let memberSearch = $state("");
  let pendingDelete = $state<BuffComposite | null>(null);
  let confirmOpen = $state(false);

  const composites = $derived(
    ensureBuffComposites(SETTINGS.skillMonitor.state.buffComposites),
  );
  const memberSearchResults = $derived(searchBuffs(memberSearch));
  /** The composite ids each profile references. */
  const profileCompositeRefs = $derived(
    SETTINGS.skillMonitor.state.profiles.map((profile) =>
      [...collectProfileBuffIds(profile)].filter(isBuffCompositeId),
    ),
  );
  const canSave = $derived(
    draft !== null &&
      draft.name.trim().length > 0 &&
      draft.memberIds.length >= 2,
  );
  /** Members with a game sprite the composite can show as its icon. */
  const iconCandidateIds = $derived(
    draft?.memberIds.filter((memberId) => availableBuffMap.has(memberId)) ?? [],
  );
  /** A draft that shows a member (most urgent, sequence) has neither a
   * threshold nor an icon to pick. */
  const draftShowsMember = $derived(draft?.mode !== undefined);
  /** A sequence draft shows its members in order, so the order is editable. */
  const draftIsSequence = $derived(draft?.mode === "sequence");

  /** Thresholds below "every member" the draft can pick. */
  const thresholdOptions = $derived(
    Array.from(
      { length: Math.max(0, (draft?.memberIds.length ?? 0) - 1) },
      (_, index) => index + 1,
    ),
  );

  function conditionLabel(memberCount: number, minActive?: number): string {
    return minActive === undefined || minActive >= memberCount
      ? t("skillMonitor.buff.composite.conditionAll", { count: memberCount })
      : t("skillMonitor.buff.composite.conditionAtLeast", {
          count: minActive,
          total: memberCount,
        });
  }

  function compositeConditionLabel(composite: BuffComposite): string {
    if (isMostUrgentComposite(composite)) {
      return t("skillMonitor.buff.composite.conditionMostUrgent");
    }
    if (isSequenceComposite(composite)) {
      return composite.showReady
        ? t("skillMonitor.buff.composite.conditionSequenceReady")
        : t("skillMonitor.buff.composite.conditionSequence");
    }
    return conditionLabel(composite.memberIds.length, composite.minActive);
  }

  function parseMode(value: string): BuffComposite["mode"] {
    return value === "mostUrgent" || value === "sequence" ? value : undefined;
  }

  /** Moves a sequence member one place earlier. */
  function moveMemberEarlier(memberId: number, index: number) {
    if (!draft) return;
    draft.memberIds = moveItem(draft.memberIds, memberId, index - 1);
  }

  function referenceCount(compositeId: number): number {
    return profileCompositeRefs.filter((ids) => ids.includes(compositeId))
      .length;
  }

  function startCreate() {
    draft = {
      id: null,
      name: "",
      memberIds: [],
      minActive: undefined,
      iconBuffId: undefined,
      mode: undefined,
      showReady: false,
    };
    memberSearch = "";
  }

  function startEdit(composite: BuffComposite) {
    draft = {
      id: composite.id,
      name: composite.name,
      memberIds: [...composite.memberIds],
      minActive: composite.minActive,
      iconBuffId: composite.iconBuffId,
      mode: composite.mode,
      showReady: composite.showReady === true,
    };
    memberSearch = "";
  }

  /** Stores `next` and drops from every profile what it no longer
   * supports: references to removed composites, the voice bindings of
   * members that left. Profiles are written only when one changed. */
  function commitComposites(next: BuffComposite[]) {
    const state = SETTINGS.skillMonitor.state;
    const ids = new Set(next.map((composite) => composite.id));
    state.buffComposites = next;
    const profiles = state.profiles.map((profile) =>
      pruneSkillProfileAssociations(
        pruneUnknownCompositeRefs(profile, ids),
        next,
      ),
    );
    if (profiles.some((profile, index) => profile !== state.profiles[index])) {
      state.profiles = profiles;
    }
  }

  function closeDraft() {
    draft = null;
    memberSearch = "";
  }

  function toggleMember(buffId: number) {
    if (!draft) return;
    if (draft.memberIds.includes(buffId)) {
      draft.memberIds = draft.memberIds.filter((id) => id !== buffId);
      if (draft.iconBuffId === buffId) draft.iconBuffId = undefined;
      if (
        draft.minActive !== undefined &&
        draft.minActive >= draft.memberIds.length
      ) {
        draft.minActive = undefined;
      }
      return;
    }
    if (draft.memberIds.length >= MAX_BUFF_COMPOSITE_MEMBERS) return;
    draft.memberIds = [...draft.memberIds, buffId];
  }

  function saveDraft() {
    if (!draft || !canSave) return;
    const editingId = draft.id;
    const base = {
      id: editingId ?? allocateBuffCompositeId(composites),
      name: draft.name.trim(),
      memberIds: [...draft.memberIds],
    };
    const saved: BuffComposite =
      draft.mode === "mostUrgent"
        ? { ...base, mode: "mostUrgent" }
        : draft.mode === "sequence"
        ? {
            ...base,
            mode: "sequence",
            ...(draft.showReady ? { showReady: true } : {}),
          }
        : {
            ...base,
            ...(draft.minActive !== undefined &&
            draft.minActive < draft.memberIds.length
              ? { minActive: draft.minActive }
              : {}),
            ...(draft.iconBuffId !== undefined
              ? { iconBuffId: draft.iconBuffId }
              : {}),
          };
    commitComposites(
      editingId === null
        ? [...composites, saved]
        : composites.map((composite) =>
            composite.id === editingId ? saved : composite,
          ),
    );
    closeDraft();
  }

  function requestDelete(composite: BuffComposite) {
    pendingDelete = composite;
    confirmOpen = true;
  }

  /** Removes the composite and every profile reference to it. */
  function confirmDelete() {
    // Kept until the next request so the closing dialog keeps its text.
    const target = pendingDelete;
    if (!target) return;
    commitComposites(
      composites.filter((composite) => composite.id !== target.id),
    );
    if (draft?.id === target.id) closeDraft();
  }
</script>

<ConfirmDialog
  bind:open={confirmOpen}
  title={t("skillMonitor.buff.composite.deleteTitle", {
    name: pendingDelete?.name ?? "",
  })}
  description={t("skillMonitor.buff.composite.deleteDescription", {
    count: pendingDelete ? referenceCount(pendingDelete.id) : 0,
  })}
  confirmText={t("common.delete")}
  cancelText={t("common.cancel")}
  onconfirm={confirmDelete}
  oncancel={() => (pendingDelete = null)}
  variant="destructive"
/>

<div
  class="border-border/60 bg-card/40 rounded-lg border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
>
  <button
    type="button"
    class="hover:bg-muted/30 flex w-full items-center justify-between px-4 py-3 transition-colors"
    onclick={() => (expanded = !expanded)}
  >
    <div class="text-left">
      <h2
        class="text-foreground flex items-center gap-2 text-base font-semibold"
      >
        {t("skillMonitor.buff.composite.title")}
        {#if composites.length > 0}
          <span
            class="border-border/60 text-muted-foreground rounded-full border px-2 text-xs font-normal"
          >
            {composites.length}
          </span>
        {/if}
      </h2>
      <p class="text-muted-foreground mt-1 text-xs">
        {t("skillMonitor.buff.composite.description")}
      </p>
    </div>
    <ChevronDown
      class="text-muted-foreground h-5 w-5 shrink-0 transition-transform duration-200 {expanded
        ? 'rotate-180'
        : ''}"
    />
  </button>

  {#if expanded}
    <div class="space-y-3 px-4 pb-4">
      {#if composites.length === 0 && !draft}
        <div
          class="border-border/60 bg-muted/10 text-muted-foreground rounded-lg border border-dashed px-3 py-6 text-center text-sm"
        >
          {t("skillMonitor.buff.composite.empty")}
        </div>
      {/if}

      {#each composites as composite (composite.id)}
        <div
          class="border-border/60 bg-muted/20 flex items-start justify-between gap-3 rounded-lg border p-3"
        >
          <div class="min-w-0 space-y-1">
            <div class="text-foreground text-sm font-medium break-words">
              {composite.name}
            </div>
            <div class="text-muted-foreground text-xs break-words">
              {compositeMemberSummary(composite.id)}
            </div>
            <div class="text-muted-foreground text-xs">
              {compositeConditionLabel(composite)}
            </div>
            <div class="text-muted-foreground text-xs">
              {t("skillMonitor.buff.composite.references", {
                count: referenceCount(composite.id),
              })}
            </div>
          </div>
          <div class="flex shrink-0 gap-2">
            <button
              type="button"
              class="border-border/60 hover:bg-muted/40 min-h-9 rounded border px-3 py-1 text-xs transition-colors"
              onclick={() => startEdit(composite)}
            >
              {t("skillMonitor.buff.composite.edit")}
            </button>
            <button
              type="button"
              class="border-border/60 text-destructive hover:bg-destructive/10 min-h-9 rounded border px-3 py-1 text-xs transition-colors"
              onclick={() => requestDelete(composite)}
            >
              {t("common.delete")}
            </button>
          </div>
        </div>
      {/each}

      {#if draft}
        <div
          class="border-primary/40 bg-primary/5 space-y-3 rounded-lg border p-3"
        >
          <input
            class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-80"
            placeholder={t("skillMonitor.buff.composite.namePlaceholder")}
            value={draft.name}
            oninput={(event) => {
              if (draft) {
                draft.name = (event.currentTarget as HTMLInputElement).value;
              }
            }}
          />

          <div class="space-y-2">
            <div class="text-muted-foreground text-xs">
              {t("skillMonitor.buff.composite.members", {
                count: draft.memberIds.length,
                max: MAX_BUFF_COMPOSITE_MEMBERS,
              })}
            </div>
            {#if draft.memberIds.length > 0}
              <div class="flex flex-wrap items-center gap-2">
                {#each draft.memberIds as memberId, index (memberId)}
                  {#if draftIsSequence && index > 0}
                    <button
                      type="button"
                      class="border-border/60 text-muted-foreground hover:bg-muted/40 hover:text-foreground rounded border px-1.5 py-1 text-xs transition-colors"
                      aria-label={`${t("skillMonitor.buff.composite.moveEarlier")} ${buffDisplayName(memberId)}`}
                      title={t("skillMonitor.buff.composite.moveEarlier")}
                      onclick={() => moveMemberEarlier(memberId, index)}
                    >
                      ←
                    </button>
                  {/if}
                  <button
                    type="button"
                    class="border-primary/40 bg-primary/10 text-foreground hover:bg-destructive/10 rounded border px-2 py-1 text-xs transition-colors"
                    title={t("skillMonitor.buff.composite.removeMember")}
                    onclick={() => toggleMember(memberId)}
                  >
                    {#if draftIsSequence}{index + 1}.{/if}
                    {buffDisplayName(memberId)} ×
                  </button>
                {/each}
              </div>
            {/if}
            <input
              class="border-border/60 bg-muted/30 text-foreground placeholder:text-muted-foreground focus:ring-primary/50 w-full rounded border px-3 py-2 text-sm focus:ring-2 focus:outline-none sm:w-80"
              placeholder={t("skillMonitor.buff.composite.memberPlaceholder")}
              value={memberSearch}
              oninput={(event) =>
                (memberSearch = (event.currentTarget as HTMLInputElement)
                  .value)}
            />
            {#if memberSearch.trim().length > 0}
              <BuffSearchResultGrid
                items={memberSearchResults}
                {availableBuffMap}
                onSelect={toggleMember}
                isSelected={(buffId) =>
                  draft?.memberIds.includes(buffId) ?? false}
                getIconSrc={buffIconSrc}
              />
            {/if}
          </div>

          <label class="text-muted-foreground flex items-center gap-2 text-xs">
            <span>{t("skillMonitor.buff.composite.mode")}</span>
            <select
              class="px-2 py-1 text-xs"
              value={draft.mode ?? ""}
              onchange={(event) => {
                if (!draft) return;
                draft.mode = parseMode(
                  (event.currentTarget as HTMLSelectElement).value,
                );
              }}
            >
              <option value=""
                >{t("skillMonitor.buff.composite.modeJoint")}</option
              >
              <option value="mostUrgent">
                {t("skillMonitor.buff.composite.modeMostUrgent")}
              </option>
              <option value="sequence">
                {t("skillMonitor.buff.composite.modeSequence")}
              </option>
            </select>
          </label>

          {#if draftIsSequence}
            <label
              class="text-muted-foreground flex cursor-pointer items-center gap-2 text-xs"
            >
              <input
                type="checkbox"
                class="accent-primary"
                checked={draft.showReady}
                onchange={(event) => {
                  if (draft) draft.showReady = event.currentTarget.checked;
                }}
              />
              {t("skillMonitor.buff.composite.showReady")}
            </label>
          {/if}

          {#if draft.memberIds.length >= 2 && !draftShowsMember}
            <label
              class="text-muted-foreground flex items-center gap-2 text-xs"
            >
              <span>{t("skillMonitor.buff.composite.condition")}</span>
              <select
                class="px-2 py-1 text-xs"
                value={draft.minActive === undefined
                  ? ""
                  : String(draft.minActive)}
                onchange={(event) => {
                  if (!draft) return;
                  const value = (event.currentTarget as HTMLSelectElement)
                    .value;
                  draft.minActive = value ? Number(value) : undefined;
                }}
              >
                <option value="">
                  {conditionLabel(draft.memberIds.length)}
                </option>
                {#each thresholdOptions as minActive (minActive)}
                  <option value={String(minActive)}>
                    {conditionLabel(draft.memberIds.length, minActive)}
                  </option>
                {/each}
              </select>
            </label>
          {/if}

          {#if !draftShowsMember}
            <label
              class="text-muted-foreground flex items-center gap-2 text-xs"
            >
              <span>{t("skillMonitor.buff.composite.icon")}</span>
              <select
                class="px-2 py-1 text-xs"
                value={draft.iconBuffId === undefined
                  ? ""
                  : String(draft.iconBuffId)}
                onchange={(event) => {
                  if (!draft) return;
                  const value = (event.currentTarget as HTMLSelectElement)
                    .value;
                  draft.iconBuffId = value ? Number(value) : undefined;
                }}
              >
                <option value=""
                  >{t("skillMonitor.buff.composite.iconNone")}</option
                >
                {#each iconCandidateIds as memberId (memberId)}
                  <option value={String(memberId)}>
                    {buffDisplayName(memberId)}
                  </option>
                {/each}
              </select>
            </label>
          {/if}

          <p class="text-muted-foreground text-xs">
            {draft.mode === "mostUrgent"
              ? t("skillMonitor.buff.composite.hintMostUrgent")
              : draft.mode === "sequence"
              ? t("skillMonitor.buff.composite.hintSequence")
              : t("skillMonitor.buff.composite.hint")}
          </p>

          <div class="flex justify-end gap-2">
            <button
              type="button"
              class="border-border/60 hover:bg-muted/40 min-h-9 rounded border px-3 py-1 text-xs transition-colors"
              onclick={closeDraft}
            >
              {t("common.cancel")}
            </button>
            <button
              type="button"
              class="border-primary bg-primary text-primary-foreground min-h-9 rounded border px-3 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!canSave}
              onclick={saveDraft}
            >
              {t("skillMonitor.buff.composite.save")}
            </button>
          </div>
        </div>
      {:else if composites.length < MAX_BUFF_COMPOSITES}
        <button
          type="button"
          class="border-border/60 hover:bg-muted/40 min-h-9 rounded border px-3 py-1.5 text-sm transition-colors"
          onclick={startCreate}
        >
          {t("skillMonitor.buff.composite.new")}
        </button>
      {/if}
    </div>
  {/if}
</div>
