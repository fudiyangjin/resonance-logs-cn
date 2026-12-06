# 实体持续

**{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.entityDuration}}** 为召唤物、地面装置等**场上实体**计时：实体出现时开始倒计时，消失时移除，显示在怪物遮罩的 **实体监控区**。

典型用途：镰车等持续型召唤、需要续放的地面区域。

> [!NOTE]
> 本功能取代了实时监控中原来的「持续时间技能」，旧方案里勾选的镰车会自动迁移为一条「仅自己」的条目。

## 工作原理

这类技能会在场上生成一个独立实体，带有**实体 ID**（怪物模板 ID）和**释放者**。应用监测实体的出现与消失：

- 重放技能导致旧实体消失、新实体生成时，旧行移除、新行重新计时；
- 切图时实体消失，条目一并移除；
- 勾选 **{{ui:monsterMonitor.entityDuration.merge}}** 后，同一释放者的多个同 ID 实体合并为一行：倒计时显示剩余最短的一个，它结束后接着显示下一个，全部结束或消失后这一行才移除。

## 预设

**{{ui:monsterMonitor.entityDuration.presetsTitle}}** 中目前内置以下条目，点击即可添加：

| 预设 | ID | 持续时间 | {{ui:monsterMonitor.entityDuration.scope}} | {{ui:monsterMonitor.entityDuration.merge}} |
| --- | --- | --- | --- | --- |
| **镰车** | 179903 | 35 秒 | {{ui:monsterMonitor.entityDuration.scope.self}} | 是 |
| **法法菈职责**（领域） | 55 | 10 秒 | {{ui:monsterMonitor.entityDuration.scope.any}} | 否 |
| **法法菈幻想**（领域） | 53 | 15 秒 | {{ui:monsterMonitor.entityDuration.scope.any}} | 否 |

在样式里打开 **{{ui:panelStyle.showIcon}}** 后，由预设添加的条目会在条前显示预设的图标；手动添加和调试中发现的实体没有图标，留出空位。

## 手动添加

| 字段 | 说明 |
| --- | --- |
| **{{ui:monsterMonitor.entityDuration.monsterId}}** | 正整数的实体 ID |
| **{{ui:monsterMonitor.entityDuration.label}}** | 面板上显示的名字，留空则用游戏内名称 |
| **{{ui:monsterMonitor.entityDuration.durationSeconds}}** | 倒计时长度；留空则显示 `∞`，直到实体消失 |
| **{{ui:monsterMonitor.entityDuration.scope}}** | **{{ui:monsterMonitor.entityDuration.scope.self}}**：只显示你放的；**{{ui:monsterMonitor.entityDuration.scope.any}}**：显示所有人的，名称变为「名称-释放者」 |
| **{{ui:monsterMonitor.entityDuration.merge}}** | 一次释放会生成多个同 ID 实体时勾选：同一释放者的实体合并为一行，显示剩余最短的一个。范围为「任何人」时每个释放者各一行 |

每个实体 ID 只保留一条，最多 32 条。在 **{{ui:monsterMonitor.entityDuration.title}}** 中可以修改、排序、删除或切换合并。关闭某一条的 **{{ui:monitorUi.showOnPanel}}** 后，面板不再显示这个实体（调试开关打开时也不显示），语音播报照常。

## 调试：显示自己放出的实体

不知道某个召唤物或领域的 ID 时，在页面顶部打开 **{{ui:monsterMonitor.entityDuration.monitorAll}}**，再放一次技能。实体监控区会在列表条目之后显示你放出的、不在监控列表中的实体：

- 格式为 `名称#ID`，没有名称时只显示 `#ID`；同时存在多个同 ID 实体时末尾显示 `×数量`，这时添加条目建议勾选 **{{ui:monsterMonitor.entityDuration.merge}}**；
- 右侧是实体已出现的秒数（如 `+12s`），一直数到实体消失，可以据此填写持续时间；
- 把这个 ID 添加到列表后，这一行直接转为倒计时，从实体实际出现的时间算起。

注意：

- 只显示你自己放出的实体，游戏没有给出释放者的实体不会出现；
- 打开开关之前就已在场的实体，从打开开关的那一刻开始计秒；
- 需要页头显示 **{{ui:hudDomain.status.on}}**，并在本标签顶部打开 **{{ui:hudPanel.showOnOverlay}}**；
- 这个开关随方案保存，也会随总方案导出，调好设置后记得关掉。

## 语音播报

可以配置 **出现时 / 剩 x 秒 / 消失时** 三种事件：

- 「剩 x 秒」需要该条目设置了持续时间；
- 合并时「剩 x 秒」跟随浮窗上的倒计时：同时出现的实体只播报一次；之后接替显示的实体如果剩余仍多于 x 秒，会再播报一次；
- 实体提前消失时只播报「消失」；
- 修改持续时间后，场上已有的实体按新时长重新计时；
- 语音绑定按实体 ID 记录，改了释放者范围仍然有效；删除条目时语音绑定一起删除；
- 点 **{{ui:hudDomain.toggle.hide}}** 后浮窗不再显示实体，但语音播报照常工作。

## 例

- [显示镰车剩余时间](./examples/scythe-cart.md)