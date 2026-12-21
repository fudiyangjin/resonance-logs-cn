# キャラクターパネル

**{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.panelAttr}}** では、{{ui:game.panelAttr.11720}}・{{ui:game.panelAttr.11710}}・{{ui:game.panelAttr.11020}}・{{ui:game.panelAttr.11930}}・{{ui:game.panelAttr.11780}}などをオーバーレイに表示できます。戦闘中に Buff で数値がどう変わるかをリアルタイムで確認できます。

## 設定

- **{{ui:panelAttr.addTitle}}** で属性をクリックすると、オーバーレイに表示されます。行の × を押すと非表示になります。
- **{{ui:skillMonitor.panelAttr.displayColor}}** で属性ごとに色を設定できます。
- オーバーレイの表示順を変えるには、行の左にあるつまみをドラッグするか、**{{ui:monitorUi.moveUp}}** と **{{ui:monitorUi.moveDown}}** を使います。
- **{{ui:panelStyle.title}}** で行間、フォントサイズ、名前と数値の間隔を調整できます。

属性が一部しか表示されない、または数値が明らかに遅れている場合は、シーンを一度切り替えると完全な同期に戻ります。

オーバーレイにこのエリアを表示するかどうかは、このタブ上部の **{{ui:hudPanel.showOnOverlay}}** で切り替えます（[オーバーレイの表示とレイアウト](./overlay.md) を参照）。

## 例

- [バースト中にステータスを確認する](./examples/burst-attributes.md)
