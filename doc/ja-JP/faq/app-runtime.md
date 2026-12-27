# よくある質問 · インストールとキャプチャ

## データ取得

### データが出ない / パケットを取得できない？

1. ゲームに入ってダメージを与えます。プレイ中にアプリを起動した場合は、一度マップを切り替えてみてください。
2. **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.network}}** で現在の方式とエラーの内容を確認します。アダプターの検出中は、ゲーム通信を確認できるよう接続したままにしてください。
3. Npcap が見つからない場合は [Npcap](https://npcap.com/) をインストールまたは修復してから **{{ui:settings.network.retry}}** を押します。
4. UU や VPN のオン・オフ、回線の変更によってゲーム通信が流れるアダプターが変わることがあります。ゲームが接続された状態で **{{ui:settings.network.retry}}** を押します。固定している場合は、先に **{{ui:settings.network.autoDevice}}** を選ぶか、**{{ui:settings.network.refresh}}** で別のアダプターを選びます。仮想アダプターを経由する場合もあります。
5. それでもゲーム通信を確認できない場合は、プロキシを一時的に切断してから再検出を試してください。解決しない場合は **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.diagnostics}}** で **{{ui:settings.debug.createDiagnosticsBundle}}** を行い、報告に添付してください。

### WinDivert と Npcap、どちらを選ぶ？

**{{ui:settings.network.auto}}** がおすすめです。まず WinDivert を使い、利用できない場合はインストール済みの Npcap を試します。WinDivert または Npcap を指定すると、そのドライバーだけを使います。方式やアダプターの変更に再起動は不要です。切り替えに失敗した場合は元の設定が残ります。詳しくは [クイックスタート](../getting-started/README.md#3-パケット取得方法を設定) をご覧ください。

### WinDivert がファイアウォールやウイルス対策ソフトにブロックされたら？

ネットワーク画面でエラーの内容を確認してください。権限不足、ファイルの欠落、システムによるブロックなどが原因で WinDivert を起動できない場合があります。管理者権限やセキュリティソフトの隔離履歴を確認してください。

自動モードで Npcap を通じてゲームデータを受信できていれば、追加の操作は不要です。[Npcap](https://npcap.com/) をインストールし、Npcap を直接指定してアダプターを自動検出することもできます。

![WinDivert が火绒にブロックされた例](../../shared/img/faq/faq_1.png)

### スキル CD、ステータス、Buff の表示が欠ける？

ゲームは**変化した**データしか送ってきません。ゲームの途中でアプリを起動すると、アプリは完全な状態を取得できません。**マップを 1 回切り替える**（テレポート、ダンジョンへの出入り、チャンネル変更）と直ります。

## インストールと設定

### アップグレードすると設定は消える？

消えません。アプリ内の [自動アップデート](../features/app/update.md#自動更新) でも上書きインストールでも、**ユーザー設定ディレクトリを削除しない限り**、ロードアウト、テーマ、音声、履歴はすべて保持されます。

### 自分の設定を他の人に共有するには？

**{{ui:routes.tools.loadouts}}** で **{{ui:loadout.page.exportButton}}** し、得られた JSON ファイルを相手に送ります。相手は **{{ui:loadout.page.importButton}}** で取り込めば OK です。[例：ロードアウトを味方に共有する](../features/app/examples/share-loadout.md) を参照してください。

外観、ショートカット、キャプチャの設定はこの PC 固有の設定で、ロードアウトと一緒には共有されません。

### ログファイルはどこ？

**{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.diagnostics}} → {{ui:settings.debug.openLogs}}**。

### 閉じるボタンを押してもアプリが動き続けている？

既定では、閉じるボタンはシステムトレイに隠れるだけです。トレイアイコンを右クリックして **Quit** を選ぶと完全に終了します。閉じるボタンで直接終了させたい場合は、**{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}}** で **{{ui:appSettings.behavior.exitOnClose}}** をオンにしてください。

### オーバーレイが画面外に出てしまった？

トレイアイコンを右クリックして **Reset All Windows** を選ぶと、すべてのウィンドウが既定の位置とサイズに戻ります。

### 監視設定が自動で復元されたというメッセージが出た？

監視設定ファイルが破損すると、アプリは自動で復元し、元のファイルも保持します。詳しくは [設定の復元](../features/app/update.md#設定の復旧) を参照してください。

### 0.0.2 / 0.0.3 からアップグレードしたら不具合が出る？

ごく初期のバージョンからアップグレードした場合のみ該当します。アプリを終了し、`%LOCALAPPDATA%\resonance-logs-cn` ディレクトリ内の `resonance-logs-cn.db` を削除してから再起動してください。
