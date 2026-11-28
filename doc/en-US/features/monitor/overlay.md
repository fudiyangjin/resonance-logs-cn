# Enable Window & Layout

**{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.overlay}}** decides which areas are shown in the live monitor overlay. Every switch is **saved per profile**, so different class profiles can show different areas.

## Overlay areas

Class resources use **{{ui:skillMonitor.profile.classLabel}}** at the top of the page. The class label and **{{ui:skillMonitor.profile.changeClass}}** link remain visible when resources are disabled; the link moves keyboard focus to the class selector.

| Area                         | Content source                                                            |
| ---------------------------- | ------------------------------------------------------------------------- |
| **Skill CD Area**            | [Skill CD](./skill-cd.md); each skill area is a separate area             |
| **Resource Monitor Area**    | Energy, stacks and other resources of the current class                   |
| **Character Attribute Area** | [Character Panel](./panel-attr.md)                                        |
| **Custom Monitor Area**      | [Custom Monitor](./custom-panel.md); each monitor area is a separate area |
| **HP/Shield Area**           | [HP/Shield Area](./shield.md)                                             |
| **Buff Coverage Area**       | [Buff Coverage](./buff-coverage.md)                                       |

Buff icons (each Buff in individual mode, each group in grouped mode) appear in the overlay as separate areas; whether they are shown depends on what you select in [Buff Monitor](./buff.md).

### Resource sections

**{{ui:skillMonitor.overlay.resourceSections}}** splits the current class's resources into several small blocks, each of which can be **shown / hidden and dragged separately**. They follow the game's own resource HUD; below is an example for each class (the values are only for illustration):

![Resource bar and resource points of each class](../../../shared/img/monitor/resource_1.en-US.png)

- **Resource bar**: the game's weapon resource bar. The coloured bar on the frame is the remaining time of the class buff; the thin white bar and the numbers are the current energy. Marksman's wolf / hawk frames and Beat Performer's performance bar are shown here too.
- **Crimson Mark orb**: Twin Striker's Crimson Mark orb, shown when its class conditions are met. It starts below the resource bar and can be dragged and scaled on its own; to show only the orb, hide the resource bar, resource points and class counter.
- **Resource points**: the row of points under the bar (for example Wind Knight's battle spirit or Frost Mage's frost ice). Points that need a buff stay hidden without it; above six points only one is shown, with the count next to it.
- **Shield bar**: Shield Knight's vertical shield bar during "Radiant Shield" (right of the Shield Knight bar above).
- **Class counter**: the game HUD's class counter, such as stack numbers, Wind Knight's wind mark, Stormblade's special thunder sigil, Twin Striker's rank letter and Verdant Oracle's flowers.

![Class counter examples](../../../shared/img/monitor/resource_2.en-US.png)

- The "three healing flowers" countdown of the Verdant Oracle's Lifebind specialization is also a separate section.

![Healing flowers countdown in the resource area](../../../shared/img/changelog/v0.2.4_1.gif)

**{{ui:skillMonitor.overlay.resourceTextStyle}}** (below the section toggles) sets the size and colour of the numbers on the resource bar, resource points and shield bar (for example `100/400`); the size is saved when you release the slider. The class counter uses the game's digit images and is not affected.

### Text style

**{{ui:skillMonitor.overlay.sharedTextStyle}}** adjusts the text size and color on skill, resource and Buff icons all at once.

## Editing the layout

1. Click **{{ui:skillMonitor.layout.editOverlayLayout}}** at the top of the page. The overlay temporarily covers its monitor, every panel gets a border and its name, and the button turns into **{{ui:hudEdit.done}}**.
2. Drag a panel to move it, and drag the dot on its corner to resize it. Panels can go anywhere on the screen, including outside the game window.
3. Click **{{ui:hudEdit.done}}** or press `Esc` to stop editing. The overlay goes back to click-through and only covers the area its panels use, so it never sits over other programs.

### Aligning and nudging

- While dragging, a panel snaps to the edges and centre lines of other panels, the centre lines of the screen and the edges of the game window (outlined with a dashed frame while editing), and guide lines show what it lines up with. Hold `Alt` to drag freely and `Shift` to move along one axis only; **{{ui:hudEdit.snap}}** in the toolbar turns snapping off.
- Snapping and guide lines line up what a panel actually shows (icons, text, backgrounds), not its edit frame. Edit frames are often larger than the content (the empty cells of a Buff group, the minimum width of a text panel), so frames overlapping when panels are packed tightly is normal, and another panel's frame does not pull yours away.
- Where edit frames overlap, clicking what a panel shows selects that panel; `Tab` and the panel list in the toolbar work too.
- After selecting a panel, the arrow keys move it by 1 pixel and `Shift` + arrow keys by 10 pixels; `Tab` moves to the next panel.
- `Esc` first clears the selection; press it again with nothing selected to stop editing.

### Moving everything and following the game window

- Drag empty space to move all panels together. This applies to every profile and every layer, including panels that are not shown right now, just like moving the overlay window used to; the layout snaps to the centre lines of the screen and the edges of the game window.
- If the game window moved or changed size since you last edited (a new resolution or Windows display scaling counts too), the toolbar says so when you start editing. Click **{{ui:hudEdit.followGame}}** to move all panels after it: panels against an edge or the middle of the window stay there, and when the size changed they also scale with the window's height, the way the game's own interface does. Panels whose edit frames touch or overlap count as one group: the group moves as a whole and keeps its arrangement, and a group that would leave the screen is moved back onto it whole. Click **{{ui:hudEdit.ignore}}** to keep them where they are. Either button, or finishing editing when there is no prompt, remembers the game window for next time; if you finish editing without answering the prompt, it shows again next time. Importing someone else's loadout adapts its positions to the remembered window too, see [Import and export](../app/loadouts.md#import-and-export).
- Individual Buff icons you never dragged line up automatically by which Buffs are active. Moving everything first pins those of the current profile where they are shown in the editor, then moves them along.
- Both can be undone with **{{ui:hudEdit.revert}}**; undoing a follow also restores the remembered game window, so the prompt shows again.

### Edit toolbar

| Button | What it does |
| --- | --- |
| Layer switches | Only enabled features are shown at first. Features that are off can be shown here too so you can place them in advance; this does not turn them on |
| Panel list | Lists every shown panel; clicking one selects it and brings it to the front. Panels hidden behind others or off screen can be found here |
| **{{ui:hudEdit.revert}}** | Goes back to the layout you had when you started editing |
| **{{ui:hudEdit.resetPositions}}** / **{{ui:hudEdit.resetSizes}}** | Apply to the shown layers only and need a second click to confirm. Resetting positions lays the panels out side by side without overlap |
| **{{ui:hudEdit.resetPanel}}** | Appears once a panel is selected and resets just that panel |
| **{{ui:hudEdit.monitor}}** | Appears with more than one monitor and moves the overlay to another one, keeping the panels' places relative to the screen |

The toolbar shows which profiles you are editing: the skill monitor, monster monitor and damage number layouts are saved in their own profiles and switch with them; the minimap layout is shared by all profiles.

Press `Alt` + `Tab` while editing to switch to another window; the overlay steps back so you can change settings at the same time. Click the overlay to carry on editing.

> [!TIP]
> Once you are happy with the layout, you can use the game's own hide-UI feature to put away the game UI and keep only the overlay, placing skill CDs and resources near your character in your peripheral vision. You can bind the hotkey **Minimize/Restore DPS & Overlay Windows** to put away all overlays at once when you need a screenshot or during cutscenes. See [Example: Hide all overlays with one key](../app/examples/combat-shortcuts.md).

![Best practice](../../../shared/img/monitor/buff_4.png)

## Examples

- [Keep an eye on class resources with resource sections](./examples/resource-bar.md)
