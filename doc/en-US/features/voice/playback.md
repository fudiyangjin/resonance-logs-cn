# Playback and alerts

This page explains how announcements are queued and played in real combat, how to include the fantasy tier in your text, and the match alerts for when you are queueing for dungeons.

## Playback settings

In **{{ui:routes.tools.voice}} → {{ui:voice.tabs.overview}}**:

- **{{ui:voice.overview.enabled}}**: the master switch. When it is off, no announcement plays.
- The **Volume** slider controls announcements, countdowns and previews. The lower half of the slider is unchanged. At 70% you get the previous maximum volume. At 90% and 100% the playback gain rises to 1.5× and 1.75× that level. The player automatically limits loud peaks to avoid clipping.
- **{{ui:voice.overview.stopPlayback}}** (top right of the page, on every tab): stops what is playing right now (previews included) and drops anything queued; later announcements play as usual.
- The model files, generation acceleration and the generation engine's status are under **{{ui:voice.tabs.advanced}}**.

When you generate announcements with a local model, a cloud voice or a custom HTTP service, the app adjusts each clip toward −18 LUFS. Recordings with high peaks may sound a little quieter to prevent distortion. For clips shorter than 0.4 seconds, the app only lowers the volume if peaks are too high. Speech rate and pauses stay the same.

Existing announcements and imported recordings play at the new volume immediately. You only need to regenerate a clip to apply the loudness adjustment used during generation. The slider leaves original recordings and voice cloning references unchanged.

When a countdown digit overlaps an announcement, the app briefly lowers the announcement so you can hear the digit clearly. It detects digits before applying the volume setting, so turning up the slider won’t make faint background noise trigger the reduction. The volume returns smoothly during pauses and when the countdown ends.

The player also checks for peaks between samples in the mixed audio. If the combined signal could clip, the player lowers the announcement first. This protection also applies to existing recordings.

## Priority and queue

Several announcements may trigger at the same time in combat. Each announcement can have a **{{ui:voice.binding.priority}}**:

| Level                                                                            | Suggested use                                                    |
| -------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **{{ui:voice.binding.priority.default}}**                                        | Unimportant hints                                                |
| **{{ui:voice.binding.priority.low}}** / **{{ui:voice.binding.priority.medium}}** | Routine rotation reminders, such as a buff being ready           |
| **{{ui:voice.binding.priority.high}}**                                           | Things you must react to right away, such as a Boss's big attack |
| **{{ui:voice.binding.priority.urgent}}**                                         | Mechanics that wipe the party if ignored                         |

Announcements of the same priority never interrupt each other; they play one after another in order. Under **{{ui:voice.overview.queuePolicy}}** you can also turn on:

- **{{ui:voice.overview.queue.drop}}**: during busy moments, drops low-priority announcements waiting at the back of the queue, so alerts don't pile up and arrive later and later.
- **{{ui:voice.overview.queue.interrupt}}**: only an event with a priority **strictly higher** than the current announcement can interrupt it.

> [!TIP]
> Keep most announcements at Default or Low priority and set only the few truly critical ones to High or Urgent. Otherwise interrupting loses its meaning.

## Fantasy tier placeholder

Some buffs are applied by a fantasy, and the source fantasy has a tier from **0 to 5**. To say the tier in an announcement, put a placeholder in the custom text for **On gain / On expiry**:

| Placeholder       | Notes                                                          |
| ----------------- | -------------------------------------------------------------- |
| `${阶数}`         | Chinese form                                                   |
| `${remodelLevel}` | Equivalent to the above; easier to type on an English keyboard |

Use either token exactly as shown. At tier 5 it expands to `Tier 5` in English, `5階` in Japanese or `5阶` in Chinese, according to the announcement language. For example, “Tina ${remodelLevel} active” becomes “Tina Tier 5 active” in English. The other words stay as written.

- The placeholder works on gain and expiry for **Live Monitor Buff** and **Monster Buff**, on **{{ui:voice.binding.event.stacks}}** for your own buffs and on **{{ui:voice.binding.event.cast}}** for [teammate fantasies](../monster/status.md#teammate-cast-voice). Timed warnings, counters, Boss DBM and dungeon mechanics do not expand the tier.
- The app generates one audio clip for each tier 0–5, plus a fallback line with the placeholder removed, which is used when the tier cannot be determined.
- **Preview** plays the tier 5 example (or the highest tier without a voice of its own, when tier 5 has one); in real combat the audio is picked according to the tier detected at that moment.
- After editing the text, remember to click **{{ui:voice.bindings.generateMissing}}** in **{{ui:voice.tabs.overview}}**.

### Different voices by tier

Once one of the events above is on, **{{ui:voice.binding.tierRanges.add}}** appears below it. Each row picks a range of tiers and what those tiers say: the automatic line, custom text (which may also use the placeholder) or a phrase library reference. You can generate and preview each row separately. Automatic and custom lines have their own language and voice settings. “Use default” follows the global announcement language.

For example, to say "Tina is up" at tiers 0–4 and "Max Tina" at tier 5: set the voice above to "Tina is up", then add a row "Tier 5 to Tier 5" with "Max Tina".

- Rows never overlap. A tier no row covers, and an unknown tier, plays the voice above. If a row applies but its selected language has no audio yet, that tier stays silent.
- Row text without the placeholder is one audio clip for all its tiers; with it, one clip per tier.
- The tier is taken when the buff appears, gains stacks or expires, or when the teammate casts. A buff refreshed by a higher tier while it is still up does not trigger another gain announcement.
- Exported loadouts and shared schemes carry the rows.

Buffs whose source fantasy tier can be detected are also shown as "Name | Tier n" in the overlay, whether or not voice is configured. For a complete example, see [Example: Voice alert when Tina's CD is ready](../monitor/examples/tina-cd.md).

## Match alerts

**{{ui:voice.tabs.alerts}}** can keep you informed of your dungeon queue while you are tabbed out of the game. The three notifications can be turned on separately:

| Notification                             | When it triggers                               | Preset broadcast text                   |
| ---------------------------------------- | ---------------------------------------------- | --------------------------------------- |
| **{{ui:voice.alerts.matchReady.title}}** | A match has been found and you need to confirm | {{ui:voice.alerts.autoText.matchReady}} |
| **{{ui:voice.alerts.readyCheck.title}}** | The party leader starts a ready check          | {{ui:voice.alerts.autoText.readyCheck}} |
| **{{ui:voice.alerts.teamVote.title}}**   | The party starts a vote to enter the dungeon   | {{ui:voice.alerts.autoText.teamVote}}   |

All three alerts include recordings in English, Japanese and Chinese. Turn on **{{ui:voice.overview.enabled}}** and choose **{{ui:voice.binding.generationLanguage}}** for each preset alert. The recordings work immediately without a model. Generate audio first if you change to custom text.

## Examples

- [Hear "match found" while queueing AFK](./examples/match-found.md)
