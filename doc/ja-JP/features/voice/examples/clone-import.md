# モデルのダウンロード、音声のクローン、音声ファイルのインポート

関連ページ：[音色とフレーズ](../voices.md)

新規インストール時は **{{ui:voice.cloud.calm}}** が初期設定です。インターネットに接続すれば、モデルをダウンロードせずに生成できます。ステップ 1 と 2 では、プリセットやクローン音色を使って端末で音声を生成します。モデルのダウンロードが必要なのはローカルで生成する場合だけです。手持ちの効果音や録音を固定フレーズとして取り込む場合は、ステップ 3 に進んでください。

## ステップ 1：音声モデルをダウンロードしてインストールする

**{{ui:routes.tools.voice}} → {{ui:voice.tabs.advanced}} → {{ui:voice.model.title}}** を開き、ダウンロード元を選び、既定の 0.6B の **{{ui:voice.model.install}}** を押します。1.7B を使う場合は、そちらをインストールしてから **{{ui:voice.model.use}}** を押します。手動で取り込む場合は、該当するサイズの **{{ui:voice.model.import.action}}** を押し、メインモデルの GGUF と `qwen3-tts-tokenizer-f16.gguf` を同時に選んでください。

![「詳細設定」の「音声モデル」でダウンロード元を選び、「ダウンロードしてインストール」を押します。](../../../../shared/img/voice/v0.4/model.ja-JP.png)

完了すると、同じ場所にモデルのバージョン番号と **{{ui:voice.model.installed}}** が表示されます。**{{ui:voice.model.verifyIntegrity}}** を押すとローカルファイルを確認できます。

![インストールが完了すると、「詳細設定」にモデルのバージョン、インストール状態、整合性の検証ボタンが表示されます。](../../../../shared/img/voice/v0.4/model-ready.ja-JP.png)

## ステップ 2：音声を選択または新規作成して読み上げを生成する（プリセットまたはクローン）

**{{ui:routes.tools.voice}} → {{ui:voice.tabs.voices}}** の **{{ui:voice.voices.title}}** の一覧で：
- **{{ui:voice.voices.preset.title}}** を選ぶと、既定では読み上げやフレーズごとに、その言語に合う音色が選ばれます。
- **新しい音声をクローン作成**：**{{ui:voice.voices.addClone}}** をクリックし、**{{ui:voice.voices.clone.name}}** を入力して **{{ui:voice.voices.clone.pickReference}}** から 5〜10 秒程度のノイズのないキャラクター音声（WAV 形式）を選び（必要に応じて **{{ui:voice.voices.clone.keepReference}}** をオン）、**{{ui:voice.voices.clone.add}}** をクリックします。新しい音色が既定になります；
- 音色を選んだら、**{{ui:voice.tabs.overview}}** タブで **{{ui:voice.bindings.generateMissing}}** をクリックするか、**{{ui:voice.tabs.phrases}}** でフレーズを選んで生成します。クローン音色は初めて生成するときに抽出・保存されます。

![クローン音声のフォームで名前を入力し、参照音声を選びます。](../../../../shared/img/voice/v0.4/clone.ja-JP.png)

## ステップ 3：任意の音声を固定フレーズとしてインポートする

TTS による音声合成を使わず、手持ちの効果音や通知音、外部録音ファイルをそのまま再生したい場合：
1. **{{ui:voice.tabs.phrases}}** で **{{ui:voice.phrases.namePlaceholder}}** を入力します。録音のインポート時にはテキスト欄を空のままにできます。
2. **{{ui:voice.phrases.import.newButton}}** をクリックし、音声ファイル（wav / mp3 / flac / ogg / m4a に対応、長さ 0.2〜30 秒）を選択します；
3. インポート完了後、状態は **{{ui:voice.phrases.status.imported}}** になります。インポートした音声はモデル不要で、各機能ページから **{{ui:voice.binding.source.phrase}}** で直接参照できます。

![録音に名前を付ける。テキストは省略可](../../../../shared/img/voice/v0.4/name.ja-JP.png)

![任意の音声をフレーズとしてインポートする設定位置](../../../../shared/img/voice/v0.4/imported.ja-JP.png)
