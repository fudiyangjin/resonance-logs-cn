# 角色面板

**{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.panelAttr}}** 在浮窗中显示你的实时属性，例如攻速、暴击率、智力、急速、幸运，方便在战斗中确认 Buff 带来的属性变化。

## 设置

- **启用属性**：勾选要显示的属性，顶部显示「已启用 x / 总数」。
- **{{ui:skillMonitor.panelAttr.displayColor}}**：每个属性可以单独设置颜色。
- 列表顺序就是浮窗中的排列顺序，拖动行左侧的抓手或用上移 / 下移调整，点 × 隐藏；隐藏的属性列在 **{{ui:panelAttr.addTitle}}** 中，点一下即可加回。
- **{{ui:panelStyle.title}}**：行间距、字体大小、名称与数值的间距。

属性显示不全或数值明显滞后时，切换一次场景即可恢复完整同步。

浮窗中是否显示这一区域，由本标签顶部的 **{{ui:hudPanel.showOnOverlay}}** 控制，见 [浮窗显示与布局](./overlay.md)。

## 例

- [爆发期确认属性是否吃满](./examples/burst-attributes.md)
