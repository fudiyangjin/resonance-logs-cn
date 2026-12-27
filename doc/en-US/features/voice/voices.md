# Voices and phrases

After setting up an announcement, generate its audio before playing it. New installations use **{{ui:voice.cloud.calm}}** by default. You can change the default voice at any time in **{{ui:routes.tools.voice}} → {{ui:voice.tabs.voices}}**. This page covers five audio sources and how to manage **{{ui:voice.tabs.phrases}}**.

| Method | Preparation | Result | Best for |
| --- | --- | --- | --- |
| [Local preset voice](#method-1-preset-voice) | Download the local model | Standard, stable | Generating audio on your device |
| [Cloned voice](#method-2-cloned-voice) | A 5–10 second clean vocal clip | Close to the reference audio | Anyone who wants a particular character's voice |
| [Imported audio](#method-3-import-existing-audio) | Existing audio files | Exactly the original audio | Sound effects, recordings, or not wanting TTS |
| [HTTP voice service](#method-4-http-voice-service) | A TTS you can call over HTTP | Depends on the service | Anyone with a favorite TTS, or who'd rather not run the model locally |
| [Cloud speech](#cloud-speech) | Internet access | Female voice API, language presets or your own voice | No model download |

Local presets and clones use Qwen3-TTS Base. Both sizes appear in **{{ui:voice.tabs.voices}}** and **{{ui:voice.tabs.advanced}} → {{ui:voice.model.title}}**. Cloud voices, HTTP services and imported audio work without a local model.

- **0.6B** is the default local model and downloads about 1.7 GB. Existing 0.6B installations carry over when you upgrade.
- **1.7B** is optional and downloads about 2.8 GB. You can keep both sizes installed. Choose a download source and click **{{ui:voice.model.install}}** next to the size you want. If you see **{{ui:voice.model.manualOnly}}**, go to **{{ui:voice.tabs.advanced}}**, click **{{ui:voice.model.import.action}}** for that size and select the main GGUF and the `qwen3-tts-tokenizer-f16.gguf` audio decoder together.

Click **{{ui:voice.model.use}}** to switch after installation. The app remembers your selection. If you remove the selected model, reinstall it or select the other installed model. Switching affects future local generation only. Existing recordings still play and **{{ui:voice.bindings.generateMissing}}** skips playable recordings. Regenerate an individual phrase to compare the results.

## Cloud speech

Cloud voices require no model download or API key. Generating speech sends your text to the cloud. Each clip lasts up to 7 seconds. To hear a voice, generate an announcement with it and click **{{ui:voice.bindings.tryPlay}}**. Each preview plays the file saved on your device.

### {{ui:voice.cloud.calm}}

Supports Chinese, Japanese and English. A third-party AI speech service receives the text and chooses the voice. **You can’t change it manually.** A backup voice may take over if the primary service is unavailable. Presets and uploads do not change the API voice.

### {{ui:voice.cloud.preset}}

The app requests a Chinese, Japanese or English preset for each announcement. Automatic lines use the selected language for game names, seconds and stack counts. Custom text stays as written. For Japanese text, set **{{ui:voice.binding.generationLanguage}}** to **{{ui:voice.language.jaJP}}**.

### {{ui:voice.cloud.personal}}

Each author credential supports one personal voice. Upload 5–12 seconds of clear speech without music. Only use your own voice or a recording you have permission to clone. The cloud service extracts a voice embedding from the recording and stores it with your author credential. You can make this voice the default or pin it to one announcement. Regenerate missing announcements after replacing or deleting the voice. If your credential expires or you switch identities, the app disables the previous personal clips and keeps the files. Switch back to the original identity and refresh voices to restore clips that still match the original voice revision. Imported recordings remain intact. Protect the exported credential as it also allows someone to transfer, use, replace and delete your cloud voice.

### Batch generation

Choose **{{ui:voice.bindings.generateMissing}}** on **{{ui:voice.tabs.overview}}** to fill gaps one at a time. You can change pages. Single requests take priority after the current clip. Pause finishes the current clip and still accepts single requests. Cancel keeps completed clips. Resume after repeated service or network errors. After restarting, click the button again to fill remaining gaps. Pending requests are never submitted automatically on restart.

## After changing the voice

Every clip shows the voice it was generated with, such as "Clone · Tina": in the **{{ui:voice.bindings.column.voice}}** column of the **{{ui:voice.tabs.overview}}** tab, on each row of the phrase library, and next to each announcement's generate button on the feature pages.

Changing the default voice does not regenerate existing audio; it keeps playing. Announcements whose audio is in a voice other than the one now in use are marked **{{ui:voice.overview.filter.mismatched}}**; click **Regenerate in current voice** on the **{{ui:voice.tabs.overview}}** tab to update them all at once.

If you used a local fine-tuned voice as your default, the update switches it to **{{ui:voice.voices.preset.title}}**. Other defaults stay the same. Existing clips labeled **{{ui:voice.voices.label.legacySynthesized}}** still play. When you regenerate one clip or a batch, each successful result replaces the corresponding clip. Shared loadouts include only the text of those phrases. Your external model files stay in place.

## Method 1: Preset voice

To generate audio locally, select **{{ui:voice.voices.preset.title}}** in **{{ui:voice.tabs.voices}}**, then click **{{ui:voice.bindings.generateMissing}}** on the **{{ui:voice.tabs.overview}}** tab, or tick phrases in the **{{ui:voice.tabs.phrases}}** and click **Generate with …**.

- With local presets as the default, each announcement uses the voice for its language. One batch can contain Chinese, Japanese and English. Library phrases use their saved language.
- Set **{{ui:voice.overview.defaultLanguage}}** in **{{ui:voice.tabs.overview}}**. Changing the app language leaves announcements with an explicit language unchanged.
- A specific preset chosen under **{{ui:voice.binding.generationSource}}** takes priority. Choose “Default” to let the local preset follow the announcement language again.

## Method 2: Cloned voice

All you need is one reference clip; no training required.

1. In **{{ui:voice.tabs.voices}}**, click **{{ui:voice.voices.addClone}}**, fill in **{{ui:voice.voices.clone.name}}** and click **{{ui:voice.voices.clone.pickReference}}**. You can tick **{{ui:voice.voices.clone.keepReference}}**.
2. Click **{{ui:voice.voices.clone.add}}**. The new voice becomes the default and shows **{{ui:voice.voices.badge.notGenerated}}**: the voice is extracted the first time it generates audio.
3. Click **{{ui:voice.bindings.generateMissing}}** or **Regenerate in current voice** on the **{{ui:voice.tabs.overview}}** tab, or tick phrases in the phrase library and generate them. Once that finishes, the cloned voice is saved.

> [!TIP]
> For the reference audio, pick **5–10 seconds of the character's clean (dry) voice**: only one person speaking, clear, with no background music or reverb. The cleaner the reference audio, the closer the clone.

Saved cloned voices stay in the **{{ui:voice.voices.title}}** list, so you can switch back to them at any time. A cloned voice that has not generated anything yet is only kept until the app closes; add it again after a restart. After you delete a cloned voice, audio made with it still plays but shows **{{ui:voice.phrases.status.stale}}**.

The app stores voice features separately for each model, so you can reuse the original features when switching back. After a switch or model update, presets and clones with a saved reference WAV can extract missing features automatically. For an older clone with no saved clip or usable features for this model, you’ll be prompted once per voice in a batch. Choose a WAV of the **same speaker**. A different recording is fine. **{{ui:voice.cloneRefresh.once}}** saves only the extracted features. **{{ui:voice.cloneRefresh.keep}}** also keeps the reference locally for other models. Cancelling skips that voice for this batch and lets other voices continue.

## Method 3: Import existing audio

If you don't want to use TTS, or want to use a sound effect, you can import audio files directly:

1. In **{{ui:voice.tabs.phrases}}**, fill in **{{ui:voice.phrases.namePlaceholder}}** and click **{{ui:voice.phrases.import.newButton}}**.
2. Choose a wav / mp3 / flac / ogg / m4a file no larger than 50 MiB and 0.2–30 seconds long.
3. For an existing phrase, you can also click **{{ui:voice.phrases.import.rowButton}}** on its row to replace its current audio with a file.

Imported audio is converted to mono 24kHz, shows the status **{{ui:voice.phrases.status.imported}}**, and is excluded from voice generation. Choose **{{ui:voice.binding.source.phrase}}** on a feature page to use it.

> [!NOTE]
> The ID of an imported phrase is determined by the audio content. The same audio imported on another computer gets the same ID, so when you share a loadout, the other person just imports the same file and the bindings match up automatically.

## Method 4: HTTP voice service

If you already have a TTS you like (a locally hosted TTS server, an OpenAI-compatible API, Google Cloud TTS, ...), or would rather not run the model on this machine, you can generate audio by calling it over HTTP. Each line is requested once at generation time and saved locally, so **cues play without any network access**, and no voice model is needed.

![HTTP voice service setup example](../../../shared/img/voice/v0.4/http.en-US.png)

1. In **{{ui:voice.tabs.voices}}**, click **{{ui:voice.voices.addHttp}}**, pick a preset and click **{{ui:voice.http.add}}**:
   - **{{ui:voice.http.preset.openaiCompatible}}**: POST `/v1/audio/speech`, an interface many local TTS servers also implement;
   - **{{ui:voice.http.preset.googleCloud}}**: enter your API key; the audio is read from `audioContent` in the JSON response;
   - **{{ui:voice.http.preset.customGet}}**: for a local forwarder you write yourself, where one GET returns the audio file. Any TTS that only has a CLI or SDK can be wrapped this way.
2. Adjust the URL, headers and body to match the service's documentation. These placeholders are available:

   | Placeholder | Replaced with |
   | --- | --- |
   | `{text}` | The phrase text |
   | `{lang}` / `{voice}` | The language code and voice you fill in per phrase language (Chinese / English / Japanese) |
   | `{secret}` | The key |

   Each placeholder is escaped for where it appears (URL encoding, JSON string, XML entities), so a template can simply say `"input": "{text}"`.
3. Click **{{ui:voice.http.form.testButton}}** to hear a line, then **{{ui:voice.http.form.save}}**.
4. Once saved, the service appears in the **{{ui:voice.voices.title}}** list; select it to make it the default voice. Generation then works like any other source, and **{{ui:voice.bindings.generateMissing}}** uses it too. You can add several services and switch between them.

   Both **{{ui:voice.binding.source.auto}}** and **{{ui:voice.binding.source.custom}}** let you choose **{{ui:voice.binding.generationSource}}** and **{{ui:voice.binding.generationLanguage}}** per announcement. The app uses the selected language’s row for `{lang}` and `{voice}` wherever those placeholders appear in the request.

> [!NOTE]
> - The service must return wav / mp3 / flac / ogg (vorbis) / m4a. **Opus and headerless raw PCM are not supported**; ask the service for wav or mp3.
> - Remote addresses must use https; plain http is only allowed for this machine (`127.0.0.1`, `localhost`) and LAN IP addresses.
> - With a remote service, phrase text is sent to that service.
> - The key is stored in plain text in the local voice folder and is never included in shared loadouts. Changing the key does not invalidate generated audio; after changing the URL, body or voices, audio generated by that service shows **{{ui:voice.phrases.status.stale}}**.
> - On an authentication failure (such as 401) or when the service is unreachable, batch generation stops immediately; audio that was already generated is kept.

## Managing the phrase library

Each phrase in the **{{ui:voice.tabs.phrases}}** has a status:

| Status | Meaning |
| --- | --- |
| **{{ui:voice.phrases.status.ready}}** | Ready to play |
| **{{ui:voice.phrases.status.stale}}** | The text changed, or the voice that made it changed (its cloned voice was deleted or its HTTP service was reconfigured), so the old audio is out of date |
| **{{ui:voice.phrases.status.pending}}** | No audio yet |
| **{{ui:voice.phrases.status.imported}}** | Comes from an imported file |

By default the list shows every phrase; untick **Show phrases created by broadcasts** to see only phrases you added by hand and imported audio, and search by text or name. Each row shows its language and the voice that generated it; **{{ui:voice.phrases.generateOne}}** and **{{ui:voice.phrases.regenerateOne}}** use the default voice, and importing audio, editing and deleting are in the "⋯" menu at the end of the row.

You can also **{{ui:voice.phrases.add}}** by hand to write frequently used lines, then reuse them on several feature pages by referencing them from the phrase library.

Auto-generated phrases are told apart by their **text**: if one announcement uses different text in different loadouts, each text keeps its own audio, and announcements with the same text share one. After you change the text, the announcement keeps playing its previous audio until audio for the new text is generated.

Deleting announcements, un-monitoring their targets or changing their text turns the old auto-generated phrases into unreferenced phrases. They are not deleted automatically: if you set up an announcement with the same text again before cleaning up, it reuses the audio that was already generated. Click **Clean up unreferenced phrases** to delete them all at once; the confirmation lists the phrases that will be deleted. The cleanup checks every loadout (not just the current one) and never deletes:

- phrases still used by any loadout, including events that are switched off;
- phrases picked with **{{ui:voice.binding.source.phrase}}** on a feature page;
- old phrases still playing in place of new text whose audio is not generated yet;
- phrases with imported audio (delete those one by one in the list);
- phrases you created by hand, and the bundled prompts.

## Examples

- [Warn about a Boss's big attack with your own sound effect](./examples/custom-sfx.md)
- [Download models, clone voices, and import audio phrases](./examples/clone-import.md)
- [Generate cues with an online Fish Audio voice](./examples/http-fish-audio.md)
