# テーマと外観

**{{ui:routes.tools.dps}} → {{ui:routes.dps.themes}}** では、ライブ DPS ウィンドウの「見た目」——配色、サイズ、テーブルのスタイル、ヘッダーのレイアウト——を決めます。ページは **{{ui:themes.tabs.general}}**、**{{ui:themes.tabs.live}}**、**{{ui:themes.tabs.presets}}** の 3 つのタブに分かれています。

![テーマページ](../../../shared/img/dps/dps_4.png)

> [!TIP]
> いちばん手早いのは、まず **{{ui:themes.tabs.presets}}** でカラープリセットとサイズプリセットを選び、ほかのタブで微調整する方法です。

## プリセット

### おすすめスタイル

**{{ui:themes.presets.reference.title}}** は、開発者がすすめるスタイル一式（配色、テーブル、ヘッダー、表示形式、列、履歴の表示）をワンクリックで適用します。チャレンジ監視の禁止ダメージは保持されます。現在の DPS 設定プロファイルのこれらの設定を上書きし、このプロファイルを共有しているロードアウトもまとめて変わります（確認画面にそれらのロードアウトが表示されます）。新規インストール時は最初からこのスタイルです。

### カラープリセット

| プリセット | スタイル |
| --- | --- |
| **{{ui:themes.preset.color.dark.name}}** | 既定のダーク。ほとんどの場面に適しています |
| **{{ui:themes.preset.color.light.name}}** | 明るい背景 |
| **{{ui:themes.preset.color.pink.name}}** / **{{ui:themes.preset.color.green.name}}** / **{{ui:themes.preset.color.matcha.name}}** | やわらかい配色 |
| **{{ui:themes.preset.color.rainbow.name}}** | カラフルなグラデーション行 |

カラープリセットは**現在のロードアウト**のライブウィンドウに適用されます。

![カラープリセット](../../../shared/img/faq/faq_3.png)

### サイズプリセット

| プリセット | 効果 |
| --- | --- |
| **{{ui:themes.preset.size.compact.name}}** | 余白なし・ヘッダーなしで、テーブルだけを表示 |
| **{{ui:themes.preset.size.small.name}}** / **{{ui:themes.preset.size.medium.name}}** / **{{ui:themes.preset.size.large.name}}** | 行の高さ、文字サイズ、アイコンが段階的に大きくなる |

## 色

**{{ui:themes.tabs.general}} → {{ui:themes.section.colorThemes}}** で設定します：

- **{{ui:themes.section.customColorTheme}}**：背景、**背景（ライブ）**、文字、ボタン、枠線、テーブル文字、K/M/% 接尾辞、ツールチップなどの色を項目ごとに変更できます。どの項目も透明度に対応しています。
- **{{ui:themes.section.classSpecColors}}**：テーブルでクラス / スペックごとに色分けする際の色。

**背景（ライブ）** の透明度を下げると半透明のウィンドウになります。[例：透明なミニマル DPS ウィンドウ](./examples/transparent-window.md) を参照してください。

![背景の透明度を調整](../../../shared/img/faq/faq_2.png)

> [!NOTE]
> ここでの色は DPS ウィンドウにのみ影響します。メインウィンドウ自体の配色、背景画像、フォントは [アプリ設定 · 外観](../app/README.md#外観) で設定します。

## テーブル

**{{ui:themes.table.playerSettings}}** と **{{ui:themes.skillTable.settings}}** で各行の見た目を調整します：

- 行の高さ、文字サイズ、アイコンサイズ；
- 行のハイライト方式（グラデーション（下線） / グラデーション / ソリッド）、**{{ui:themes.table.rowGlowOpacity}}**、行の角丸；
- テーブルヘッダーの表示有無、高さ、文字サイズ、色；
- K/M/% 接尾辞の文字サイズ。

## コンパクトモード

**{{ui:themes.compact.enable}}** をオンにすると、プレイヤーテーブルでヘッダーが非表示になり、各行には合計（DPS）と割合のみが表示され、合計の降順に並びます。**{{ui:themes.compact.includeDetails}}** をオンにすると詳細ページにも同様に適用されます。DPS パネルでは、括弧内に **{{ui:themes.compact.option.dps}}** と **{{ui:themes.compact.option.tdps}}** のどちらを表示するかを選べます。

![コンパクトモード](../../../shared/img/dps/dps_5.png)

## ヘッダー設定

**{{ui:themes.tabs.live}} → {{ui:themes.header.title}}** では、ウィンドウ上部のバーを管理します：

- **{{ui:themes.header.overall}}**：**{{ui:themes.header.scale}}** でヘッダーの文字・ボタン・タブを比率を保ったまま拡大縮小します（スライダーを離すと保存）。**{{ui:themes.header.buttonSize}}** と **{{ui:themes.header.buttonPadding}}** はすべてのボタンに共通です。

- **{{ui:themes.header.layout}}**：編集エリアはヘッダーを縮小したもので、各行に左側と右側があります。タイマー、エンカウント名、訓練用ダミーの状態、総ダメージ、総 DPS、Boss HP、ナビゲーションタブ、操作ボタンを任意の行の左側・右側へドラッグします。行と行の間にドロップすると新しい行になり、空になった行は自動で消えます。行頭のハンドルをドラッグすると行の順序を変えられます。ドラッグしない場合は、コンポーネントをクリックしてから置きたい位置をクリックするか、フォーカスして Alt+矢印キーで移動します。コンポーネントの目のボタンで、その項目をワンクリックで表示・非表示にできます。**{{ui:settings.headerLayout.reset}}** は行・並び・間隔だけを元に戻します。
- **Boss HP**：**{{ui:themes.header.bossHealthLayout.vertical}}** または **{{ui:themes.header.bossHealthLayout.horizontal}}** を選択できます。横は狭いウィンドウで HP に 1 行を割り当てたいときに向いています。
- **ボタン**：リセット、一時停止、**{{ui:themes.header.showHeaderControl}}**、設定、最小化の各ボタンを個別に切り替えます。
- **タイマー**：**{{ui:themes.header.showActiveTimer}}** をオンにすると、True DPS に使われるアクティブ時間がタイマーの横に表示されます。
- **ナビゲーションタブ**：**{{ui:themes.header.showDeathTab}}** をオフにできます。死亡データ自体には影響しません。
- **{{ui:themes.header.showDetails}}** をオンにすると、各項目の文字サイズとウィンドウ・ヘッダーの余白を個別に調整できます。

![ヘッダーのカスタムレイアウト](../../../shared/img/dps/dps_6.png)

![ヘッダー設定](../../../shared/img/faq/faq_4.png)

## クリックスルー

**{{ui:themes.tabs.live}} → ライブウィンドウ表示設定 → {{ui:themes.liveDisplay.clickthrough}}** をオンにすると、マウス操作が DPS ウィンドウを通り抜けて背後のゲームに届きます。再びウィンドウを操作したいときは、[ショートカット](../app/README.md#ショートカット) またはトレイメニューの **Disable Clickthrough** でオフにします。

## 例

- [透明なミニマル DPS ウィンドウ](./examples/transparent-window.md)
- [ヘッダーのカスタムレイアウトと死亡リプレイ](./examples/header-death.md)
- [おすすめスタイルをワンクリックで適用する](./examples/recommended-style.md)