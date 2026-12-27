<script lang="ts">
  import { writeText } from "@tauri-apps/plugin-clipboard-manager";
  import { toast } from "svelte-sonner";
  import BookOpen from "virtual:icons/lucide/book-open";
  import Copy from "virtual:icons/lucide/copy";
  import ExternalLink from "virtual:icons/lucide/external-link";
  import Play from "virtual:icons/lucide/play";
  import { Button } from "$lib/components/ui/button";
  import { getLocale, t } from "$lib/i18n/index.svelte";
  import { INTRO_VIDEO_URLS, USER_GUIDE_URLS } from "$lib/i18n/locales";
  import { community, partners } from "./project-community";

  const locale = $derived(getLocale());

  async function copyGroupNumber() {
    try {
      await writeText(community.qqGroup);
      toast.success(t("appSettings.about.copied"));
    } catch {
      toast.error(t("appSettings.about.copyFailed"));
    }
  }
</script>

<div class="space-y-3">
  <section class="border-border/60 bg-card/40 rounded-lg border p-4">
    <h2 class="mb-1 text-base font-semibold">{t("appSettings.about.intro")}</h2>
    <p class="text-muted-foreground text-sm">{t("appSettings.about.introDescription")}</p>
    <div class="mt-3 flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        href={INTRO_VIDEO_URLS[locale]}
        target="_blank"
        rel="noreferrer"
      >
        <Play aria-hidden="true" />
        {t("appSettings.about.watchVideo")}
        <ExternalLink aria-hidden="true" />
      </Button>
      <Button
        size="sm"
        variant="outline"
        href={USER_GUIDE_URLS[locale]}
        target="_blank"
        rel="noreferrer"
      >
        <BookOpen aria-hidden="true" />
        {t("appSettings.about.openGuide")}
        <ExternalLink aria-hidden="true" />
      </Button>
    </div>
  </section>

  <section class="border-border/60 bg-card/40 rounded-lg border p-4">
    <h2 class="mb-3 text-base font-semibold">{t("appSettings.about.partners")}</h2>
    <ul class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,11rem),1fr))] gap-2">
      {#each partners as username (username)}
        <li>
          <a
            href={`https://github.com/${username}`}
            target="_blank"
            rel="noreferrer"
            class="group hover:bg-muted/60 focus-visible:ring-ring flex items-center gap-3 rounded-md p-2 focus-visible:ring-2"
          >
            <img
              src={`/images/partners/${username}.webp`}
              alt=""
              width="40"
              height="40"
              class="size-10 shrink-0 rounded-full"
            />
            <span class="text-sm font-medium underline-offset-4 group-hover:underline">
              {username}
            </span>
          </a>
        </li>
      {/each}
    </ul>
  </section>

  <section class="border-border/60 bg-card/40 rounded-lg border px-4 py-3">
    <h2 class="mb-1 text-base font-semibold">{t("appSettings.about.community")}</h2>
    <div class="flex flex-wrap items-center justify-between gap-2 py-3">
      <div>
        <p class="text-sm font-medium">{t("appSettings.about.qqGroup")}</p>
        <p class="text-muted-foreground select-text font-mono text-sm">{community.qqGroup}</p>
      </div>
      <Button size="sm" variant="outline" onclick={copyGroupNumber}>
        <Copy aria-hidden="true" />
        {t("appSettings.about.copyGroup")}
      </Button>
    </div>
    <div class="border-border/60 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
      <div>
        <p class="text-sm font-medium">{t("appSettings.about.discordChannel")}</p>
        <p class="text-muted-foreground select-text font-mono text-sm">{community.discordChannel}</p>
      </div>
      <Button size="sm" variant="outline" href={community.discordInvite} target="_blank" rel="noreferrer">
        {t("appSettings.about.joinDiscord")}
        <ExternalLink aria-hidden="true" />
      </Button>
    </div>
  </section>
</div>
