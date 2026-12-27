# アプリ設定

**{{ui:routes.tools.appSettings}}** には、特定の機能に依存しないグローバルな設定がまとめられています。言語、メインウィンドウの外観、履歴に記録する内容、パケットキャプチャ、ショートカット、診断ツールです。これらの設定はこの PC に保存され、**ロードアウトと一緒にエクスポート・共有されることはありません**。

| タブ | 内容 |
| --- | --- |
| [{{ui:appSettings.tabs.general}}](#一般) | 画面言語、閉じるボタンの動作、パーティ共有、ボス HP 報告、作成者認証情報 |
| [{{ui:appSettings.tabs.history}}](#履歴) | バースト分析用に記録する持続スキルとバフ、履歴の保持件数 |
| [{{ui:appSettings.tabs.appearance}}](#外観) | メインウィンドウの配色、背景画像、フォント |
| [{{ui:appSettings.tabs.network}}](#ネットワーク) | キャプチャ方式とネットワークアダプター |
| [{{ui:appSettings.tabs.shortcuts}}](#ショートカット) | グローバルショートカット |
| [{{ui:appSettings.tabs.diagnostics}}](#診断) | ログと診断バンドル |
| [{{ui:appSettings.tabs.about}}](#概要) | 紹介動画と使い方ガイド |

## 一般

- **{{ui:appSettings.language.title}}**：简体中文 / English / 日本語。ゲームクライアントと同じ言語にすることをおすすめします。Buff やスキルの名前もそれに合わせて切り替わり、プリセットの音声音色も画面言語に応じて選ばれます。
- **{{ui:appSettings.behavior.exitOnClose}}**：既定ではオフで、メインウィンドウの閉じるボタンをクリックしてもシステムトレイに隠れるだけで、オーバーレイや音声はそのまま動作します。オンにすると、閉じるボタンでアプリが終了します。
- **{{ui:appSettings.teamShare.title}}**：既定ではオンです。同じくオンにしている味方とスキルクールダウンを共有し、[味方 CD](../monster/teammate-cd.md) パネルに表示します。スイッチの下に現在の接続状態が表示されます。
- **{{ui:appSettings.authorCredential.title}}**：作成した [共有コード](./loadouts.md#共有コード) はこの環境の匿名認証情報に紐づきます。**{{ui:appSettings.authorCredential.export}}** でファイルに保存し、再インストール後や別の PC で **{{ui:appSettings.authorCredential.import}}** すると、以前の共有を引き続き更新・削除できます。このファイルはパスワードと同じなので、他人に渡さないでください。
- **{{ui:appSettings.hpReport.title}}**：既定ではオンです。追跡対象のフィールドボスや魔法生物が近くにいるとき、その HP を bptimer.cn に報告し、サイトでボスごとの HP をチャンネル別に表示します。ダンジョン内では報告しません。スイッチの下に現在の接続状態が表示されます。

> [!NOTE]
> ボス HP 報告で送信するのは、ゲームのリージョン（ゲームクライアントから判定）、現在のチャンネル、モンスター ID、HP（5% 刻み）、出現地点の区別が必要な一部の魔法生物のおおよその座標だけです。アカウント、キャラクター ID、キャラクター名は送信しません。

## 履歴

- **{{ui:historyRecording.casts.title}}** と **{{ui:historyRecording.buffs.title}}**：[バースト分析](../dps/history.md#バースト分析) のため、戦闘データに加えて履歴に記録する内容を設定します。バフは自分と表示中のすべてのプレイヤーについて記録され、現在のスキル監視プロファイルの [Buff カバー率](../monitor/buff-coverage.md) 監視リストにあるバフも記録されます。協奏の 2・3 段階とバトルイマジンのバフは内蔵されており、常に記録され、「記録するバフ」の 64 個の上限には含まれません。全一覧は「{{ui:historyRecording.builtin.title}}」欄で確認できます。以降に記録する戦闘にのみ適用されます。
- **{{ui:appSettings.historyRetention.title}}**：自動的に保持する未お気に入り履歴の件数です。既定は 200 件で、1～2000 件に変更できます。次回起動時に古い記録から時間順で整理されます。

## 外観

ここでの設定は**メインウィンドウ**にのみ影響します。DPS ウィンドウの配色やレイアウトは [テーマと外観](../dps/themes.md) で別途設定します。

- **{{ui:themes.presets.colorTitle}}**：プリセットの配色を選びます。**{{ui:themes.section.customColorTheme}}** で色と不透明度を個別に調整することもできます。
- **{{ui:themes.background.title}}**：PNG / JPG / WebP 画像を背景に使います。**{{ui:themes.background.opacity}}** と **{{ui:themes.background.imageMode}}**（**{{ui:themes.background.imageMode.cover}}** または **{{ui:themes.background.imageMode.contain}}**。コンテインの場合は **{{ui:themes.background.fillColor}}** も設定可能）を調整できます。
- **{{ui:themes.fonts.title}}**：.woff2 / .woff / .ttf / .otf フォントをインポートし、**{{ui:themes.fonts.sansTitle}}** と **{{ui:themes.fonts.monoTitle}}** をそれぞれ置き換えます。**{{ui:themes.fonts.applyToOverlay}}** をオンにすると、スキル・モンスター・ミニマップのオーバーレイでもカスタムのサンセリフフォントが使われます。

## ネットワーク

**{{ui:settings.network.auto}}** では WinDivert を優先し、必要に応じてインストール済みの [Npcap](https://npcap.com/) を試します。WinDivert または Npcap だけを使うこともできます。Npcap では **{{ui:settings.network.device}}** で自動検出とアダプターの固定を選べます。

選択するとすぐに切り替えを試み、切り替え先と現在使用中の方式が表示されます。成功した場合だけ変更を保存し、失敗した場合は理由を表示して元の設定を維持します。**{{ui:settings.network.refresh}}** はアダプター一覧だけを更新します。UU のオン・オフや回線の変更後にデータが届かない場合は **{{ui:settings.network.retry}}** を押してください。アプリの再起動は不要です。

旧版で WinDivert を使用していた場合は自動モードに移行します。Npcap を使用していた場合は現在のゲーム接続と以前のアダプターを参考に自動検出します。固定したい場合は再度指定してください。詳しくは [クイックスタート · パケット取得方法を設定](../../getting-started/README.md#3-パケット取得方法を設定) をご覧ください。

## ショートカット

よく使う操作にグローバルショートカットを割り当てると、ゲーム中でも使えます。項目をクリックしてから、使いたいキーの組み合わせを押すだけです。**右クリック**で解除できます。

| 操作 | 用途 |
| --- | --- |
| **{{ui:settings.shortcuts.toggleLiveMeter}}** / **{{ui:settings.shortcuts.showLiveMeter}}** / **{{ui:settings.shortcuts.hideLiveMeter}}** | リアルタイム DPS ウィンドウの表示・非表示 |
| **{{ui:settings.shortcuts.toggleClickthrough}}** / **{{ui:settings.shortcuts.enableClickthrough}}** / **{{ui:settings.shortcuts.disableClickthrough}}** | DPS ウィンドウをマウスでクリックできるかどうかの切り替え |
| **{{ui:settings.shortcuts.resetEncounter}}** | 現在の戦闘データを消去し、集計をやり直す |
| **{{ui:settings.shortcuts.togglePauseEncounter}}** | 集計の一時停止 / 再開 |
| **{{ui:settings.shortcuts.toggleBossHp}}** | DPS ウィンドウでの Boss HP の表示・非表示 |
| **{{ui:settings.shortcuts.toggleOverlayWindow}}** | ライブモニターのオーバーレイのオン・オフ |
| **{{ui:settings.shortcuts.toggleOverlayEdit}}** | オーバーレイのレイアウト編集モードに入る / 抜ける |
| **{{ui:settings.shortcuts.inspectTeammate}}** | Alt または設定したキーを押しながら味方にカーソルを合わせて[装備とタレント](../monster/teammate-cd.md)を確認する |
| **{{ui:settings.shortcuts.toggleMinimizeAll}}** | DPS ウィンドウとすべてのオーバーレイをまとめて収納・再表示。画面の切り替えやスクリーンショットのときに便利 |

おすすめの割り当て方は [例：ショートカットで戦闘中にオーバーレイを調整する](./examples/combat-shortcuts.md) を参照してください。

> [!TIP]
> ゲームと競合するキーは避けてください。たとえば `Ctrl+\` はゲーム標準の UI 非表示キーなので、ここには割り当てないでください。

## 診断

- **{{ui:settings.debug.openLogs}}**：ログファイルのあるフォルダーを開きます。
- **{{ui:settings.debug.createDiagnosticsBundle}}**：ログと必要な設定を 1 つの Zip ファイルにまとめます。問題を報告するときに添付すると、原因の調査がずっと早くなります。

## 概要

**{{ui:appSettings.about.watchVideo}}** または **{{ui:appSettings.about.openGuide}}** をクリックすると、既定のブラウザーで動画またはガイドが開きます。画面言語を変更すると、両方のリンク先がその言語のページに自動で切り替わります。

## 例

- [ショートカットで戦闘中にオーバーレイを調整する](./examples/combat-shortcuts.md)
## 関連ページ

- [ロードアウト](./loadouts.md)：監視設定一式の保存・切り替え・共有。
- [アップデート、トレイ、設定の復旧](./update.md)
