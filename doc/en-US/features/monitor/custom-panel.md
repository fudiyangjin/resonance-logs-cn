# Custom Monitor

In **{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.customPanel}}**, you can list Buffs and counters together or track counters as rings. You can drag and resize each monitor area independently in the overlay.

![Custom monitor areas](../../../shared/img/monitor/buff_3.png)

## Monitor area types

| Type | How to create | Content | Needs setup? |
| --- | --- | --- | --- |
| **{{ui:skillMonitor.customPanel.kind.factor}}** | **{{ui:skillMonitor.customPanel.newFactor}}** (S3 and earlier seasons) | Energy and Buff effects of your currently equipped factors | No, generated automatically |
| **{{ui:skillMonitor.customPanel.kind.seasonNode}}** | **{{ui:skillMonitor.customPanel.newFactor}}** (from S4) | Buff effects of activated season nodes | No, generated automatically |
| **{{ui:skillMonitor.customPanel.kind.manual}}** | **{{ui:skillMonitor.customPanel.new}}** | Buffs and counters you pick by hand | Yes |
| **{{ui:skillMonitor.customPanel.kind.ring}}** | **{{ui:skillMonitor.customPanel.new}} → {{ui:skillMonitor.customPanel.appearance}} → {{ui:skillMonitor.customPanel.appearance.ring}}** | Counters only | Yes |

When you click **{{ui:skillMonitor.customPanel.newFactor}}**, the app decides which kind to create based on the current season: from S4 it creates a season node zone; in earlier seasons it creates a factor zone.

> [!IMPORTANT]
> To see when factors or nodes trigger, **just create a factor zone**. You do not need to set up any counter yourself.

## Factor zone

Once created, the app generates entries automatically from the factors you currently have equipped. Common ones are:

- **True Factor A / B energy**: count progress;
- **True Factor A / B Buff effect**: the Buff duration after the factor triggers.

Entries are maintained entirely by the system:

- They are synced as a whole once when you change maps; after that, when you switch factor paths or change the loaded factors in game, the entries update automatically;
- You **cannot** manually add Buffs or counters to a factor zone.

**Changing display names:**

| Entry | Where to change it |
| --- | --- |
| Count-type entries such as energy | With the factor zone selected, search for the slot (name / description) in **{{ui:skillMonitor.customPanel.kind.factor}}** and enter a custom display name. It is saved per slot template and still applies after switching profiles |
| Buff effect entries | [Buff Monitor · Buff Alias Settings](./buff.md#names-and-icons) (global) |

## Season node zone

From S4, **{{ui:skillMonitor.customPanel.newFactor}}** creates a season node zone: it shows the Buff effects of activated nodes, which appear automatically once a node is activated, **with no display names to set up**.

![S4 season node zone](../../../shared/img/changelog/v0.2.1_1.png)

## Manual zone

Click **{{ui:skillMonitor.customPanel.new}}** to create one, then put things in it:

- **{{ui:skillMonitor.customPanel.addBuff}}**: pick from the Buff search; added only to the current monitor area. [Composite buffs](./buff.md#composite-buffs) can be picked too;
- **{{ui:skillMonitor.customPanel.entries.stateOnly}}**: the Buff entry stays on screen and only shows whether it is active, without a timer;
- **{{ui:skillMonitor.customPanel.counter.title}}**: choose a slot from the preset counters or [your own counters](#custom-counters);
- Enable **{{ui:skillMonitor.customPanel.hideWhenZero}}** to hide a counter while its accumulated count is 0. Cooldown timers stay visible.
- **{{ui:skillMonitor.customPanel.counter.voiceConfigure}}**: announce when the count reaches its target.

In the panel's entry list you can rename counters, reorder entries or remove them; a Buff entry's ⚙ sets its name, icon, alert and voice.

> [!NOTE]
> The same Buff or counter slot can appear only once across **all** custom monitor areas; items already used by another area are shown as "Already in xxx". Buff Monitor and Buff Coverage are not affected: a Buff placed here still shows there as usual.

### Track counters as rings

In a manual area, **{{ui:skillMonitor.customPanel.appearance}}** defaults to **{{ui:skillMonitor.customPanel.appearance.text}}**. If the area contains no Buffs, choose **{{ui:skillMonitor.customPanel.appearance.ring}}** to show all counters side by side, one ring per slot.

To keep your Buffs in place and show just one counter as a ring, click **{{ui:skillMonitor.customPanel.counter.splitToRing}}** next to that counter. To move it back or into another existing area, click **{{ui:skillMonitor.customPanel.counter.moveTo}}** and choose the destination. The counter keeps its display name and visibility setting.

The center uses the slot’s **{{ui:skillMonitor.customPanel.counterEditor.slot.displayMode}}**. The arc shows that value as a fraction of the target. With no target, the ring stays empty and the count is still visible. During a cooldown, the center shows the time left.

> [!TIP]
> With a target of 3 and **{{ui:skillMonitor.customPanel.counterEditor.display.remainingToThreshold}}** selected, the number drops from 3 to 0 as the ring empties. **{{ui:skillMonitor.customPanel.hideWhenZero}}** hides the counter at the start, when the count is 0 and 3 remain. At 3 counts and 0 remaining, the counter stays visible.

### Built-in preset counters

Some triggers do not show up as Buffs and need counting instead (for example "triggers once every few hits" or "internal cooldown"). The app includes the following presets, which you can pick directly when adding a counter:

| Category | Presets |
| --- | --- |
| General / class | Transcendence Trigger Count, Heart of Stone Trigger Count, Frenzied Cleave Combo Count, Bash Pursuit Count, Granite Fury Pursuit Count, Judgment Pursuit Count - Light Shield, Judgment Pursuit Count - Defense Shield |
| Fantasia Impact | Fantasia Impact Stacks - 30 - Frost Mage, Fantasia Impact Stacks - 30 - Beat Performer |
| Specialization passive | Flamehorn - Passive |
| Module / set | N20-Healing Bot Cooldown, N20-Tina ATK Down Cooldown |
| S4 | Vanguard S4 - Auto Dragon Cannon, Vanguard S4 - Extra Phantom Spiral, Ray S4 - Frost Infusion 4-Piece, Verdant S4 - Inspiration X6 Moonlight Solace |

### Custom counters

When the presets are not enough, click **{{ui:skillMonitor.customPanel.counterEditor.new}}** in **{{ui:skillMonitor.customPanel.counter.title}}** to define your own counter with a form. It takes exactly the same settings as the built-in presets; the quickest start is **{{ui:skillMonitor.customPanel.counterEditor.copyFromPreset}}**, then adjust.

A counter has two parts:

- **{{ui:skillMonitor.customPanel.counterEditor.sources}}**: which events increase the count. When any source fires, its increment is added to every slot. A counter can also have no source (for example a cooldown driven only by a buff).
- Each slot under **{{ui:skillMonitor.customPanel.counterEditor.slots}}** appears as a text row or a ring and has its own target, reset rules and cooldown.

Once saved, the counter is listed together with the presets and can be added to monitor areas and given voice broadcasts the same way; use ✎ to edit and 🗑 to delete. If something is missing, saving jumps to the field that needs attention.

Skills, damages and Buffs can be searched by name; for anything the name tables do not list, type its ID and press Enter. Rarely needed settings sit under **{{ui:skillMonitor.customPanel.counterEditor.advanced}}** in each source and slot.

> [!NOTE]
> The old "Custom counter rules" (assembled by ticking factor templates) are replaced by the factor zone. After updating, those rules are deleted automatically, together with their monitor area entries and voice broadcasts.

#### Counting sources

| Type | Adds when |
| --- | --- |
| Skill cast / Skill cast completed | One of the chosen skills is cast (or finishes casting) |
| Timer while skill lasts | At each interval while the chosen skill lasts |
| {{ui:skillMonitor.customPanel.counterEditor.kind.damageBySkillKey}} | Each hit from a selected damage source counts. Under **{{ui:skillMonitor.customPanel.counterEditor.advanced}}**, set “{{ui:skillMonitor.customPanel.counterEditor.field.hitsRequired}}” or filter by {{ui:skillMonitor.customPanel.counterEditor.field.requiredTypeFlags}} ({{ui:skillMonitor.customPanel.counterEditor.flag.crit}}, {{ui:skillMonitor.customPanel.counterEditor.flag.block}}, {{ui:skillMonitor.customPanel.counterEditor.flag.lucky}}, etc.). |
| Skill hit (multi-target counts once) | Hits on several targets at once count only for the most-hit target |
| Hit on self | The chosen damages hit yourself (e.g. self-heals) |
| Any hit / Damage taken | You land any hit / you take damage (damage taken can be limited to chosen damages) |
| Buff gained | You gain the chosen Buff |
| Buff stacks spent | The chosen Buff loses the given number of stacks |
| Timer while buff lasts | At each interval while the chosen Buff is present |
| Distance moved during buff | Each given distance moved while the chosen Buff is present |
| Combat resource spent | Each given amount of the combat resource spent |

#### Slots

| Setting | Meaning |
| --- | --- |
| Target | Leave empty for no target. With a target you can choose the **{{ui:skillMonitor.customPanel.counterEditor.slot.displayMode}}** (count, count/target, remaining, percent) and "Restart from 0 after reaching the target" |
| Linked buff | Pick a Buff and choose what happens to the count when it is gained / changes / is removed; it can be on yourself or on any teammate |
| Cooldown | Started by "Pause counting", "Reset and pause" or "Reset and start cooldown"; the panel shows its progress, and "When cooldown ends" decides what happens next |
| Advanced | Linked buff source config ID, another cooldown while a condition buff is present, cooldown on dungeon start, actions when chosen damages hit or passive skills trigger, target or cooldown scaled down by an attribute |

Available actions:

| Action | Effect |
| --- | --- |
| Nothing | The count is unchanged |
| Reset | The count goes back to 0 |
| Pause counting | Stops adding; with a cooldown set, also starts it |
| Resume counting | Adds again |
| Reset and count | Back to 0 and keeps adding |
| Reset and pause | Back to 0 and stops adding; with a cooldown set, also starts it |
| Reset and start cooldown (keep counting) | Back to 0 and starts the cooldown, still adding during it |

This is a feature for advanced users; most users can simply use the presets or a factor zone.

## Monitor area style

You can adjust **{{ui:panelStyle.title}}** for each area and preview changes without launching the game. For rings, you can adjust **{{ui:skillMonitor.customPanel.ringLabelSize}}**, **{{ui:skillMonitor.customPanel.ringGap}}** and colors. Text areas show sample rows at 100% size above the following settings.

- Font size and row spacing. The name sits left and the values right, with a gap kept between them automatically.
- **{{ui:panelStyle.rowHeight}}**: the left end of the slider is **{{ui:panelStyle.auto}}** (just tall enough for the text, following the font size); drag right for a thicker bar. A bar is never lower than its text.
- **{{ui:panelStyle.rowWidth}}**: **{{ui:panelStyle.auto}}** by default, following the content (260–360px); dragging the slider fixes the width, and **{{ui:panelStyle.auto}}** goes back. Even the narrowest width keeps room for the icon, the value and a few characters of the name.
- To scale the whole panel, still drag its bottom-right corner while editing the layout.
- Every row has a bar background, including rows without progress (counters, Buffs shown only as active or not), so width, bar height and the bar background show on every row.
- **{{ui:panelStyle.showIcon}}**: shows the Buff's icon in front of each bar (your custom icon if you set one). A composite Buff uses its representative member; a "{{ui:skillMonitor.buff.composite.modeSequence}}" composite uses the member currently in effect, and its first member while ready. Counters have no icon and keep an empty slot so the bars line up.
- Name / value / progress bar colors and opacity, plus **{{ui:panelStyle.trackColor}}** (the color behind the progress bar). For bars that stay readable over bright scenes, pick "{{ui:hudScheme.scheme.contrast.name}}" in **{{ui:hudScheme.open}}** at the top of the page.

### Shared styles

To make several panels look the same without tuning each one, click **{{ui:panelStyle.rowStyle.new}}** in **{{ui:panelStyle.rowStyle.label}}** at the top of the style section: it creates a style from this panel's current look. Then pick it in the other panels.

- A shared style covers font size, row spacing, width, bar height and the icon before the bar. Colors, the bar background, shadow and background stay each panel's own; unify those with color schemes and "{{ui:overlay.style.followBase}}".
- In a panel following a style, dragging these sliders changes the shared style itself, and every panel following it changes too; a note above tells how many panels use it.
- Every loadout and both monitor pages share one set of styles for their text panels (text Buffs, monster Buffs, Boss warnings, entity duration, hate, HP, monster skills, stun), so you can unify them all, or put some on style A and others on style B.
- Switching back to **{{ui:panelStyle.rowStyle.own}}**, or deleting the style, keeps the panel's current look for you to adjust on its own.
- Sharing, exporting or publishing a loadout writes the style's values into each panel: the receiver sees the same look but does not get the style.

## Examples

- [Automatically show factor energy and season nodes](./examples/factor-energy.md)
- [Track Flamehorn's Absolute Luck with a preset counter](./examples/preset-counter.md)