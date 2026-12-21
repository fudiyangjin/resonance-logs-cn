# バースト中にステータスを確認する

関連ページ：[キャラクターパネル](../panel-attr.md)

**シナリオ**：バースト時にはバフを重ねるので、{{ui:game.panelAttr.11710}}・{{ui:game.panelAttr.11930}}・{{ui:game.panelAttr.11780}}がどこまで上がったかを直接見て、バフがすべて乗ったか確認したいとします。ほかのステータスは不要です。

## ステップ 1：必要なステータスだけ有効にする

1. **{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.panelAttr}}** を開きます。
2. {{ui:game.panelAttr.11710}}・{{ui:game.panelAttr.11930}}・{{ui:game.panelAttr.11780}}のうち、表示されていないものを **{{ui:panelAttr.addTitle}}** から追加します。ほかの属性は × で非表示にします。

## ステップ 2：色と順序を調整する

1. **{{ui:skillMonitor.panelAttr.displayColor}}** で、いちばん気にする{{ui:game.panelAttr.11930}}を目立つ色にします。
2. 属性一覧で{{ui:game.panelAttr.11930}}を一番上に移動します（行の左にあるつまみをドラッグするか、上へボタンを使います）。
3. **{{ui:panelStyle.title}}** で文字を大きくし、行間を詰めます。

## ステップ 3：キャラクター属性エリアをオンにする

1. **{{ui:skillMonitor.tabs.panelAttr}}** タブ上部の **{{ui:hudPanel.showOnOverlay}}** がオンになっているか確認します（既定でオン）。
2. ページ上部の **{{ui:hudEdit.open}}** をクリックし、属性エリアをスキル CD の横へドラッグします。

## 結果

バーストを始めると属性エリアの数値がリアルタイムで上がり、乗っていないバフがひと目でわかります。

> [!NOTE]
> ステータスの一部が表示されない、または明らかに遅れている場合は、一度シーンを切り替えると完全に同期し直されます。
