<script lang="ts">
  /**
   * @file Settings file picker component for importing files (images, fonts)
   */
  import { pickFiles } from "$lib/file-picker";
  import { toast } from "svelte-sonner";
  import UploadIcon from "virtual:icons/lucide/upload";
  import XIcon from "virtual:icons/lucide/x";
  import { t } from "$lib/i18n/index.svelte";

  interface Props {
    label: string;
    description?: string;
    value: string;
    kind: "font" | "background";
    onchange: (dataUrl: string, fileName: string) => void;
    onclear: () => void;
  }

  let { label, description, value, kind, onchange, onclear }: Props =
    $props();

  let fileName = $state("");
  let isLoading = $state(false);

  // Extract filename from value if it's a data URL with name
  $effect(() => {
    if (!value) {
      fileName = "";
    }
  });

  async function handleFileSelect() {
    isLoading = true;
    try {
      const [file] = await pickFiles(kind);
      if (!file) return;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      onchange(dataUrl, file.name);
      fileName = file.name;
    } catch (error) {
      console.error("File selection failed", error);
      toast.error(t("settings.controls.fileReadFailed"));
    } finally {
      isLoading = false;
    }
  }

  function handleClear() {
    fileName = "";
    onclear();
  }
</script>

<div
  class="flex items-center justify-between py-2.5 px-3 min-h-[48px] rounded-lg hover:bg-popover/40 transition-colors gap-4"
>
  <div class="flex flex-col min-w-0 flex-1">
    <span class="text-sm font-medium text-foreground">{label}</span>
    {#if description}
      <span class="text-xs text-muted-foreground mt-0.5">{description}</span>
    {/if}
  </div>

  <div class="flex items-center gap-2 shrink-0">
    {#if value || fileName}
      <span class="text-xs text-muted-foreground max-w-[150px] truncate">
        {fileName || t("settings.controls.fileLoaded")}
      </span>
      <button
        type="button"
        class="p-1.5 rounded-md hover:bg-destructive/20 text-muted-foreground hover:text-destructive transition-colors"
        onclick={handleClear}
        title={t("settings.controls.fileClear")}
      >
        <XIcon class="w-4 h-4" />
      </button>
    {/if}

    <button
      type="button"
      disabled={isLoading}
      onclick={handleFileSelect}
      class="flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted hover:bg-muted/80 text-foreground text-sm font-medium cursor-pointer transition-colors"
    >
      <UploadIcon class="w-4 h-4" />
      <span
        >{value || fileName
          ? t("settings.controls.fileChange")
          : t("settings.controls.fileBrowse")}</span
      >
    </button>
  </div>
</div>
