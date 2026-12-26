# 表示設定

**{{ui:routes.tools.dps}} → {{ui:routes.dps.settings}}** で設定するページを選びます。

- **{{ui:dps.config.rules}}** — 除外対象、訓練時間、ターゲットの固定方法は以降の戦闘に適用されます。履歴の記録と保存件数はアプリ設定で変更できます。
- **{{ui:dps.config.live}}** — 戦闘中とライブウィンドウで履歴を見るときの列、名前、単位を設定します。コンパクトモードでは合計、DPS または TDPS、割合を表示します。通常の表に戻すと、保存した列と順序で編集できます。
- **{{ui:dps.config.history}}** — メインウィンドウの履歴の列、名前、数値形式、タイムラインはライブ表示と個別に設定できます。 ライブとメインのどちらの表示設定でも、死亡リプレイの列を展開して両方に適用できます。
- **{{ui:dps.config.appearance}}** — 配色とサイズは各タブでプレビューできます。おすすめスタイルは適用前に確認できます。職業色と行の強調は両方のウィンドウで共通です。

ページ上部に現在の DPS プロファイルを使うロードアウトが表示されます。現在のロードアウトだけを変更するには、先にプロファイルを複製します。

> [!NOTE]
> これらの設定は **DPS 設定プロファイル** に保存され、[ロードアウト](../app/loadouts.md) と一緒に切り替え・エクスポートされます。パケットキャプチャ、ショートカット、ログなどのアプリ全体の設定は [アプリ設定](../app/README.md) に移動しました。

共有でロードアウト全体を選び、**{{ui:share.publish.exportLegacy}}** で 0.3.1 用ファイルを出力できます。一部の項目や新しいリソースの共有には通常の共有ファイルを使います。

## ライブ

### 共通設定

| 設定 | 説明 |
| --- | --- |
| **{{ui:settings.common.name.your}}** / **{{ui:settings.common.name.others}}** | 名前、クラス、名前 - クラス、名前 - スペックを表示、または非表示（動画撮影時によく使います） |
| **能力スコア / シーズン強度** | 自分と他プレイヤーのスコアを名前の横に表示するか |
| **最高値に合わせてスケール** | バーの長さを全体の最高値基準にするか、合計基準にするか |
| **数値を短縮表示** | DPS / TPS / 能力スコアを短縮表示するか |
| **{{ui:settings.common.abbreviationStyle}}** | {{ui:settings.common.abbreviationStyle.western}} または {{ui:settings.common.abbreviationStyle.cn}} |
| **{{ui:settings.common.decimalPlaces}}** | 1～4 桁 |
| **{{ui:settings.live.fantasyCastIcons}}** | 装備中の幻想 2 つのアイコンをプレイヤー名の横に表示（ホバーで改造段階を確認） |
| **{{ui:settings.live.refreshRate}}** | 50～2000 ms。低いほど滑らかですが、CPU 負荷も増えます |

### 列

**{{ui:settings.common.columns.dpsPlayers}}**、**{{ui:settings.common.columns.dpsSkills}}**、回復、被ダメージ、**{{ui:settings.common.columns.deathReplay}}** には、それぞれ列の設定があります：

- スイッチで列の表示・非表示を切り替え；
- 矢印で列の順序を変更；
- **カスタム列名**を入力でき、空欄なら既定の列名を使用。

死亡リプレイの列はライブと履歴で共通です。

### 訓練用ダミー

| 設定 | 説明 |
| --- | --- |
| **{{ui:settings.live.trainingWindow}}** | 対象をロックすると計測が始まります。既定は 3:03（183 秒）です。 |
| **{{ui:settings.live.trainingLockPolicy}}** | **{{ui:settings.live.trainingLockPolicy.eliteDummies}}** では訓練場のエリートダミー（ID 115 と 122）のみが対象です。**{{ui:settings.live.trainingLockPolicy.firstMonster}}** では除外リストにないすべてのモンスターが対象です。 |

どちらのモードでも、自分か召喚物が条件を満たす対象に初めてダメージを与えたパケットだけを使います。そのパケットに複数の候補がある場合は、自分のキャラクターからの水平距離（X/Z 平面）が最も短い対象をロックします。その後に移動したり攻撃対象を変えたりしても、ラウンド終了までロックした対象へのダメージだけを集計します。

距離を計算できる対象を優先します。最短距離の対象が複数いる場合や、どの対象の距離も分からない場合は、パケット内で先に命中した対象を選びます。

訓練用ダミーの流れは [例：訓練用ダミーモードで 3 分間の火力を測る](./examples/dummy-rotation.md) を参照してください。

### 除外対象

**{{ui:settings.live.excludedMonsters}}** に登録したモンスターへのダメージは DPS 統計と履歴に含めません。これらのモンスターだけを攻撃しても戦闘は始まらず、どちらのモードでもロックされません。

- **{{ui:settings.live.excludedMonsters.presets}}**：クリック一つで追加できます。内蔵は **{{ui:settings.live.excludedMonsters.preset.relayDummy}}**（#3000090）：この戦闘幻想が置く敵対ダミーは受けたダメージの一部を周囲のモンスターへ転送するため、ダミーへの攻撃自体は実際の火力ではありません。転送されたダメージは引き続き召喚者の分として集計され、スキル一覧にはダミーのパッシブとして表示されます。
- **{{ui:settings.live.excludedMonsters.searchTitle}}**：名前またはモンスター ID で検索してクリックで追加。表にない数値 ID もそのまま追加できます。
- 除外中のモンスターをクリックすると削除します。

> [!NOTE]
> ダメージ数値オーバーレイとカウンターには影響せず、これらの命中も表示・集計されます。変更はそれ以降の命中にのみ適用され、保存済みの履歴は変わりません。

## 履歴

メインウィンドウの名前、数値形式、列、タイムラインは個別に保存されます。

| 設定 | 説明 |
| --- | --- |
| **{{ui:settings.history.timeline.laneH}}** | 各レーンの高さ |
| **{{ui:settings.history.timeline.curveH}}** | DPS 曲線エリアの高さ |
| **{{ui:settings.history.timeline.instantWindow}}** | 瞬間 DPS 曲線が直近何秒を集計するか |
| **{{ui:settings.history.fantasyCastIcons}}** | 戦闘全体で最近発動した幻想 2 種をプレイヤー名の横に表示 |

## 例

- [テーブルの表示列をカスタマイズする](./examples/table-columns.md)
