# ロードアウト

**ロードアウト** は、あるクラス用に用意した設定をすべて 1 つにまとめたものです。スキル CD、Buff、カスタムパネル、モンスター監視、DPS ウィンドウの設定、そしてそれらの音声設定が含まれます。クラスを変えるときはロードアウトを 1 回切り替えるだけで、すべてのオーバーレイがそれに合わせて切り替わります。

## ロードアウトの構成

| プロファイル | 含まれる内容 |
| --- | --- |
| **{{ui:loadout.page.skillProfileLabel}}** | [ライブモニター](../monitor/README.md) のスキル CD、Buff、カスタムパネル、属性パネルとその音声 |
| **{{ui:loadout.page.monsterProfileLabel}}** | [モンスターモニター](../monster/README.md) の Buff、Boss DBM、エンティティタイマーとその音声 |
| **{{ui:loadout.page.liveProfileLabel}}** | [DPS ウィンドウ](../dps/settings.md) の列、名前の表示、更新頻度など |

プロファイルは複数のロードアウトで共用できます。たとえば 2 つのアタッカークラスでスキル監視は別々にしつつ、モンスター監視は同じものを使いたい場合、両方のロードアウトで同じ **{{ui:loadout.page.monsterProfileLabel}}** を選べば、1 か所の変更が両方に反映されます。

[アプリ設定](./README.md) の外観、ショートカット、パケットキャプチャなどはロードアウトに含まれず、ロードアウトを切り替えても変わりません。

## ロードアウトの管理

**{{ui:routes.tools.loadouts}}** を開くか、左サイドバーの **{{ui:loadout.sidebar.label}}** の横にある **{{ui:loadout.sidebar.manage}}** をクリックします。

- **{{ui:loadout.page.new}}**：空のロードアウトを新しく作成します。
- **{{ui:loadout.page.activate}}**：このロードアウトに切り替えます。左サイドバーの **{{ui:loadout.sidebar.label}}** から直接切り替えることもできます。
- **{{ui:loadout.page.rename}}** / **{{ui:loadout.page.duplicate}}** / **{{ui:loadout.page.delete}}**：ロードアウトは最低 1 つ残す必要があります。
- 3 つのプロファイルのドロップダウンを変更して、このロードアウトで使うプロファイルを決めます。

## プリセット

**{{ui:loadout.page.presetsTitle}}** には、一部のスペック向けに設定済みのロードアウト（光盾型、光砕型、剛守型、剛身型、威咲型、森癒型、烈風型、響奏型など）が用意されています。クリックすると新しいロードアウトが作成され、それをもとに自由に変更でき、ほかのロードアウトには影響しません。初回起動時に表示される **{{ui:loadout.firstRun.title}}** も、ここにあるプリセットです。

## スペックで自動切替

1. 各ロードアウトに **{{ui:loadout.page.linkedSpecLabel}}** を設定します。たとえば「森癒型」のロードアウトを森癒型スペックに連携させます。
2. **{{ui:loadout.autoSwitch.toggle}}** をオンにします。

以降、ゲーム内でスペックを切り替えると、アプリが連携したロードアウトに自動で切り替えます。**{{ui:loadout.autoSwitch.detected}}** にはアプリが識別した現在のスペックが表示されます。**{{ui:loadout.autoSwitch.unknown}}** と表示される場合は、一度マップを切り替えてください。詳しい手順は [例：スペック切り替え時にロードアウトを自動で切り替える](./examples/spec-loadout.md) を参照してください。

## インポートとエクスポート

ロードアウト全体だけでなく、一部だけを共有することもできます。たとえば 1 つのダンジョンのボスタイマーと音声だけ、といった共有です。

- **{{ui:share.entry.share}}**：各ロードアウトの右側にある共有アイコン。共有する内容を選び（既定はすべて）→ タイトルと説明を入力 → 確認して **{{ui:share.market.publish.button}}**、**{{ui:share.publish.exportFile}}** または **{{ui:share.publish.copyText}}**。選んだ項目が使う複合バフ・グループ・カウンターは自動で同梱されます。
- **{{ui:share.entry.sharePage}}**：スキル監視・モンスター監視・ダメージ数値・DPS 設定ページの右上にあるボタンで、そのページの設定（監視内容・外観・位置）をすべて選んだ状態で開きます。共有しないものはチェックを外してください。
- **{{ui:loadout.page.importButton}}**：ファイルを選ぶかテキストを貼り付けてから（共有コードは **{{ui:routes.tools.market}}** ページで開きます。[共有の詳細ページ](#共有の詳細ページ) を参照）：
  1. 現在の構成・別の構成・**{{ui:share.import.targetNew}}** のどれに取り込むかを選びます。
  2. 取り込む項目を選びます。各項目には「{{ui:share.state.new}}／{{ui:share.state.differs}}／{{ui:share.state.same}}」が付きます。既存の構成に取り込むときは監視内容だけが既定で選ばれ、パネルの外観と位置はそのままです。すでにあるグループ・領域・パネルは位置とサイズを保ったまま、内容だけが更新されます。取り込み先がほかのロードアウトとサブ設定を共有している場合は、一緒に変わるロードアウトが表示されます。リストが満杯のとき（例：スキル監視は最大 10 件）は、入りきらない項目に印が付き、取り込まれません。
  3. **{{ui:share.import.confirm}}** を押します。
- 旧バージョンで書き出したロードアウトの `.json` ファイルもそのまま取り込めます。
- 書き出すとき、データに異常があり取り込み時に読み戻せない項目は同梱されず、確認画面に一覧が表示されます（アプリの不具合なので報告してください）。

> [!NOTE]
> 音声は設定と文字だけが共有され、取り込んだ側の音声で生成します。**{{ui:routes.tools.voice}} → {{ui:voice.tabs.overview}}** で **{{ui:voice.bindings.generateMissing}}** をクリックしてください。作者がフレーズライブラリにインポートしたカスタム音声（録音・効果音）は、まとめて同梱できます。取り込むときに **{{ui:share.import.audioAuthor}}** か **{{ui:share.import.audioMine}}** を選びます。

> [!TIP]
> インポートは取り込み先のロードアウトを直接変更し、元に戻せません。今の設定を変えずに試したいときは **{{ui:share.import.targetNew}}** として取り込み、合わなければそのロードアウトを削除してください。

### 共有コード

- 確認画面で **{{ui:share.market.publish.button}}** を押すと、内容が bptimer.cn にアップロードされ、`RL-XXXX-XXXX` 形式の共有コードが得られます。コードを知っている人は誰でもアプリで閲覧・インポートできます。
- サイドバーの **{{ui:routes.tools.market}}** ページ：他の人の共有コードを入力すると [共有の詳細ページ](#共有の詳細ページ) が開きます。**{{ui:share.market.mine.title}}** には公開した共有が並び、コードのコピー、**{{ui:share.market.mine.newVersion}}**（コードは変わらず、次に検索した人に新しい版が届きます）、タイトルと説明の編集、削除ができます。削除してもコードが無効になるだけで、インポート済みの人には影響しません。
- 同梱するカスタム音声は 1 版あたり合計 30 MB までです。ファイルの書き出しとテキストのコピーは全体で 48 MB までです（カスタム音声とダメージ数値のフォントが大半を占めます）。ダメージ数値のフォントは名前だけが送られ、同名のフォントがあればそれを、なければ既定のフォントを使います（ファイルの書き出しには従来どおりフォントが含まれます）。
- 共有はこの環境の匿名認証情報に紐づきます。再インストールや PC の移行前に [アプリ設定](./README.md#一般) の **{{ui:appSettings.authorCredential.title}}** でエクスポートし、後でインポートすれば引き続き管理できます。

### 共有の詳細ページ

**{{ui:routes.tools.market}}** ページで共有コードを入力したとき、**{{ui:share.market.tabs.discover}}** のカードを開いたとき、**{{ui:share.market.tabs.imported}}** で **{{ui:share.market.imported.viewUpdate}}** を押したときに、共有の詳細ページが開きます。

- **見る**：作成者のスクリーンショット（クリックで原寸表示）、説明とこの版の更新内容、含まれる内容。各項目には現在のロードアウトと比べた「{{ui:share.state.new}}／{{ui:share.state.differs}}／{{ui:share.state.same}}」が付きます。
- **音声**：各音声読み上げがいつ何を言うかの一覧です。インポート後に音声ページで自分の音声で生成します。作成者が同梱した音声は ▶ で試聴できます。
- **インポート**：**{{ui:share.market.detail.import}}** を押すとインポート画面が開き、取り込み先のロードアウトと項目を選べます。インポート済みの共有には取り込み先が表示されます。
- 役に立ったら ♥ を、不適切な内容を見つけたら **{{ui:share.market.report.button}}** を押してください。

### 公開マーケット

公開マーケットが開いている場合、**{{ui:routes.tools.market}}** ページに **{{ui:share.market.tabs.discover}}** タブが表示されます。

- **探す**：スペック（既定は **{{ui:share.market.discover.specAny}}**。現在のスペックや特定のスペックにも変えられます）・内容・並び順・キーワードで絞り込み、カードのタグを押すとそのタグで検索します。カードには作成者の 1 枚目のスクリーンショットが表示され、開くと [共有の詳細ページ](#共有の詳細ページ) に移ります。
- **自分の共有を公開する**：共有コードを作るときに **{{ui:share.market.publish.public}}** にチェックしてタグを付けるか、**{{ui:share.market.tabs.mine}}** で **{{ui:share.market.mine.makePublic}}** を押します。初回は審査があり、その間は「{{ui:share.market.status.pending}}」と表示され、共有コードは使えます。承認後はタイトル・タグの変更や新しい版がすぐ反映されます。承認されなかった場合は理由が表示され、修正して再申請できます。**{{ui:share.market.mine.makeUnlisted}}** でマーケットから外せます。
- **スクリーンショット**：公開する共有には「{{ui:share.market.images.label}}」で最大 4 枚のスクリーンショットを付けられます（ファイル選択、ドロップ、Ctrl+V で貼り付け）。キャラクター名・UID・チャットは事前に隠してください。あとから **{{ui:share.market.tabs.mine}}** の編集で差し替えると、すぐ反映されます。共有コードだけの共有には付けられません。
- **作成者名**：**{{ui:share.market.tabs.mine}}** の上部で設定すると、公開した共有に「プレイヤー#xxxxxx」の代わりに表示されます。
- **更新**：共有コードやマーケットからインポートした共有は **{{ui:share.market.tabs.imported}}** に並びます。作成者が新しい版を出したら **{{ui:share.market.imported.viewUpdate}}** で詳細ページを開き、**{{ui:share.market.detail.importUpdate}}** を押します。作成者が変更・追加した項目だけが選ばれ、自分で変えた項目には「{{ui:share.market.imported.localEdit}}」と表示されるので、残したい場合はチェックを外します。

共有の流れは [例：ロードアウトをパーティーメンバーと共有する](./examples/share-loadout.md)、探し方は [例：公開マーケットでロードアウトを探す](./examples/find-loadout.md) を参照してください。

## 例

- [スペック切り替え時にロードアウトを自動で切り替える](./examples/spec-loadout.md)
- [ロードアウトをパーティーメンバーと共有する](./examples/share-loadout.md)
- [公開マーケットでロードアウトを探す](./examples/find-loadout.md)