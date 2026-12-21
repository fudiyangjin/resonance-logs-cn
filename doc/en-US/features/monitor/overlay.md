# Overlay Display & Layout

**{{ui:hudDomain.toggle.show}}** / **{{ui:hudDomain.toggle.hide}}** in the page header is the master switch of the live monitor overlay; the state is shown under the title: **{{ui:hudDomain.status.on}}**, **{{ui:hudDomain.status.dailyHidden}}** (daily-scene auto-hide is on) or **{{ui:hudDomain.status.off}}**. The dot next to **{{ui:routes.tools.skillMonitor}}** in the sidebar also shows that the overlay is on.

Whether each area is shown is decided by **{{ui:hudPanel.showOnOverlay}}** at the top of its tab; a green dot on the tab means it is shown. Each switch is saved in the **Live Monitor profile**. Loadouts that share this profile show the same areas. While the overlay itself is off, the tab says so and offers a button to turn it on.

## Overlay areas

Class resources use the class chosen in **{{ui:skillMonitor.profile.classLabel}}** in the **{{ui:skillMonitor.main.general.title}}** card at the top of the page. The **{{ui:skillMonitor.tabs.resource}}** tab shows the current class and a **{{ui:skillMonitor.profile.changeClass}}** link, which moves keyboard focus to the class selector.

| Area                         | Switch on tab                             | Content source                                                                                       |
| ---------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Skill CD Area**            | **{{ui:skillMonitor.tabs.skillCd}}**      | [Skill CD](./skill-cd.md); each skill area is a separate area                                        |
| **Resource Monitor Area**    | **{{ui:skillMonitor.tabs.resource}}**     | Energy, stacks and other resources of the current class, see [Resource sections](#resource-sections) |
| **Character Attribute Area** | **{{ui:skillMonitor.tabs.panelAttr}}**    | [Character Panel](./panel-attr.md)                                                                   |
| **Custom Monitor Area**      | **{{ui:skillMonitor.tabs.customPanel}}**  | [Custom Monitor](./custom-panel.md); each monitor area is a separate area                            |
| **HP/Shield Area**           | **{{ui:skillMonitor.tabs.shieldDetail}}** | [HP/Shield Area](./shield.md)                                                                        |
| **Buff Coverage Area**       | **{{ui:skillMonitor.tabs.buffCoverage}}** | [Buff Coverage](./buff-coverage.md)                                                                  |

Buff icons (each Buff in individual mode, each group in grouped mode) appear in the overlay as separate areas; whether they are shown depends on what you select in [Buff Monitor](./buff.md).

### Resource sections

**{{ui:skillMonitor.overlay.resourceSections}}** on the **{{ui:skillMonitor.tabs.resource}}** tab splits the current class's resources into several small blocks, each of which can be **shown / hidden and dragged separately**. They follow the game's own resource HUD; below is an example for each class (the values are only for illustration):

![Resource bar and resource points of each class](../../../shared/img/monitor/resource_1.en-US.png)

- **Resource bar**: the game's weapon resource bar. The coloured bar on the frame is the remaining time of the class buff; the thin white bar and the numbers are the current energy. Marksman's wolf / hawk frames and Beat Performer's performance bar are shown here too.
- **Crimson Mark orb**: Twin Striker's Crimson Mark orb, shown when its class conditions are met. It starts below the resource bar and can be dragged and scaled on its own; to show only the orb, hide the resource bar, resource points and class counter.
- **Resource points**: the row of points under the bar (for example Wind Knight's battle spirit or Frost Mage's frost ice). Points that need a buff stay hidden without it; above six points only one is shown, with the count next to it.
- **Shield bar**: Shield Knight's vertical shield bar during "Radiant Shield" (right of the Shield Knight bar above).
- **Class counter**: the game HUD's class counter, such as stack numbers, Wind Knight's wind mark, Stormblade's special thunder sigil, Twin Striker's rank letter and Verdant Oracle's flowers.

![Class counter examples](../../../shared/img/monitor/resource_2.en-US.png)

- The "three healing flowers" countdown of the Verdant Oracle's Lifebind specialization is also a separate section.
- Stormblade Moonstrike's "Divine Sickle" is a separate section shown as one circle: the outer ring and the number in the middle are the stacks, and the ring closes at 21 stacks; while you hold a Divine Sickle the centre turns purple. A purple centre with a closed ring means you can fire two in a row. It is hidden while neither buff is present.

![Healing flowers countdown in the resource area](../../../shared/img/changelog/v0.2.4_1.gif)

**{{ui:skillMonitor.overlay.resourceTextStyle}}** (also on the **{{ui:skillMonitor.tabs.resource}}** tab) sets the size and colour of the numbers on the resource bar, resource points and shield bar (for example `100/400`); the size is saved when you release the slider. The class counter uses the game's digit images and is not affected.

### Text style

**{{ui:hudTextStyle.base.title}}** in the **{{ui:skillMonitor.main.general.title}}** card at the top of the page sets the text shadow and background. Icon panels such as skill cooldowns and Buff icons use it directly; text panels (text Buffs, character attributes, custom monitors, HP/shield, Buff coverage) follow it once **{{ui:overlay.style.followBase}}** is on in their own style, and use their own settings again when it is off.

When you update, text panels that already looked like the default follow it automatically, so nothing changes on screen; the same happens when you import someone else's loadout.

## Editing the layout

Layout edits affect **only the active loadout**. If A and B share a Monster Monitor profile, moving or scaling the monster HP panel or changing its row width in A leaves B untouched. Switch to the [loadout](../app/loadouts.md) you want to adjust before editing.

1. Click **{{ui:hudEdit.open}}** at the top of the page. Each panel shows a border and its name, and the button changes to **{{ui:hudEdit.done}}**.
2. Drag a panel to move it, and drag the dot on its corner to resize it. Panels can go anywhere on the screen, including outside the game window; at the screen's edge they can hang off it, with their top-left corner always kept on screen.
3. Click **{{ui:hudEdit.done}}** or press `Esc` to finish editing. Panels stay where you placed them. Mouse input passes through the whole overlay to the game or app underneath.

### Place panels on multiple displays

The overlay starts on one display by default. It uses the display containing the centre of the game window, or the overlay's previous display if the game cannot be found.

1. Extend the desktop in Windows, then turn on **{{ui:hudEdit.multiScreen}}** in the layout editor.
2. Drag a panel onto another display. Dragging empty space moves the active loadout’s panels on the display where you started, including hidden panels. You can also move the teammate CD grid and use **{{ui:hudEdit.reattach}}** to return it to the team panel.
3. When you first enable this option, the toolbar stays on the game's display or, if the game is unavailable, the current overlay display. Moving the game later leaves the layout in place. Panels keep their pixel size across displays with different scaling.

This device remembers the spanning setting, toolbar display and secondary positions separately for each loadout. Turning off spanning, unplugging a display or sharing a loadout uses the original single-display positions. Reconnecting the display or enabling spanning restores the secondary positions. Moving a panel individually in single-display mode clears its secondary position. **{{ui:hudEdit.resetPositions}}** arranges panels from the layers being edited on the toolbar display.

### Aligning and nudging

- While dragging, a panel snaps to the edges and centre lines of other panels, the centre lines of the screen and the edges of the game window (outlined with a dashed frame while editing), and guide lines show what it lines up with. Hold `Alt` to drag freely and `Shift` to move along one axis only; **{{ui:hudEdit.snap}}** in the toolbar turns snapping off.
- Snapping and guide lines line up what a panel actually shows (icons, text, backgrounds), not its edit frame. Edit frames are often larger than the content (the empty cells of a Buff group, the minimum width of a text panel), so frames overlapping when panels are packed tightly is normal, and another panel's frame does not pull yours away.
- Where edit frames overlap, clicking what a panel shows selects that panel; `Tab` and the panel list in the toolbar work too.
- After selecting a panel, the arrow keys move it by 1 pixel and `Shift` + arrow keys by 10 pixels; `Tab` moves to the next panel.
- `Esc` first clears the selection; press it again with nothing selected to stop editing.

### Moving everything and following the game window

- On a single display, drag empty space to move every layer of the **active loadout**, including panels that are currently hidden. The layout snaps to the centre lines of the screen and the edges of the game window. Visible portions of panels stay on screen. The teammate CD grid stays attached to the game's team panel.
- When you open the editor, the toolbar flags changes in the game window’s position or size since this loadout last recorded it. Changes to resolution or Windows scaling can also trigger this prompt.
  - Choose **{{ui:hudEdit.followGame}}** to move this loadout’s panels with the window. Panels stay aligned to the edges or centre. They scale with the game UI, using the height of windows wider than 16:9 and the width of narrower ones. Panels whose edit frames touch or overlap move as a group, preserving their arrangement and the parts already on screen. The teammate CD grid follows the game’s team panel independently.
  - Choose **{{ui:hudEdit.ignore}}** to keep the layout in place. Choosing either option or finishing an edit without a prompt saves the current window for this loadout. If you leave the prompt unanswered, it appears again next time.
  - Editing with the game closed preserves the saved window. If this loadout has no record yet, the first edit you finish with the game running saves the window and leaves the panels in place. See [Import and export](../app/loadouts.md#import-and-export) for how imported layouts adapt to your window.
- Individual Buff icons you never dragged line up automatically by which Buffs are active. Moving everything first pins those of the active loadout where they are shown in the editor, then moves them along.
- Both can be undone with **{{ui:hudEdit.revert}}**; undoing a follow also restores the remembered game window, so the prompt shows again.

### Edit toolbar

| Button                                                            | What it does                                                                                                                                                                                                                          |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Layer switches                                                    | Only enabled features are shown at first. Features that are off can be shown here too so you can place them in advance; this does not turn them on                                                                                    |
| Panel list                                                        | Lists every shown panel; clicking one selects it and brings it to the front. Panels hidden behind others or off screen can be found here; a teammate CD grid dragged off the game's team panel is tagged "{{ui:hudEdit.detachedTag}}" |
| **{{ui:hudEdit.revert}}**                                         | Goes back to the layout you had when you started editing                                                                                                                                                                              |
| **{{ui:hudEdit.resetPositions}}** / **{{ui:hudEdit.resetSizes}}** | Apply to the shown layers only and need a second click to confirm. Resetting positions lays the panels out side by side without overlap                                                                                               |
| **{{ui:hudEdit.resetPanel}}**                                     | Appears once a panel is selected and resets just that panel                                                                                                                                                                           |
| **{{ui:hudEdit.multiScreen}}**                                    | Edit and show panels across all extended displays. Off by default.                                                                                                                                                                    |

All four layers switch layouts with the loadout, including **{{ui:hudEdit.layer.game}}**, **{{ui:hudEdit.layer.monster}}**, **{{ui:hudEdit.layer.damage}}** and **{{ui:hudEdit.layer.minimap}}**. Reset and revert affect only the active loadout’s layout. They leave monitored content and styles in place.

Press `Alt` + `Tab` while editing to switch to another window; the overlay steps back so you can change settings at the same time. Click the overlay to carry on editing.

> [!TIP]
> Once you are happy with the layout, you can use the game's own hide-UI feature to put away the game UI and keep only the overlay, placing skill CDs and resources near your character in your peripheral vision. You can bind the hotkey **Minimize/Restore DPS & Overlay Windows** to put away all overlays at once when you need a screenshot or during cutscenes. See [Example: Hide all overlays with one key](../app/examples/combat-shortcuts.md).

![Best practice](../../../shared/img/monitor/buff_4.png)

## Examples

- [Keep an eye on class resources with resource sections](./examples/resource-bar.md)
