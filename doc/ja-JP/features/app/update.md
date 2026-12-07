# アップデート、トレイ、設定の復旧

## 自動更新

Windows では起動の 2 秒後に一度、更新を確認します。初期設定では、新しいバージョンが見つかると左サイドバー下部に **{{ui:updater.available}}** が表示されます。クリックするとダウンロードが始まります。

**{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}} → {{ui:appSettings.behavior.title}}** で **{{ui:appSettings.behavior.autoUpdate}}** をオンにすると、新しいバージョンを自動でダウンロードします。すでに更新が見つかっていればすぐにダウンロードし、確認中であればその結果を使います。未確認の場合や前回の確認で最新版だった場合は、その場で確認します。

サイドバーにダウンロードの進捗が表示されます。検証が済むとすぐにインストールしてアプリを再起動します。途中で設定をオフにしても、開始済みのダウンロードとインストールは完了します。更新に失敗した場合は、サイドバーの **{{ui:updater.retry}}** をクリックしてください。

アップデートしても、ロードアウト、テーマ、音声、履歴はすべて保持されます。[ダウンロードページ](https://github.com/fudiyangjin/resonance-logs-cn/releases/latest) からインストーラーを入手して上書きインストールすることもいつでもでき、**ユーザー設定フォルダーを削除しない限り**、データが失われることはありません。

> [!TIP]
> 自動更新による再起動で、進行中の戦闘記録が中断されることがあります。戦闘の合間に手動で更新したい場合は、自動更新をオフにしてください。

## システムトレイ

メインウィンドウの閉じるボタンをクリックしても、既定では画面右下のトレイに隠れるだけで、オーバーレイ、集計、音声はそのまま動作します。トレイアイコンを右クリックすると次のメニューがあります。

| メニュー項目 | 動作 |
| --- | --- |
| **Show Settings** | メインウィンドウを再び開く |
| **Show Live Meter** | リアルタイム DPS ウィンドウを表示する |
| **Reset All Windows** | すべてのウィンドウを既定の位置とサイズに戻す。ウィンドウが画面外に出てしまったときに使う |
| **Disable Clickthrough** | DPS ウィンドウのクリックスルーを解除し、再びドラッグできるようにする |
| **Quit** | アプリを完全に終了する |

閉じるボタンでそのまま終了させたい場合は、**{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}}** で **{{ui:appSettings.behavior.exitOnClose}}** をオンにしてください。

## 設定の復旧

監視設定ファイルが破損した場合（書き込み中の停電など）、アプリは起動時に自動で使える状態に復旧し、**{{ui:monitoring.recovery.noticeTitle}}** と表示します。

- 読み込めなかった元の設定は、通知に表示される復旧フォルダーに残され、削除されません。
- ほかのアプリ設定には影響しません。

自動復旧に失敗した場合は **{{ui:monitoring.recovery.errorTitle}}** と表示されます。まず **{{ui:monitoring.recovery.reload}}** をクリックし、それでも解決しない場合は **{{ui:monitoring.recovery.openLogs}}** をクリックしたうえで、**{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.diagnostics}}** で **{{ui:settings.debug.createDiagnosticsBundle}}** を実行し、報告に添付してください。

> [!TIP]
> 定期的に [ロードアウトをエクスポート](./loadouts.md#インポートとエクスポート) しておくのが最も簡単なバックアップ方法です。OS の再インストールや PC の買い替えのときは、そのままインポートすれば元どおりです。
