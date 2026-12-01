# スタン値・HP・味方幻想

この 3 つのタブはモンスターオーバーレイの 3 つのエリアに対応しており、いずれも現在のターゲットに追従します。

## スタンバー

**{{ui:monsterMonitor.tabs.stun}}** はターゲットの現在のスタン値 / 最大スタン値を表示し、0 になるとブレイクします。パーティでブレイク中に火力を集中させるのに役立ちます。

**{{ui:monsterMonitor.stun.styleTitle}}** で色とサイズを調整できます。

## HP バー

**{{ui:monsterMonitor.tabs.hp}}** はターゲットの HP と割合を表示します。フェーズ移行や削りラインの調整に役立ちます。

**{{ui:monsterMonitor.hp.styleTitle}}** で色とサイズを調整できます。

## 味方幻想

**{{ui:monsterMonitor.tabs.fantasy}}** は味方が発動したばかりの共鳴幻想を表示します。

- **{{ui:monsterMonitor.fantasy.showAll}}** をオンにすると、味方の幻想をすべて一覧表示します
- または名前 / スキル ID で検索し、気になるものだけを表示します

**{{ui:monsterMonitor.fantasy.styleTitle}}** で行間、フォントサイズ、色を調整できます。

### 味方の発動を読み上げ

**{{ui:monsterMonitor.fantasy.voice.title}}** は、味方が選んだファンタジーを発動したときに読み上げます。自動の文言は「队友蒂娜已释放」（味方のティナが発動）のようになります。

- ファンタジー名またはスキル ID で検索して追加します。**{{ui:voice.binding.event.cast}}** をオンにすると保存されます
- 対象はチームの他のメンバーだけです。自分の発動は読み上げません（自分のファンタジーは [スキル CD](../monitor/skill-cd.md) で設定）。近くにいるチーム外のプレイヤーも対象外です。20 人レイドではレイド全員が対象です
- この一覧は、上のパネル一覧、**{{ui:monsterMonitor.fantasy.showAll}}**、オーバーレイの表示とは関係ありません
- [発動者のファンタジー階級ごとに別の音声](../voice/playback.md#階級ごとに別の音声)にできます。例：最大階級の時間法令だけ別に知らせる
- 音声は事前にテキストから生成するため、文言に味方の名前は入れられません。複数の味方が同じファンタジーを同時に発動しても 1 回だけ読み上げます

> [!NOTE]
> **スタンバーゲージエリア**、**HP バーエリア** は既定でオフです。**{{ui:monsterMonitor.tabs.stun}}**・**{{ui:monsterMonitor.tabs.hp}}** タブ上部の **{{ui:hudPanel.showOnOverlay}}** をそれぞれオンにしてください。

## 例

- [ブレイクと HP の節目に合わせてバーストする](./examples/break-burst.md)
