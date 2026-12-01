# モンスターモニター

**{{ui:routes.tools.monsterMonitor}}** は独立した**モンスターオーバーレイ**で、**現在の攻撃ターゲット**の情報を表示します：ターゲットに付いている Buff / Debuff、味方が付与した効果、ヘイト、スタン値、HP、さらに Boss スキルの予兆とフィールド上のエンティティの持続時間です。

## できること

- 自分が Boss に付与した脆弱・与ダメージアップがまだ残っているかを確認し、切れそうなときはハイライトで知らせる
- 味方の Debuff がすべて付与されているかを確認する
- タンクはヘイト順位を、アタッカーは Boss のブレイクまで残りのスタン値を確認する
- Boss の詠唱時に DBM 警告バーを表示し、音声で知らせる
- 周囲のいずれかのモンスターが指定スキルを使うと、スキル名をすぐに表示する
- 召喚物や設置物（鎌車など）の残り時間を表示する

## 現在のターゲットに追従

オーバーレイの内容はキャラクターの**攻撃ターゲット**に合わせて自動で切り替わるため、事前にモンスターを指定する必要はありません：

- 別のモンスターを攻撃または選択すると、オーバーレイもそのモンスターに切り替わります
- ターゲットが死亡または見失われると、関連する内容はクリアされ、新しいターゲットができるまで待機します
- 木人や雑魚も、現在の攻撃ターゲットであれば同様に表示されます

## 上部のスイッチとサブプロファイル

| スイッチ | 役割 |
| --- | --- |
| **{{ui:hudDomain.toggle.show}}** / **{{ui:hudDomain.toggle.hide}}**（ページ見出し） | マスタースイッチ。見出しの下に現在の状態が表示されます |
| **{{ui:monsterMonitor.autoHideInDailyScenes.label}}** | 日常シーンでオーバーレイを自動的に非表示にする |
| **{{ui:hudEdit.open}}** | 各エリアをドラッグ・リサイズ。リアルタイムデータがない場合はプレースホルダーでプレビュー |
| **{{ui:hudTextStyle.base.title}}** | **{{ui:overlay.style.followBase}}** がオンのパネルは、ここの文字の影と背景に従います |

モンスターモニターには独自の**設定サブプロファイル**があり（ページ見出し右側のドロップダウンで切り替え・新規作成・名前変更・削除）、ロードアウトがそのうち 1 つを参照します。[ロードアウト](../app/loadouts.md) を参照してください。

## ページ構成

タブは **{{ui:monsterMonitor.tabGroups.target}}**・**{{ui:monsterMonitor.tabGroups.team}}**・**{{ui:monsterMonitor.tabGroups.alert}}** にグループ分けされ、ウィンドウが狭いときはグループ単位で折り返します。各タブ上部の **{{ui:hudPanel.showOnOverlay}}** で、そのエリアをモンスターオーバーレイに表示するかを決めます。タブの緑の点は表示中であることを示します。

| タブ | ドキュメント | 例 |
| --- | --- | --- |
| **{{ui:monsterMonitor.tabs.buff}}** | [ターゲット Buff](./buff.md) | [自分が付与した脆弱を監視する](./examples/vulnerability.md) · [ロリーラ幻想 Buff とスタックを監視する](./examples/lorola.md) |
| **{{ui:monsterMonitor.tabs.teammate}}** | [味方 Buff](./teammate.md) | [パーティ全員にバフが付いているか確認する](./examples/team-buffs.md) |
| **{{ui:monsterMonitor.tabs.teammateCd}}** | [味方 CD](./teammate-cd.md) | [パーティ表示の横に味方の軽減スキルを出す](./examples/teammate-cd-slots.md) |
| **{{ui:monsterMonitor.tabs.hate}}** | [ヘイトリスト](./hate.md) | [アタッカーとしてタゲを取らない](./examples/avoid-ot.md) |
| **{{ui:monsterMonitor.tabs.stun}}** / **{{ui:monsterMonitor.tabs.hp}}** / **{{ui:monsterMonitor.tabs.fantasy}}** | [スタン値・HP・味方幻想](./status.md) | [ブレイクと HP の節目に合わせてバーストする](./examples/break-burst.md) |
| **{{ui:monsterMonitor.tabs.roster}}** | [戦闘リスト](./roster.md) | [まとめて釣ったときに全体の HP を把握する](./examples/roster-pull.md) |
| **{{ui:monsterMonitor.tabs.bossDbm}}** | [Boss DBM](./boss-dbm.md) | [Boss スキルに別名を付けて音声で予告する](./examples/boss-alias.md) |
| **{{ui:monsterMonitor.tabs.monsterSkill}}** | [モンスタースキル](./monster-skill.md) | [エリートの危険な詠唱を知らせる](./examples/elite-cast-warning.md) |
| **{{ui:monsterMonitor.tabs.entityDuration}}** | [エンティティ持続](./entity-duration.md) | [鎌車の残り時間を表示する](./examples/scythe-cart.md) |
| 各タブ上部の **{{ui:hudPanel.showOnOverlay}}** | [オーバーレイの表示とレイアウト](./overlay.md) | [ロールに合わせてモンスターオーバーレイを配置する](./examples/tank-overlay.md) |

## ライブモニターとの違い

| | ライブモニター | モンスターモニター |
| --- | --- | --- |
| 対象 | 自分 | 現在のターゲット |
| 主な内容 | スキル CD、自身の Buff、因子、属性 | ターゲットの Debuff、ヘイト、スタン値、Boss スキル |
| オーバーレイ | ライブモニターオーバーレイ | モンスターオーバーレイ |

両者の設定は互いに影響せず、同時にオンにできます。
