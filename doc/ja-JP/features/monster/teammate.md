# 味方 Buff

**{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.teammate}}** では、味方ごとに監視中の Buff を表示します。指揮役やサポート役がパーティのバフが残っているか確認するのに向いています。

既定の **{{ui:monsterMonitor.teammate.layout.matrix}}** では、誰に Buff が付いていないかを列ごとに確認できます。パネルはすべての監視対象の列の幅を確保するため、レイアウト編集で見える枠が戦闘中に使う範囲になり、表示される列の数が変わってもオーバーレイの大きさは変わりません。背景をオンにしても、背景は表示されている列にだけかかります。**{{ui:monsterMonitor.teammate.layout.compact}}** に切り替えると、各プレイヤーの名前の横に有効な監視対象だけが並びます。タグにはアイコン、名前、残り時間が表示され、幅に収まらない場合は折り返します。カテゴリごとに有効な Buff のうち最新のものを表示します。永続 Buff は 0 または 1 スタックでも ∞ と表示されます。

## 設定

- Buff を検索して **{{ui:monsterMonitor.teammate.groupTitle}}** に追加します。カテゴリ単位でまとめて追加することもできます
- 監視中の列ごとに **{{ui:monsterMonitor.style.progressColor}}** と **{{ui:monsterMonitor.style.valueColor}}** を個別に上書きできます。**{{ui:monsterMonitor.teammate.columnColorReset}}** でパネルの色に戻します
- **{{ui:panelStyle.title}}**：**{{ui:monsterMonitor.style.rowHeight}}**、**{{ui:monsterMonitor.style.nameColumnWidth}}**、**{{ui:monsterMonitor.style.buffColumnWidth}}**（マトリクス表示のみ）、**{{ui:monsterMonitor.style.deadNameColor}}**、**{{ui:monsterMonitor.style.deadRowPlacement}}**。死亡した味方は行を残し、名前は死亡時の色になり、選んだ位置へ並びます
- **{{ui:monsterMonitor.style.preciseTimer}}**：既定ではオフで、カウントダウンは秒単位で表示されます。オンにすると0.1秒単位で表示し、進捗バーを100msごとに更新します。

オーバーレイに表示するかどうかは、このタブ上部の **{{ui:hudPanel.showOnOverlay}}** で切り替えます。

## 例

- [パーティ全員にバフが付いているか確認する](./examples/team-buffs.md)
