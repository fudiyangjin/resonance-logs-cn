# オーバーレイの表示とレイアウト

ページ見出しの **{{ui:hudDomain.toggle.show}}** / **{{ui:hudDomain.toggle.hide}}** がモンスターオーバーレイのマスタースイッチで、見出しの下に現在の状態が表示されます。各エリアを表示するかどうかは、そのタブ上部の **{{ui:hudPanel.showOnOverlay}}** で決めます。タブの緑の点は表示中であることを示します。

ターゲット Buff の表示スイッチは、すべてのモンスター Buff パネルに適用されます。レイアウトの編集中は、パネルごとに位置と大きさを調整できます。

| エリア | スイッチのあるタブ | 既定 | 内容 |
| --- | --- | --- | --- |
| **モンスター Buff エリア** | **{{ui:monsterMonitor.tabs.buff}}** | 表示 | [ターゲット Buff](./buff.md) |
| **味方 Buff エリア** | **{{ui:monsterMonitor.tabs.teammate}}** | 表示 | [味方 Buff](./teammate.md) |
| **味方 CD エリア** | **{{ui:monsterMonitor.tabs.teammateCd}}** | 非表示 | [味方 CD](./teammate-cd.md) |
| **ヘイトリストエリア** | **{{ui:monsterMonitor.tabs.hate}}** | 非表示 | [ヘイトリスト](./hate.md) |
| **スタンバーゲージエリア** | **{{ui:monsterMonitor.tabs.stun}}** | 非表示 | [スタンバー](./status.md#スタンバー) |
| **HP バーエリア** | **{{ui:monsterMonitor.tabs.hp}}** | 非表示 | [HP バー](./status.md#hp-バー) |
| **戦闘リストエリア** | **{{ui:monsterMonitor.tabs.roster}}** | 非表示 | [戦闘リスト](./roster.md) |
| **味方幻想エリア** | **{{ui:monsterMonitor.tabs.fantasy}}** | 非表示 | [味方幻想](./status.md#味方幻想) |
| **Boss DBM エリア** | **{{ui:monsterMonitor.tabs.bossDbm}}** | 非表示 | [Boss DBM](./boss-dbm.md) |
| **エンティティ持続エリア** | **{{ui:monsterMonitor.tabs.entityDuration}}** | 非表示 | [エンティティ持続](./entity-duration.md) |
| **モンスタースキルエリア** | **{{ui:monsterMonitor.tabs.monsterSkill}}** | 非表示 | [モンスタースキル](./monster-skill.md) |

## 文字スタイル

ページ上部 **{{ui:skillMonitor.main.general.title}}** カードの **{{ui:hudTextStyle.base.title}}** で、モンスターオーバーレイの文字の影と背景を設定します。各パネルのスタイルで **{{ui:overlay.style.followBase}}** をオンにすると従い、オフにすると自分の設定に戻ります。更新時、もともと既定と同じだったパネルは自動的に従う設定になるため、見た目は変わりません。

## レイアウト編集

上部の **{{ui:hudEdit.open}}** をクリックすると、各エリアをドラッグ・リサイズでき、リアルタイムデータがない場合はプレースホルダーでプレビューします。位置合わせ・微調整・編集ツールバーは [レイアウトを編集する](../monitor/overlay.md#レイアウトを編集する) を参照してください。

## 例

- [ロールに合わせてモンスターオーバーレイを配置する](./examples/tank-overlay.md)
