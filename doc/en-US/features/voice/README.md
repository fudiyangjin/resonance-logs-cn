# Voice Announcements

**{{ui:routes.tools.voice}}** can alert you by voice at key moments: Tina's CD is ready, a vulnerability debuff is about to fall off, the Boss is about to use its big attack, a match has been found and needs confirming... so you don't have to keep staring at the overlays.

New installations use **{{ui:voice.cloud.calm}}**. The service chooses the voice. Generating speech sends your text to a third-party AI speech service. Previews and combat playback use the saved audio on your device. Updates keep your selection.

## How it works

Voice announcements take two steps:

1. **Decide when to announce and what to say**: on feature pages such as Buff, Skill CD and Monster Monitor, bind an announcement line to an event.
2. **Turn the text into sound**. Generate announcements with cloud speech, a local model or a configured HTTP service, or import a recording. See [Voices and phrases](./voices.md).

## Quick start

1. In **{{ui:voice.tabs.overview}}**, turn on **{{ui:voice.overview.enabled}}** and adjust the volume.
2. If you use **{{ui:voice.cloud.calm}}**, skip to the next step. You can switch voices in **{{ui:voice.tabs.voices}}**. Only local generation requires a model download. For that option, open **{{ui:voice.tabs.advanced}} → {{ui:voice.model.title}}**, choose a download source and click **{{ui:voice.model.install}}**.
3. Bind an announcement on a feature page (see below).
4. Return to **{{ui:voice.tabs.overview}}** and click **{{ui:voice.bindings.generateMissing}}** to start.
5. Click **{{ui:voice.bindings.tryPlay}}** to listen. If it sounds right, you're ready to play.

![Broadcast switch and volume](../../../shared/img/voice/v0.4/overview.en-US.png)


> [!TIP]
> For local generation, leave **{{ui:voice.backend.title}}** (under **{{ui:voice.tabs.advanced}}**) at **{{ui:voice.backend.auto}}**. Generation is much faster if your graphics card supports Vulkan. If it shows **{{ui:voice.backend.missing}}**, install the Vulkan runtime and click **{{ui:voice.overview.status.refresh}}**, or switch to CPU.

## Choose a language for each announcement

In **{{ui:voice.tabs.overview}}**, **{{ui:voice.overview.defaultLanguage}}** starts on “Use app language”. You can also choose Chinese, Japanese or English. To hear just one buff in Japanese, leave the default alone and set **{{ui:voice.binding.generationLanguage}}** to **{{ui:voice.language.jaJP}}** on that buff’s event.

- With **{{ui:voice.binding.source.auto}}**, check the text preview before generating. When Rescue activates, the Japanese line reads “救護が発動”. Your own aliases stay as written.
- With **{{ui:voice.binding.source.custom}}**, enter the Japanese words you want to hear, such as “ティナ、準備完了”. The app sends your text and selected language to the speech service. It does not detect or translate the text.
- With **{{ui:voice.binding.source.phrase}}**, the announcement uses the saved phrase’s language and audio.

If the new language has no audio yet, the announcement and its countdown stay silent. Click **{{ui:voice.binding.generate}}** or go to **{{ui:voice.tabs.overview}}** and click **{{ui:voice.bindings.generateMissing}}**. Select “Use default” to follow the global setting again.

## Binding announcements on feature pages

For example, open **{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.customPanel}}** and click **{{ui:buffSettings.settings}}** on the Thunderwind Power row.

![Configuring announcements in the Buff Monitor](../../../shared/img/voice/v0.4/bind.en-US.png)

1. Add the buff to a display area, then open the settings on its row.
2. Tick the events: **{{ui:voice.binding.event.gained}}**, **{{ui:voice.binding.event.expiring}}**, **{{ui:voice.binding.event.lost}}**.
3. Choose a text source for each event:
   - **{{ui:voice.binding.source.auto}}**: generated automatically from the name and event, for example "Tina expired".
   - **{{ui:voice.binding.source.custom}}**: write your own, for example "Tina's ready". Fantasy buffs can also include the tier; see [Fantasy tier placeholder](./playback.md#fantasy-tier-placeholder).
   - **{{ui:voice.binding.source.phrase}}**: pick an existing phrase from the phrase library, including audio you imported yourself.
4. Set **{{ui:voice.binding.priority}}** if needed, then click **{{ui:voice.binding.tryPlay}}**. If it shows **{{ui:voice.binding.pendingGeneration}}**, the audio hasn't been generated yet.

Everywhere you can bind announcements:

| Location | Available events | Examples |
| --- | --- | --- |
| [Live Monitor · Buff](../monitor/buff.md) | On gain / x seconds left / On expiry / On stacking (from N stacks, once or every stack) | [Voice reminder when Tina's CD is ready](../monitor/examples/tina-cd.md) |
| [Live Monitor · Skill CD](../monitor/skill-cd.md) | On cast / On ready / x seconds before ready | — |
| [Live Monitor · Custom panel counters](../monitor/custom-panel.md) | On reaching target / x seconds left for timed slots | — |
| [Monster Monitor · Buff](../monster/buff.md) | On gain / x seconds left / On expiry | [Watch the vulnerability you applied](../monster/examples/vulnerability.md) |
| [Monster Monitor · Boss DBM](../monster/boss-dbm.md) | On trigger / x seconds left | [Give a Boss skill an alias and a voice warning](../monster/examples/boss-alias.md) · [Warn with your own sound effect](./examples/custom-sfx.md) |
| [Monster Monitor · Entity duration](../monster/entity-duration.md) | On appear / x seconds left / On disappear | [Show the Scythe Cart's remaining time](../monster/examples/scythe-cart.md) |
| [Monster Monitor · Monster skills](../monster/monster-skill.md) | On trigger | — |
| [Monster Monitor · Battle roster skills](../monster/roster.md) | On cast / x seconds before ready | — |
| [Monster Monitor · Teammate fantasies](../monster/status.md#teammate-cast-voice) | On cast (can differ by tier) | — |
| [Dungeon Mechanics · Mechanic voice announcements](../minimap/README.md#mechanic-voice-announcements) | The mechanics supported for each dungeon | [Minimap setup before a raid's first clear](../minimap/examples/raid-setup.md) |
| [{{ui:voice.tabs.alerts}}](./playback.md#match-alerts) | Match found / Ready check / Dungeon vote | [Hear "match found" while queueing AFK](./examples/match-found.md) |

A few things to note:

- Skill announcements only cover your own character; the skill doesn't need to be in the Skill CD monitor. For skills with multiple charges, "ready" is announced **every time a charge comes back**, and "x seconds before ready" applies to each charge too.
- "x seconds left" and "x seconds before ready" **start** speaking with x seconds left by default. Two switches next to the seconds, both off by default, change that:
  - **{{ui:voice.binding.finishBefore}}**: start earlier by the length of the audio, so it has **finished** with x seconds left (a 3-second line set to 5 seconds starts with 8 seconds left). Until the audio is generated its length is unknown, so it is not moved.
  - **{{ui:voice.binding.countdown}}**: after the line, count the seconds down, each digit on its own second, from 10 at most. Together with the previous switch the count starts at x; on its own it starts at the whole seconds left once the line is over (a 3-second line set to 5 seconds is followed by "2, 1"). The countdown uses the language of the announcement. The app includes digits in all three languages. To hear them in your own voice, go to **{{ui:voice.countdown.title}}** at the bottom of **{{ui:voice.tabs.voices}}**, set **{{ui:voice.countdown.source}}** to **{{ui:voice.countdown.source.custom}}** and generate them. Your digits are kept apart from the preset ones, so you can switch back to **{{ui:voice.binding.source.preset}}** at any time; a missing digit uses the preset in the same language.
  - A countdown plays **over** other announcements; neither waits for the other. Only one countdown counts at a time, and a higher-priority one can take over.
  - A countdown follows the real remaining time: when the buff is refreshed, the cooldown is reduced or the mechanic re-triggers, the remaining digits stop at once, and the line and the count play again when the new time reaches x seconds. If the target is gone, the count just stops.
- "x seconds left" and "x seconds before ready": if an update (a cooldown reduction, a shortened buff, a re-triggered mechanic) makes the remaining time jump just past x seconds (by no more than 1.5 seconds), the announcement plays right away. Nothing is played if it jumped further (set to 5 seconds with only 3 left) or has already ended, or if the line waited more than 1.5 seconds behind another one. If the remaining time is already below x seconds when it first appears, nothing is announced.
- The "x seconds left" event for an entity requires a duration to be set for the entry; if the entity disappears early, only "disappear" is announced.
- Entity announcements are stored by entity ID, so changing the scope (Self only / Any) keeps them. Clicking **{{ui:hudDomain.toggle.hide}}** on the Monster Monitor page only hides the overlay; entity announcements keep working.
- An announcement lives as long as its target: deleting an entity or DBM entry, or removing a buff from the monitor lists deletes its announcement settings too. Skill announcements have their own list, which is cleared when you switch class on the Skill CD page. This only affects the current profile; announcements for the same target in other profiles are untouched.

## Announcement overview

The top of the **{{ui:voice.tabs.overview}}** tab holds the playback settings, default voice and default language. Below it, the announcements from every feature page are grouped by source, showing each one's target, event, text source, **{{ui:voice.bindings.column.voice}}**, priority and status. To add an announcement, go to its feature page.

- When the status is **{{ui:voice.bindings.status.pending}}**, click **{{ui:voice.bindings.generateMissing}}**.
- When the voice is highlighted (**{{ui:voice.overview.filter.mismatched}}**), the audio was made with another voice; click **Regenerate in current voice** to update it. If only the default voice changes, the existing audio in that language keeps playing until you regenerate it.
- Use the filters above the list to show only announcements to generate or in another voice.
- Click "Go to…" to jump to the corresponding feature page and edit it.

> [!NOTE]
> Voice bindings are saved with their respective monitor profiles. After switching or importing a [loadout](../app/loadouts.md), check the announcement overview to make sure everything is **{{ui:voice.bindings.status.ready}}**. On a new computer you usually need to generate once more. When profiles use different text for the same target, each keeps its own audio, so switching back and forth needs no regeneration.

## FAQ

| Symptom | Solution |
| --- | --- |
| Preview says playback failed | Check whether the announcement has been generated. If it has not, check your internet connection for cloud speech or make sure the local model is installed for local generation. |
| Generation acceleration shows as unavailable | Install the Vulkan runtime and click **{{ui:voice.overview.status.refresh}}**, or switch to CPU / Auto |
| Says another voice operation is in progress | Wait for the current download or generation to finish, or cancel it and try again |
| No announceable items on the Dungeon Mechanics page | Mechanic voice has not been added for the current dungeon yet |
| Wrote `${remodelLevel}` but the tier isn't announced | See [Fantasy tier placeholder](./playback.md#fantasy-tier-placeholder) |
| Fine-tuned voice unavailable | See [Method 3: Fine-tuned voice (advanced)](./voices.md#method-3-fine-tuned-voice-advanced) |

## Examples

- [Set up a voice announcement for a buff and generate it](./examples/buff-voice.md)
