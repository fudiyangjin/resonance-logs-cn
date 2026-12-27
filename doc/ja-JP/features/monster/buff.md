# ターゲット Buff

**{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.buff}}** では、ターゲットに付いているどの Buff をモンスター Buff エリアに表示するかを設定します。

## パネルごとの表示

ページ上部でパネルを選んでから Buff を検索します。自分が維持する脆弱はスキル欄の横、ボスのギミックは HP バーの横など、目的ごとに配置できます。**{{ui:monsterBuffPanel.add}}** でパネルを追加し、名前とスタイルを設定します。位置と倍率はレイアウト編集で個別に変更できます。

各 Buff が属するパネルは一つです。すでに別のパネルにある場合は、検索結果の「ここに移動」で付与元、優先順位、警告、音声設定を保ったまま移動できます。パネルを削除すると中の Buff はデフォルトパネルに戻ります。アップデート前の設定と配置もデフォルトパネルに引き継がれます。

## 2 種類の監視方式

ページには 2 枚のカードがあり、それぞれで検索して追加します。

| 方式 | 表示条件 | 向いている用途 |
| --- | --- | --- |
| **{{ui:monsterMonitor.buffGroups.self.title}}** | **自分**がターゲットに付与したものだけを表示 | 自分が維持を担当する脆弱や DoT |
| **{{ui:monsterMonitor.buffGroups.global.title}}** | 誰が付与したかに関係なく、ターゲットに付いていれば表示 | Boss 自身のギミック Buff、パーティ共通の Debuff |

同じ Buff はどちらか一方にしか所属できません。もう一方のカードで追加すると自動的に移動します。

**{{ui:monsterMonitor.buffGroups.self.monitorAll}}** を有効にすると、割り当て済みの Buff は指定のパネルに、それ以外の自身付与 Buff はデフォルトパネルに表示されます。有効な間も割り当てや優先順位を変更できます。

追加した Buff はタグとして表示されます。**★** で優先表示、**⚙** で名前・警告・読み上げを変更、**×** で削除します。

ページ下部の **{{ui:panelStyle.title}}**（既定で折りたたみ）では、行間、フォントサイズ、**{{ui:panelStyle.rowWidth}}**、**{{ui:panelStyle.rowHeight}}**、名前 / 数値 / プログレスバーの色と不透明度、**{{ui:panelStyle.trackColor}}** を調整でき、**{{ui:panelStyle.showIcon}}** もオンにできます。幅とバーの高さの使い方は [カスタムモニター](../monitor/custom-panel.md#モニターエリアのスタイル) を、複数のパネルを同じ見た目にするには [共有スタイル](../monitor/custom-panel.md#共有スタイル) を参照してください。

## 優先表示

**{{ui:priorityList.title}}** では、先頭に出したい Buff を数個選ぶだけで、残りは既定の順で表示されます。Buff のタグで **★** を押しても優先表示にできます。任意の Buff を検索して追加でき、「{{ui:monsterMonitor.buffGroups.self.monitorAll}}」でしか表示されない Buff も選べます。Buff を監視から削除しても、リスト内の位置は残ります。

## バフ設定

**{{ui:buffSettings.tab}}** サブタブには、ターゲット Buff（自分が付与 / 全体）と [味方の Buff](./teammate.md) が並び、行を開くとその場で編集できます。Buff のタグの **⚙** でも同じ編集画面が開きます。

| 設定 | 役割 |
| --- | --- |
| **{{ui:buffSettings.name}}** | オーバーレイに表示する名前。[ライブモニター](../monitor/buff.md) と共通で、全プロファイル共通 |
| **{{ui:buffSettings.alert}}** | 残り時間が設定秒数以下になるとハイライト。点滅も選択可能。秒数は直接入力（0.1〜3600 秒、0.1 秒単位） |
| **{{ui:monitorUi.voice}}** | 獲得時 / 残り x 秒 / 終了時の読み上げ。下記を参照 |

警告と読み上げは、2 枚のカードのどちらかに入っている Buff にだけ設定できます（「{{ui:monsterMonitor.buffGroups.self.monitorAll}}」がオンならどの Buff でも可）。Buff を監視から削除すると、警告と読み上げもまとめて削除されます。味方の Buff は名前だけ変更できます。

## 音声読み上げ

**{{ui:buffSettings.tab}}** の **{{ui:monitorUi.voice}}** で、監視中の Buff に **獲得時 / 残り x 秒 / 終了時** の読み上げを設定できます。対象範囲は Buff が入っているカードで決まり、[読み上げの一覧](../voice/README.md) にも表示されます：

- **{{ui:monsterMonitor.buffVoice.scope.localPlayerSource}}**：自分が付与した分だけで判定します。味方が付与した同名 Buff では、読み上げが発生したり延長されたりしません
- **{{ui:monsterMonitor.buffVoice.scope.anySource}}**：Buff 全体が存在するかで判定します。複数人が付与している場合、最初の 1 件が現れた時点を獲得、最後の 1 件が消えた時点を終了とみなします

## よく使う Debuff 一覧

| 幻想 | 検索名 | Buff ID | 効果 |
| --- | --- | --- | --- |
| 劇毒蜂巣 | ヴェノム脆弱（劇毒蜂巣） | 2110099 | モンスターの被ダメージアップ |
| ロリーラ | 呪術（ロリーラ） | 2110111 | モンスターへの与ダメージアップ |
| ロリーラ | 呪術スタック（ロリーラ） | 2110135 | スタック式の与ダメージアップ |

プレイヤー側のバフや幻想 CD は [ライブモニター · Buff モニター](../monitor/buff.md#よく使う-buff-リファレンス) を参照してください。

## 例

- [自分が付与した脆弱を監視し、切れる前に知らせる](./examples/vulnerability.md)
- [ロリーラ幻想 Buff とスタックを監視する](./examples/lorola.md)