# ロードアウトをパーティーメンバーと共有する

関連ページ：[ロードアウト](../loadouts.md)

**シナリオ**：一晩かけて森癒型のスキル CD、ファクターエリア、Boss の読み上げを設定しました。もう 1 人の森癒型プレイヤーはすべてを、別のメンバーは Boss の読み上げだけを使いたがっています。

## あなた側：共有

1. **{{ui:routes.tools.loadouts}}** を開き、共有したいロードアウトの右側にある共有アイコン（**{{ui:share.entry.share}}**）をクリックします。
2. 共有する内容を選びます（既定はすべて。Boss の読み上げだけを共有するなら、Boss DBM の項目だけを残します）。使われている複合バフ・グループ・カウンターは自動で同梱されます。
3. タイトルと説明を入力し、**{{ui:share.market.language.label}}**（タイトル・説明・カスタム音声テキストの言語。既定は表示言語）を選んで次へ進みます。
4. 確認画面に自動で処理される内容が表示されます。読み上げに自分で [インポートした効果音](../../voice/voices.md#方法-4既存の音声をインポート) を使っている場合は、「カスタム音声を同梱」 をオンのままにすると効果音も同梱されます。
5. **{{ui:share.market.publish.button}}** を押し、`RL-XXXX-XXXX` の共有コードをメンバーに送ります。アップロードしたくない場合は **{{ui:share.publish.exportFile}}** で `.rlshare.json` ファイルを作るか、**{{ui:share.publish.copyText}}** します。公開マーケットにも載せる場合は **{{ui:share.market.publish.public}}** にチェックすると、スクリーンショットも付けられます（[公開マーケット](../loadouts.md#公開マーケット) を参照）。

## メンバー側：インポート

1. **{{ui:routes.tools.market}}** を開き、共有コードを貼り付けて **{{ui:share.market.lookup.button}}** を押すと詳細ページが開きます。含まれる内容と音声読み上げを確認し、**{{ui:share.market.detail.import}}** を押します。
2. インポート画面で取り込み先を選びます。Boss の読み上げだけ欲しいメンバーは現在の構成、ロードアウト全体が欲しいメンバーは **{{ui:share.import.targetNew}}** を選び、項目を選んで **{{ui:share.import.confirm}}** を押します。すでに同じ内容の項目は「{{ui:share.state.same}}」と表示され、重ねて取り込まれません。
3. ファイルを受け取った場合は **{{ui:routes.tools.loadouts}}** で **{{ui:loadout.page.importButton}}** をクリックし、ファイルを選ぶかテキストを貼り付けて **{{ui:share.import.read}}** を押し、取り込み先と項目を選んで **{{ui:share.import.confirm}}** を押します。
4. 取り込んだら **{{ui:share.done.toVoice}}** を押し、音声ページで **{{ui:voice.bindings.generateMissing}}** をクリックして自分の音声で生成します。
5. 実戦で試します。インポートは元に戻せません。新しいロードアウトとして取り込んだ場合はそのロードアウトを削除し、現在の構成に取り込んだ場合は該当ページで手動で戻します。

## あとで更新する

設定を調整したら、**{{ui:routes.tools.market}}** ページの **{{ui:share.market.mine.title}}** で **{{ui:share.market.mine.newVersion}}** を押し、更新する内容を選んで一言メモを書きます。共有コードは変わらず、メンバーが同じコードをもう一度入力すると新しい版が届きます。インポート済みのメンバーには **{{ui:share.market.tabs.imported}}** に新しい版が表示され、**{{ui:share.market.imported.viewUpdate}}** で詳細ページを開いて **{{ui:share.market.detail.importUpdate}}** を押すと、あなたが変えた内容だけが選ばれます。

> [!NOTE]
> ロードアウト全体を新しい構成として取り込むとき、同じスペックに連携した構成がまだなければ、連携スペックも一緒に取り込まれます。**{{ui:loadout.autoSwitch.toggle}}** をオンにしていれば、そのスペックに切り替えたときに自動でこのロードアウトが使われます。
