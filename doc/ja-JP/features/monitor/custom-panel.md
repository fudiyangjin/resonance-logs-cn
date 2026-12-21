# カスタムモニター

**{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.customPanel}}** では、Buff とカウンターを同じ一覧に表示したり、カウンターをリングで表示したりできます。オーバーレイ上でエリアごとに移動や拡大・縮小ができます。

![カスタムモニターエリア](../../../shared/img/monitor/buff_3.png)

## モニターエリアの種類

| 種類 | 作成方法 | 内容 | 設定は必要？ |
| --- | --- | --- | --- |
| **{{ui:skillMonitor.customPanel.kind.factor}}** | **{{ui:skillMonitor.customPanel.newFactor}}**（S3 以前のシーズン） | 現在装備している因子のエネルギー、因子 Buff 効果 | 不要。自動生成 |
| **{{ui:skillMonitor.customPanel.kind.seasonNode}}** | **{{ui:skillMonitor.customPanel.newFactor}}**（S4 以降） | 有効化済みシーズンノードの Buff 効果 | 不要。自動生成 |
| **{{ui:skillMonitor.customPanel.kind.manual}}** | **{{ui:skillMonitor.customPanel.new}}** | 手動で選んだ Buff とカウンター | 必要 |
| **{{ui:skillMonitor.customPanel.kind.ring}}** | **{{ui:skillMonitor.customPanel.new}} → {{ui:skillMonitor.customPanel.appearance}} → {{ui:skillMonitor.customPanel.appearance.ring}}** | カウンターのみ | 必要 |

**{{ui:skillMonitor.customPanel.newFactor}}** をクリックすると、アプリが現在のシーズンに応じて作成する種類を自動で決めます。S4 以降はシーズンノードエリア、それ以前のシーズンでは因子設定エリアになります。

> [!IMPORTANT]
> 因子やノードの発動状況を見たいなら、**因子エリアを新規作成するだけ**で十分です。カウンターを自分で設定する必要はありません。

## 因子設定エリア

作成すると、現在装備している因子に基づいて項目が自動生成されます。よくあるものは次のとおりです：

- **真実因子 A / B エネルギー**：カウントの進捗；
- **真実因子 A / B Buff 効果**：因子発動後の Buff 持続時間。

項目はすべてシステムが管理します：

- マップ切り替え時にまとめて 1 回同期され、以降ゲーム内で因子パスを切り替えたり装填因子を変更したりすると、項目も自動で更新されます；
- 因子エリアには Buff やカウンターを手動で追加**できません**。

**表示名の変更：**

| 項目 | 変更場所 |
| --- | --- |
| エネルギーなどのカウント系項目 | 因子エリアを選択した状態で、**{{ui:skillMonitor.customPanel.kind.factor}}** で slot（名前 / 説明）を検索し、カスタム表示名を入力します。slot テンプレートごとに保存され、プロファイルを切り替えても引き継がれます |
| Buff 効果の項目 | [Buff モニター · Buff 別名設定](./buff.md#名前とアイコン)（グローバルに適用） |

## シーズンノードエリア

S4 以降、**{{ui:skillMonitor.customPanel.newFactor}}** で作成されるのはシーズンノードエリアです。有効化済みノードの Buff 効果を表示し、ノードを有効化すると自動で現れます。**表示名の設定は不要**です。

![S4 シーズンノードエリア](../../../shared/img/changelog/v0.2.1_1.png)

## 手動エリア

**{{ui:skillMonitor.customPanel.new}}** をクリックして作成し、中身を追加します：

- **{{ui:skillMonitor.customPanel.addBuff}}**：Buff 検索から選択し、現在のモニターエリアにだけ追加します。[複合 Buff](./buff.md#複合-buff) も選べます；
- **{{ui:skillMonitor.customPanel.entries.stateOnly}}**：Buff の行を常に表示し、有効 / 無効だけを示します（時間は表示しません）；
- **{{ui:skillMonitor.customPanel.counter.title}}**：プリセットカウンターと[自分で定義したカウンター](#カスタムカウンター)からスロットを選びます；
- **{{ui:skillMonitor.customPanel.hideWhenZero}}** をオンにすると、累積カウントが 0 の間は項目を非表示にします。クールダウンの残り時間は引き続き表示されます。
- **{{ui:skillMonitor.customPanel.counter.voiceConfigure}}**：カウントが目標に達したときに読み上げます。

監視エリアの項目一覧では、カウンターの表示名の変更、並び替え、削除ができます。Buff の項目は ⚙ で名前・アイコン・警告・読み上げを設定します。

> [!NOTE]
> 同じ Buff やカウンタースロットは、**すべての**カスタムモニターエリアを通して 1 回しか使えません。ほかのエリアで使用中の項目には「すでに xxx に存在」と表示されます。Buff モニターとバフ稼働率はこの制限を受けず、ここに置いた Buff もそれらのエリアで通常どおり表示されます。

### カウンターをリングで表示する

手動エリアの **{{ui:skillMonitor.customPanel.appearance}}** の既定値は **{{ui:skillMonitor.customPanel.appearance.text}}** です。エリアに Buff がなければ、**{{ui:skillMonitor.customPanel.appearance.ring}}** を選ぶとスロットごとに 1 つのリングが横に並びます。

カウンターの横の **{{ui:skillMonitor.customPanel.counter.splitToRing}}** をクリックすると、そのスロットだけが新しいリングエリアに移ります。元のエリアに戻すときや、別の既存エリアに移すときは、**{{ui:skillMonitor.customPanel.counter.moveTo}}** からエリアを選びます。表示名と非表示の設定は引き継がれます。

中央にはスロットの **{{ui:skillMonitor.customPanel.counterEditor.slot.displayMode}}** に従って数値が表示され、外周には目標値に対する割合が表示されます。目標値がない場合はリングが空のままで、中央にカウントが表示されます。クールダウン中は中央に残り時間が表示されます。

> [!TIP]
> 目標値が 3 で表示が **{{ui:skillMonitor.customPanel.counterEditor.display.remainingToThreshold}}** の場合、中央の数字が 3 から 0 に減るにつれてリングが空になります。**{{ui:skillMonitor.customPanel.hideWhenZero}}** をオンにすると、累積 0 回で残り 3 回のときは非表示になります。累積 3 回で残り 0 回のときは表示されたままです。

### 組み込みプリセットカウンター

発動が Buff として現れず、カウントが必要なものもあります（「数回攻撃するごとに 1 回発動」「内部クールダウン」など）。アプリには次のプリセットが組み込まれており、カウンター追加時にそのまま選べます：

| 分類 | プリセット |
| --- | --- |
| 共通 / クラス | 超越発動回数、磐石の心発動回数、狂乱斬りコンボ回数、猛撃追撃回数、花崗怒涛追撃回数、審判追撃回数 - 光盾、審判追撃回数 - 防盾 |
| 幻想衝撃 | 幻想衝撃スタック - 30 - フロストメイジ、幻想衝撃スタック - 30 - ビートパフォーマー |
| 専精パッシブ | 炎角 - パッシブ |
| モジュール / セット | N20-治療ロボットクールダウン、N20-ティナ攻撃力ダウンクールダウン |
| S4 | 重装S4・自動竜砲、重装S4・追加神影螺旋、射线S4・氷の灌注4セット、森語S4・灵感X6 蒼月の慰め |

### カスタムカウンター

プリセットで足りない場合は、**{{ui:skillMonitor.customPanel.counter.title}}** の **{{ui:skillMonitor.customPanel.counterEditor.new}}** をクリックし、フォームでカウンターを定義します。設定できる項目は組み込みプリセットとまったく同じです。まず **{{ui:skillMonitor.customPanel.counterEditor.copyFromPreset}}** してから調整するのが手軽です。

カウンターは 2 つの部分からなります：

- **{{ui:skillMonitor.customPanel.counterEditor.sources}}**：どのイベントでカウントが増えるか。いずれかのカウント元が発生すると、増分が全スロットに加算されます。カウント元がなくても構いません（バフだけで動くクールダウンなど）。
- **{{ui:skillMonitor.customPanel.counterEditor.slots}}** の各項目はテキスト 1 行またはリング 1 つで表示され、目標値・リセット規則・クールダウンを個別に設定できます。

保存したカウンターはプリセットと一緒に一覧に表示され、同じようにモニターエリアへの追加や音声読み上げの設定ができます。✎ で編集、🗑 で削除します。入力に不足があると、保存時に修正が必要な項目へ移動します。

スキル・ダメージ・Buff は名前で検索できます。名前表にないものは ID を入力して Enter で追加します。あまり使わない設定は、各カウント元とスロットの **{{ui:skillMonitor.customPanel.counterEditor.advanced}}** にまとめています。

> [!NOTE]
> 旧バージョンの「カスタムカウンタールール」（因子テンプレートを選んで組み合わせるもの）は因子エリアに置き換えられました。アップデート後、これらのルールは自動で削除され、モニターエリアのエントリと音声読み上げも一緒に削除されます。

#### カウント元

| 種類 | 加算されるタイミング |
| --- | --- |
| スキル発動 / スキル発動完了 | 選んだスキルを発動したとき（または発動が完了したとき） |
| スキル持続中の定期加算 | 選んだスキルの持続中、一定間隔ごと |
| {{ui:skillMonitor.customPanel.counterEditor.kind.damageBySkillKey}} | 選んだダメージが命中するたび。**{{ui:skillMonitor.customPanel.counterEditor.advanced}}** で「{{ui:skillMonitor.customPanel.counterEditor.field.hitsRequired}}」と{{ui:skillMonitor.customPanel.counterEditor.field.requiredTypeFlags}}（{{ui:skillMonitor.customPanel.counterEditor.flag.crit}}・{{ui:skillMonitor.customPanel.counterEditor.flag.block}}・{{ui:skillMonitor.customPanel.counterEditor.flag.lucky}}など）を設定可能 |
| スキル命中（複数対象は1回） | 同時に複数の対象に命中しても、最も多く命中した対象の分だけ数える |
| 自分への命中 | 選んだダメージが自分に命中したとき（自己回復など） |
| 任意の命中 / 被ダメージ | 自分が任意の命中を与えたとき / ダメージを受けたとき（被ダメージは対象ダメージを限定可能） |
| バフ獲得 | 選んだ Buff を獲得したとき |
| バフスタック消費 | 選んだ Buff のスタックが指定数減るごと |
| バフ持続中の定期加算 | 選んだ Buff がある間、一定間隔ごと |
| バフ中の移動距離 | 選んだ Buff がある間、指定距離を移動するごと |
| 戦闘リソース消費 | 戦闘リソースを指定量消費するごと |

#### スロット

| 設定 | 説明 |
| --- | --- |
| 目標値 | 空欄なら目標なし。設定すると **{{ui:skillMonitor.customPanel.counterEditor.slot.displayMode}}**（カウント・カウント/目標・残り・割合）と「目標到達後に 0 から数え直す」を選べます |
| 関連バフ | Buff を1つ選び、「獲得時 / 変化時 / 消滅時」にカウントをどうするかを指定します。自分のバフか任意の味方のバフかも選べます |
| クールダウン | 「カウント停止」「リセットして停止」「リセットしてクールダウン開始」で始まり、パネルに進行状況が表示されます。「クールダウン終了後」で次の動作を決めます |
| 詳細 | 関連バフのソース設定 ID、条件バフがある間の別クールダウン、ダンジョン開始時のクールダウン、指定ダメージ命中時やパッシブスキル発動時の動作、属性による目標値・クールダウンの短縮 |

選べる動作：

| 動作 | 効果 |
| --- | --- |
| 何もしない | カウントは変わりません |
| リセット | カウントを 0 に戻します |
| カウント停止 | 加算を止めます。クールダウン設定時はクールダウンも開始します |
| カウント再開 | 加算を再開します |
| リセットしてカウント開始 | 0 に戻して加算を続けます |
| リセットして停止 | 0 に戻して加算を止めます。クールダウン設定時はクールダウンも開始します |
| リセットしてクールダウン開始（カウント継続） | 0 に戻してクールダウンを開始し、その間も加算を続けます |

これは上級者向けの機能です。一般的にはプリセットか因子エリアで十分です。

## モニターエリアのスタイル

エリアごとに **{{ui:panelStyle.title}}** を設定でき、ゲームを起動せずにプレビューできます。リング表示では **{{ui:skillMonitor.customPanel.ringLabelSize}}**、**{{ui:skillMonitor.customPanel.ringGap}}**、色を調整できます。テキスト表示では上部にサンプル行が 100% の大きさで表示され、以下の項目を調整できます。

- フォントサイズ、行間。名前は左、数値は右に置かれ、間隔は自動で空きます。
- **{{ui:panelStyle.rowHeight}}**：スライダーの左端が **{{ui:panelStyle.auto}}**（文字がちょうど収まる高さで、文字サイズに合わせて変わります）で、右へ動かすとバーが太くなります。バーが文字より低くなることはありません。
- **{{ui:panelStyle.rowWidth}}**：既定は **{{ui:panelStyle.auto}}** で内容に合わせます（260～360px）。スライダーを動かすと固定され、**{{ui:panelStyle.auto}}** で元に戻ります。最も狭くしても、アイコン・数値・名前の数文字は収まります。
- パネル全体の拡大・縮小は、引き続きレイアウト編集中にパネル右下をドラッグします。
- 進捗のない行（カウンターや、有効かどうかだけを表示する Buff など）も含め、すべての行にバーの背景があるため、幅・バーの高さ・バーの背景色がどの行でも分かります。
- **{{ui:panelStyle.showIcon}}**：各バーの前に対応する Buff のアイコンを表示します（カスタムアイコンを設定していればそれを使用）。組み合わせ Buff は代表メンバーのアイコン、「{{ui:skillMonitor.buff.composite.modeSequence}}」組み合わせは現在有効なメンバーのアイコン（準備完了中は最初のメンバー）を表示します。カウンターにはアイコンがなく、空きを残してバーをそろえます。
- 名前 / 数値 / プログレスバーの色と不透明度、および **{{ui:panelStyle.trackColor}}**（プログレスバーの背景色）。明るい場面でも読みやすくしたい場合は、ページ上部の **{{ui:hudScheme.open}}** で「{{ui:hudScheme.scheme.contrast.name}}」を選びます。

### 共有スタイル

複数のパネルを同じ見た目にしたいときは、1 つずつ調整する必要はありません。スタイル欄の一番上の **{{ui:panelStyle.rowStyle.label}}** で **{{ui:panelStyle.rowStyle.new}}** を押すと、このパネルの今の見た目からスタイルを作れます。ほかのパネルではそれを選ぶだけです。

- 共有スタイルが扱うのは、文字サイズ、行間、幅、バーの高さ、バー前のアイコンです。色、バーの背景色、影と背景は各パネル独自のままで、配色と「{{ui:overlay.style.followBase}}」でそろえます。
- スタイルに従うパネルでこれらのスライダーを動かすと共有スタイル自体が変わり、従うすべてのパネルが一緒に変わります。上に使用中のパネル数が表示されます。
- すべてのロードアウト、スキルモニターとモンスターモニターのテキストパネル（テキスト Buff、モンスター Buff、Boss 予告、エンティティ持続、ヘイト、HP、モンスタースキル、スタン）が同じスタイル一覧を共有するので、全部をそろえることも、一部をスタイル A、一部をスタイル B にすることもできます。
- **{{ui:panelStyle.rowStyle.own}}** に戻したりスタイルを削除したりしても、パネルは今の見た目を保ち、その後は個別に調整できます。
- ロードアウトを共有・エクスポート・公開すると、スタイルの値が各パネルに書き込まれます。受け取った側の見た目は同じですが、スタイル自体は増えません。

## 例

- [因子エネルギーとシーズンノードを自動表示する](./examples/factor-energy.md)
- [プリセットカウンターで炎角の絶対幸運を見張る](./examples/preset-counter.md)