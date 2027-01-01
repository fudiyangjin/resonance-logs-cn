<script lang="ts" module>
  import type { MarketImageRef } from "$lib/bindings";

  /** A screenshot in the editor: uploaded, with a picture to show for it. */
  export type EditorImage = {
    ref: MarketImageRef;
    /** The thumbnail as a data URL (just added) or the server's thumbnail. */
    url: string;
  };
</script>

<script lang="ts">
  /**
   * Screenshots of a public share: pick files, drop them, or paste one
   * (Ctrl+V after Win+Shift+S). Each is re-encoded as WebP in memory and
   * uploaded at once; the list is what the share will show, in order.
   */
  import { pickFiles } from "$lib/file-picker";
  import { toast } from "svelte-sonner";
  import ChevronLeftIcon from "virtual:icons/lucide/chevron-left";
  import ChevronRightIcon from "virtual:icons/lucide/chevron-right";
  import ImagePlusIcon from "virtual:icons/lucide/image-plus";
  import LoaderIcon from "virtual:icons/lucide/loader-circle";
  import XIcon from "virtual:icons/lucide/x";
  import { commands } from "$lib/bindings";
  import { Button } from "$lib/components/ui/button";
  import { t } from "$lib/i18n/index.svelte";
  import { blobBase64, encodeScreenshot, MAX_IMAGES } from "$lib/share/images";
  import { marketErrorText } from "$lib/share/market";

  let {
    images = $bindable([]),
    uploading = $bindable(false),
  }: {
    images: EditorImage[];
    /** Pictures are still uploading: the list is not final yet. */
    uploading?: boolean;
  } = $props();

  /** Pictures being encoded and uploaded (shown as placeholders). */
  let pending = $state(0);
  let dragging = $state(false);

  let picking = $state(false);

  async function pickFile() {
    picking = true;
    try {
      const room = MAX_IMAGES - images.length - pending;
      const files = await pickFiles("screenshot", room, () =>
        toast.error(t("share.market.images.tooMany", { max: MAX_IMAGES })),
      );
      await add(files);
    } catch (error) {
      console.error("File selection failed", error);
      toast.error(t("settings.controls.fileReadFailed"));
    } finally {
      picking = false;
    }
  }

  async function add(files: readonly File[]) {
    const pictures = files.filter((file) => file.type.startsWith("image/"));
    if (pictures.length === 0) return;
    const room = MAX_IMAGES - images.length - pending;
    if (room <= 0) {
      toast.error(t("share.market.images.tooMany", { max: MAX_IMAGES }));
      return;
    }
    const batch = pictures.slice(0, room);
    if (pictures.length > room) toast.error(t("share.market.images.tooMany", { max: MAX_IMAGES }));
    pending += batch.length;
    uploading = true;
    for (const file of batch) {
      try {
        await upload(file);
      } catch (error) {
        console.error("[share] screenshot upload failed", error);
      } finally {
        pending -= 1;
        uploading = pending > 0;
      }
    }
  }

  async function upload(file: File) {
    let encoded;
    try {
      encoded = await encodeScreenshot(file);
    } catch (error) {
      console.warn("[share] screenshot encoding failed", error);
      toast.error(t("share.market.images.unreadable"));
      return;
    }
    const thumb = await blobBase64(encoded.thumb);
    const result = await commands.marketUploadImage(await blobBase64(encoded.full), thumb);
    if (result.status === "error") {
      toast.error(marketErrorText(result.error));
      return;
    }
    if (images.some((image) => image.ref.full === result.data.full)) return;
    // A data URL needs no releasing, whichever component keeps the list.
    images = [...images, { ref: result.data, url: `data:image/webp;base64,${thumb}` }];
  }

  function move(index: number, by: number) {
    const next = [...images];
    const [image] = next.splice(index, 1);
    if (!image) return;
    next.splice(index + by, 0, image);
    images = next;
  }

  function remove(index: number) {
    images = images.filter((_, i) => i !== index);
  }

  /** A pasted picture anywhere while the editor is shown; text pastes pass. */
  function paste(event: ClipboardEvent) {
    const files = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith("image/"));
    if (files.length === 0) return;
    event.preventDefault();
    void add(files);
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    void add([...(event.dataTransfer?.files ?? [])]);
  }
</script>

<svelte:window onpaste={paste} />

<div
  class="space-y-2 rounded-lg p-1 transition-colors {dragging ? 'bg-primary/10 ring-primary ring-2' : ''}"
  role="group"
  aria-label={t("share.market.images.label")}
  ondragover={(event) => {
    event.preventDefault();
    dragging = true;
  }}
  ondragleave={(event) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) dragging = false;
  }}
  ondrop={drop}
>
  <div class="flex flex-wrap gap-2">
    {#each images as image, index (image.ref.full)}
      <div class="border-border/60 group relative overflow-hidden rounded border">
        <img src={image.url} alt={t("share.market.images.alt", { index: index + 1 })} class="h-24 w-auto" />
        {#if index === 0}
          <span class="bg-primary text-primary-foreground absolute top-1 left-1 rounded px-1.5 text-[10px] leading-4">
            {t("share.market.images.cover")}
          </span>
        {/if}
        <div class="absolute inset-x-0 bottom-0 flex justify-between bg-black/60 p-0.5">
          <button
            type="button"
            class="flex h-6 w-6 items-center justify-center rounded text-white hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-30"
            disabled={index === 0}
            aria-label={t("share.market.images.left")}
            onclick={() => move(index, -1)}><ChevronLeftIcon class="h-4 w-4" aria-hidden="true" /></button
          >
          <button
            type="button"
            class="flex h-6 w-6 items-center justify-center rounded text-white hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            aria-label={t("share.market.images.remove")}
            onclick={() => remove(index)}><XIcon class="h-4 w-4" aria-hidden="true" /></button
          >
          <button
            type="button"
            class="flex h-6 w-6 items-center justify-center rounded text-white hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-30"
            disabled={index === images.length - 1}
            aria-label={t("share.market.images.right")}
            onclick={() => move(index, 1)}><ChevronRightIcon class="h-4 w-4" aria-hidden="true" /></button
          >
        </div>
      </div>
    {/each}
    {#each Array.from({ length: pending }, (_, i) => i) as slot (slot)}
      <div
        class="border-border/60 bg-muted/30 text-muted-foreground flex h-24 w-40 flex-col items-center justify-center gap-1 rounded border text-xs"
        aria-busy="true"
      >
        <LoaderIcon class="h-4 w-4 animate-spin" aria-hidden="true" />
        {t("share.market.images.uploading")}
      </div>
    {/each}
    {#if images.length + pending < MAX_IMAGES}
      <button
        type="button"
        class="border-border/60 text-muted-foreground hover:border-primary/60 hover:text-foreground focus-visible:ring-ring flex h-24 w-40 flex-col items-center justify-center gap-1 rounded border border-dashed text-xs focus-visible:ring-2 focus-visible:outline-none"
        disabled={picking}
        onclick={pickFile}
      >
        <ImagePlusIcon class="h-5 w-5" aria-hidden="true" />
        {dragging ? t("share.market.images.drop") : t("share.market.images.add")}
      </button>
    {/if}
  </div>
  <p class="text-muted-foreground text-xs">{t("share.market.images.hint", { max: MAX_IMAGES })}</p>
  {#if images.length > 0}
    <Button size="sm" variant="ghost" class="h-6 px-1 text-xs" onclick={() => (images = [])}>
      {t("share.market.images.clear")}
    </Button>
  {/if}
</div>
