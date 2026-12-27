# Download models, clone voices, and import audio phrases

Related page: [Voices and phrases](../voices.md)

New installations use **{{ui:voice.cloud.calm}}** by default. You can generate speech online without downloading a model. Follow steps 1 and 2 to generate audio on your device with a local preset or cloned voice. Only local generation requires a model download. To import existing sound effects or recordings as fixed phrases, skip to step 3.

## Step 1: Download and install the voice model

Open **{{ui:routes.tools.voice}} → {{ui:voice.tabs.advanced}} → {{ui:voice.model.title}}**, choose a download source and click **{{ui:voice.model.install}}** beside the default 0.6B model. To use 1.7B, install that size and click **{{ui:voice.model.use}}**. For a manual import, click **{{ui:voice.model.import.action}}** for your chosen size and select the main GGUF and `qwen3-tts-tokenizer-f16.gguf` together.

![In Advanced, choose a download source under Voice model and click Download and install.](../../../../shared/img/voice/v0.4/model.en-US.png)

After installation, the same section shows the model version and **{{ui:voice.model.installed}}**. Click **{{ui:voice.model.verifyIntegrity}}** to check the local files.

![After installation, Advanced shows the model version, its installed status, and the Verify integrity button.](../../../../shared/img/voice/v0.4/model-ready.en-US.png)

## Step 2: Select or create a voice to generate speech (preset or cloned)

In the **{{ui:voice.voices.title}}** list under **{{ui:routes.tools.voice}} → {{ui:voice.tabs.voices}}**:
- Select **{{ui:voice.voices.preset.title}}** to use local presets. By default the app matches the voice to the language of each announcement or phrase.
- **Create a new cloned voice**: click **{{ui:voice.voices.addClone}}**, enter a **{{ui:voice.voices.clone.name}}**, click **{{ui:voice.voices.clone.pickReference}}** to select a clean 5–10 second voice clip (WAV format; optionally check **{{ui:voice.voices.clone.keepReference}}**), then click **{{ui:voice.voices.clone.add}}**. The new voice becomes the default;
- Once the voice is selected, click **{{ui:voice.bindings.generateMissing}}** on the **{{ui:voice.tabs.overview}}** tab, or tick phrases in the **{{ui:voice.tabs.phrases}}** and generate them. A cloned voice is extracted and saved the first time it generates.

![Open the clone form, name the voice, and select a reference recording.](../../../../shared/img/voice/v0.4/clone.en-US.png)

## Step 3: Directly import any audio as a phrase

If you do not want to use TTS synthesis, or prefer to play existing sound effects or recordings directly:
1. Enter a **{{ui:voice.phrases.namePlaceholder}}** in **{{ui:voice.tabs.phrases}}**. You can leave the text field empty when importing a recording.
2. Click **{{ui:voice.phrases.import.newButton}}** and select an audio file (supports wav / mp3 / flac / ogg / m4a, 0.2–30 seconds);
3. The phrase status will show as **{{ui:voice.phrases.status.imported}}**. Imported audio works without voice models and can be directly referenced on any feature page using **{{ui:voice.binding.source.phrase}}**.

![Name the recording. The text field is optional](../../../../shared/img/voice/v0.4/name.en-US.png)

![Import any audio as phrase setting location](../../../../shared/img/voice/v0.4/imported.en-US.png)
