<script lang="ts">
  import { onMount } from "svelte";
  import type { CapturePreference } from "$lib/bindings";
  import SettingsDropdown from "$lib/components/settings/settings-dropdown.svelte";
  import { Button } from "$lib/components/ui/button";
  import { t } from "$lib/i18n/index.svelte";
  import { CaptureSettings } from "./capture-settings.svelte";

  const capture = new CaptureSettings();
  const status = $derived(capture.status);
  const choice = $derived(capture.choice);
  const pending = $derived(status?.pending);
  const error = $derived(
    capture.disconnected
      ? "serviceUnavailable"
      : (capture.requestError ?? status?.error),
  );
  const modes = ["auto", "winDivert", "npcap"] as const;
  const reasons = [
    "windivertMissing",
    "windivertDenied",
    "windivertBlocked",
    "windivertFailed",
    "windivertSilent",
    "npcapMissing",
    "npcapEnumeration",
    "noDevices",
    "deviceUnavailable",
    "npcapFailed",
    "saveFailed",
    "configInvalid",
    "serviceUnavailable",
    "noGameData",
  ] as const;

  onMount(() => {
    void capture.connect();
    return () => capture.dispose();
  });

  function explain(code: string) {
    const reason = reasons.find((reason) => reason === code) ?? "unknown";
    return t(`settings.network.error.${reason}`);
  }

  function method(mode: CapturePreference["mode"]) {
    if (mode === "auto") return t("settings.network.auto");
    return mode === "winDivert" ? "WinDivert" : "Npcap";
  }

  function describe(source: CapturePreference) {
    if (!source.device) return method(source.mode);
    const device = capture.devices.find((item) => item.name === source.device);
    return `${method(source.mode)} · ${device?.description || source.device}`;
  }

  const options = $derived.by(() => {
    const devices = capture.devices.map((item) => ({
      value: item.name,
      label: item.description || item.name,
    }));
    if (
      choice?.device &&
      !devices.some((item) => item.value === choice.device)
    ) {
      devices.push({ value: choice.device, label: choice.device });
    }
    return [{ value: "", label: t("settings.network.autoDevice") }, ...devices];
  });
</script>

<div
  class="border-border/60 bg-card/40 overflow-hidden rounded-lg border shadow-[inset_0_1px_0_0_rgba(255,255,255,0.02)]"
>
  <div class="space-y-4 px-4 py-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-foreground text-base font-semibold">
        {t("settings.network.packetCapture")}
      </h2>
      <Button
        variant="outline"
        size="sm"
        disabled={capture.submitting || (!status && !capture.disconnected)}
        onclick={() => void capture.apply()}
        >{t("settings.network.retry")}</Button
      >
    </div>

    <div class="space-y-1 text-sm">
      <div role="status" class="space-y-1">
        {#if pending}
          <p>
            {t("settings.network.switching", { source: describe(pending) })}
          </p>
        {:else if !capture.disconnected}
          <p>{t(`settings.network.phase.${status?.phase ?? "starting"}`)}</p>
        {/if}
        {#if status?.active}
          <p class="text-muted-foreground text-xs wrap-anywhere">
            {t("settings.network.active", { source: describe(status.active) })}
          </p>
        {/if}
        {#if status?.fallback}
          <p class="text-muted-foreground text-xs">
            {t("settings.network.fallback", {
              reason: explain(status.fallback),
            })}
          </p>
        {/if}
      </div>
      {#if error}
        <p role="alert" class="text-destructive">{explain(error)}</p>
        {#if error === "npcapMissing"}
          <a
            class="underline"
            href="https://npcap.com/"
            target="_blank"
            rel="noreferrer"
          >
            {t("settings.network.download")}
          </a>
        {/if}
      {/if}
    </div>

    <fieldset
      class="space-y-2"
      disabled={!status || capture.submitting || capture.disconnected}
    >
      <legend class="text-sm font-medium">{t("settings.network.method")}</legend
      >
      <div class="flex flex-wrap gap-2">
        {#each modes as mode (mode)}
          <Button
            size="sm"
            variant={choice?.mode === mode ? "default" : "outline"}
            aria-pressed={choice?.mode === mode}
            onclick={() => {
              if (choice?.mode !== mode)
                void capture.apply({ mode, device: null });
            }}>{method(mode)}</Button
          >
        {/each}
      </div>
      <p class="text-muted-foreground text-xs leading-relaxed">
        {t("settings.network.methodDescription")}
      </p>
    </fieldset>

    {#if choice?.mode === "npcap"}
      <div class="space-y-1">
        <div class="flex flex-wrap items-end gap-2">
          <div class="min-w-0 flex-1">
            <SettingsDropdown
              bind:selected={
                () => choice?.device ?? "",
                (value: string) =>
                  void capture.apply({ mode: "npcap", device: value || null })
              }
              disabled={capture.submitting || capture.disconnected}
              label={t("settings.network.device")}
              description={t("settings.network.deviceDescription")}
              {options}
              placeholder=""
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            class="mb-2.5"
            disabled={capture.loadingDevices}
            onclick={() => void capture.refreshDevices()}
            >{t(
              capture.loadingDevices
                ? "settings.network.deviceLoading"
                : "settings.network.refresh",
            )}</Button
          >
        </div>
        {#if !capture.submitting && !capture.loadingDevices && !error && (capture.deviceError || !capture.devices.length)}
          <p role="alert" class="text-destructive px-3 text-xs">
            {explain(capture.deviceError ? "npcapEnumeration" : "noDevices")}
          </p>
        {/if}
      </div>
    {/if}
  </div>
</div>
