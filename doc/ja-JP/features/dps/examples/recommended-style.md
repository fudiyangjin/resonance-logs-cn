# おすすめスタイルをワンクリックで適用する

関連ページ：[テーマと外観](../themes.md)

**シナリオ**：DPS ウィンドウの配色、列、ヘッダーをいじっているうちにまとまりがなくなってしまいました。開発者がすすめる一式のスタイルをそのまま使い、そこから微調整したいとします。ゲームオーバーレイの各パネルも、まとめて統一した配色にしたいところです。

## ステップ 1：おすすめスタイルを適用する

1. **{{ui:routes.tools.dps}} → {{ui:routes.dps.settings}} → {{ui:dps.config.appearance}}** を開きます。
2. **{{ui:themes.presets.reference.title}}** でプレイヤー表とスキル表を確認し、**{{ui:dps.config.applyRecommended}}** を選んで確定します。
3. カラープリセットは色だけ、サイズプリセットは寸法だけを変更します。おすすめの外観は配色、表の外観、ヘッダー配置を変更します。統計列、名前と数値の形式、履歴の表示設定、除外対象、訓練設定、チャレンジのルールは維持されます。

> [!NOTE]
> おすすめスタイルは、現在のロードアウトの DPS 設定プロファイルに書き込まれます。複数のロードアウトがこのプロファイルを共有している場合は、確認画面にそれらが表示され、まとめて変わります。

## 結果

ライブ表示の配色と配置が更新されます。統計列と履歴の表示設定は維持されます。

![おすすめスタイルを適用した DPS ウィンドウ](../../../../shared/img/changelog/v0.2.6_2.ja-JP.png)

## ステップ 2：必要に応じて微調整する

おすすめスタイルをもとに、**{{ui:dps.config.appearance}}**、**{{ui:dps.config.live}}** で透明度や文字サイズなどを調整したり、[表示設定](../settings.md) で列を増減したりします。おすすめスタイルに戻したいときは、もう一度適用するだけです。

## ステップ 3（任意）：ゲームオーバーレイの配色をまとめて変える

**{{ui:routes.tools.skillMonitor}}** と **{{ui:routes.tools.monsterMonitor}}** のページ上部にある **{{ui:hudScheme.open}}** で、現在のロードアウトのゲームオーバーレイのパネルに 1 つの配色（{{ui:hudScheme.scheme.vivid.name}}・{{ui:hudScheme.scheme.contrast.name}}・{{ui:hudScheme.scheme.ice.name}}・{{ui:hudScheme.scheme.amber.name}}・{{ui:hudScheme.scheme.jade.name}}・{{ui:hudScheme.scheme.violet.name}}・{{ui:hudScheme.scheme.muted.name}}）を適用できます。変わるのは名前・数値・進捗バー・バー背景の色だけで、文字サイズ、間隔、背景はそのままです。HP、スタン、Boss の予告などの意味のある色は、どの配色でも色相が保持されます。「{{ui:hudScheme.scheme.contrast.name}}」は暗いバー背景に濃い塗りと白い文字で、明るい場面でも読みやすくなります。ほかの配色に戻すと明るいバー背景に戻ります。

> [!TIP]
> 新規インストール時は、DPS ウィンドウは最初からおすすめスタイルで、ゲームオーバーレイは「{{ui:hudScheme.scheme.vivid.name}}」の配色です。
