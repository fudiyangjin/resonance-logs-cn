# Download models, clone voices, and import audio phrases

Related page: [Voices and phrases](../voices.md)

**Scenario**: You want to personalize your voice experience: install the offline model and generate speech using preset voices or a newly cloned custom voice, or directly import existing sound effects and recordings as fixed phrases.

## Step 1: Download and install the voice model

In **{{ui:routes.tools.voice}} → {{ui:voice.tabs.voices}}**, verify the model download source and click **{{ui:voice.model.install}}**. Once the model is installed, the app can perform offline voice cloning and synthesis.

![Download model setting location](../../../../shared/img/voice/voice_model_1.en-US.png)

## Step 2: Select or create a voice to generate speech (preset or cloned)

In the **{{ui:voice.voices.title}}** list under **{{ui:routes.tools.voice}} → {{ui:voice.tabs.voices}}**:
- **Use preset voice (default)**: keep **{{ui:voice.voices.preset.title}}** selected. The system automatically selects standard speech matching the current UI language, without extra setup;
- **Create a new cloned voice**: click **{{ui:voice.voices.addClone}}**, enter a **{{ui:voice.voices.clone.name}}**, click **{{ui:voice.voices.clone.pickReference}}** to select a clean 5–10 second voice clip (WAV format; optionally check **{{ui:voice.voices.clone.keepReference}}**), then click **{{ui:voice.voices.clone.add}}**. The new voice becomes the default;
- Once the voice is selected, click **{{ui:voice.bindings.generateMissing}}** on the **{{ui:voice.tabs.overview}}** tab, or tick phrases in the **{{ui:voice.tabs.phrases}}** and generate them. A cloned voice is extracted and saved the first time it generates.

## Step 3: Directly import any audio as a phrase

If you do not want to use TTS synthesis, or prefer to play existing sound effects or recordings directly:
1. In the phrase management section at the top of **{{ui:voice.tabs.phrases}}**, enter a **{{ui:voice.phrases.namePlaceholder}}** and phrase text;
2. Click **{{ui:voice.phrases.import.newButton}}** and select an audio file (supports wav / mp3 / flac / ogg / m4a, 0.2–30 seconds);
3. The phrase status will show as **{{ui:voice.phrases.status.imported}}**. Imported audio works without voice models and can be directly referenced on any feature page using **{{ui:voice.binding.source.phrase}}**.

![Import any audio as phrase setting location](../../../../shared/img/voice/voice_import_1.en-US.png)
