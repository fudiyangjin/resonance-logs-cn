# Buff Monitor

**{{ui:routes.tools.skillMonitor}} → {{ui:skillMonitor.tabs.buff}}** monitors the Buffs **on yourself**: duration and stacks, alerts when they are about to end, and voice reminders when they are gained or lost.

> [!TIP]
> Want to watch Debuffs on the boss instead (for example, a vulnerability you applied)? That belongs to [Monster Monitor · Buff Monitor](../monster/buff.md).

## Adding Buffs

First choose how Buffs are shown in **{{ui:skillBuff.mode.label}}**, see [Display modes](#display-modes). In individual mode, type a **name or ID** in the search box and click a result to add it to **{{ui:skillBuff.icons.title}}**; in grouped mode, search and add inside each group. Results are paginated when there are many; even if an ID is not in the built-in table, you can still add it directly by ID.

Each added Buff shows as a tag with three buttons:

- **★**: show it first, see [Shown first](#shown-first);
- **⚙**: change its name, icon, alert and voice, see [Buff settings](#buff-settings);
- **×**: remove it.

Not sure what a Buff is called? Turn on **{{ui:skillBuff.catchAll.label}}** first (in grouped mode, set a group to **{{ui:skillBuff.groups.monitorAll}}**), and the overlay will show the Buffs you currently have. Once you find the one you want, add it precisely, then turn the switch off. Turning **{{ui:skillBuff.catchAll.label}}** off clears that grid's position in the layout editor.

> [!NOTE]
> A Buff shows wherever you set it up: the same Buff can sit here, in [Custom Monitor](./custom-panel.md) and in [Buff Coverage](./buff-coverage.md) at the same time, and each area shows it on its own. **{{ui:skillBuff.catchAll.label}}** only shows Buffs that no other enabled area already shows, so Buffs the season factor / node zone may use never leak into it.

### Category quick watch

**{{ui:skillBuff.categories.title}}** lets you watch all **Food** or **Alchemy** Buffs at once, which is handy for checking whether you have eaten and taken potions before entering a dungeon. A whole category takes a single icon, showing whichever of its Buffs is active.

## Display modes

Choose one of the two in **{{ui:skillBuff.mode.label}}**:

| Mode | Characteristics |
| --- | --- |
| **{{ui:skillBuff.mode.individual}}** | Each Buff gets its own icon that can be moved and resized separately |
| **{{ui:skillBuff.mode.grouped}}** | Several Buffs go into one group and are laid out together in rows and columns |

![Individual mode](../../../shared/img/monitor/buff_2.png)

![Grouped mode](../../../shared/img/monitor/buff_1.png)

### Grouped mode

In **{{ui:skillBuff.groups.title}}**, each group is a card:

- **{{ui:skillMonitor.buff.group.new}}** adds one; deleting a group asks first and removes its Buffs with it;
- Search and add Buffs for each group, or turn on **{{ui:skillBuff.groups.monitorAll}}**: Buffs not in another group or display area all go to this group. While it is on, the group's own picks are greyed out and paused; they come back when you turn it off;
- Add or remove the Food and Alchemy categories for a group in one click;
- Each group sets **{{ui:skillBuff.layout.iconSize}}**, **{{ui:skillBuff.layout.columns}}**, **{{ui:skillBuff.layout.rows}}**, **{{ui:skillBuff.layout.gap}}**, and whether to show the name, remaining time and stacks. Icon size can also be dragged in the [layout editor](./overlay.md); what you see while dragging is the result (name and time text keep their size).
- A group always takes up its full per-row × max-rows area on the overlay: in the layout editor, empty cells show as dashed outlines, so the room the group needs when it fills up is reserved.

### Buffs without icons

Buffs without a game icon show in the **{{ui:skillBuff.text.title}}** as a line of text plus a progress bar. You can choose **{{ui:skillBuff.text.modern}}** or **{{ui:skillBuff.text.classic}}**, and cap the count with **{{ui:skillBuff.text.max}}**. Give such a Buff an icon in [Buff settings](#buff-settings) and it shows as an icon instead. Like a custom monitor area, its style has **{{ui:panelStyle.rowWidth}}**; in the modern style also **{{ui:panelStyle.rowHeight}}**, **{{ui:panelStyle.trackColor}}** and **{{ui:panelStyle.showIcon}}**. The Buffs here have no icon of their own, so only "{{ui:skillMonitor.buff.composite.modeSequence}}" composites show one (the member in effect); the other rows keep an empty slot.

### Class counter

The game HUD's class counter (for example Wind Knight's "Chasing Step" wind mark, Stormblade's thunder sigil count or Twin Striker's rank letter) is not shown in the Buff area. It is the "Class counter" section of the resource area, see [Resource sections](./overlay.md#resource-sections).

## Composite buffs

Some effects only count when several Buffs are active at once. Create a composite in **{{ui:skillMonitor.buff.composite.title}}** below the selection area on this page (the title shows how many you have): enter a name, search for and add 2–8 member Buffs, set **{{ui:skillMonitor.buff.composite.condition}}**, and optionally pick one member's icon (without one, it shows as text).

- **{{ui:skillMonitor.buff.composite.condition}}** requires every member by default; you can lower it to at least k members at once (k can be 1, meaning any one of them);
- A composite lasts until fewer members than required remain. With every member required, the remaining time is that of the member ending first; for example, with at least 3 of 5 and four members left at 10, 8, 6 and 4 seconds, the composite has 6 seconds left;
- Stacks: with every member required, the lowest member stack count; with at least k, the number of members currently active;
- Once saved, a composite can be searched and added like any Buff on this page, in [Custom Monitor](./custom-panel.md), [Buff Coverage](./buff-coverage.md); search results mark it as "Composite buff", and [Buff settings](#buff-settings) can give it an alert and voice;
- Watching a composite does not change how its member Buffs display;
- Like aliases, composites are a global setting and are not exported with profiles. When an imported profile refers to a composite this install does not have, those references are removed automatically; deleting a composite also removes its references from every profile.

### Display: most urgent member

**{{ui:skillMonitor.buff.composite.mode}}** defaults to **{{ui:skillMonitor.buff.composite.modeJoint}}**, the rules above. If the composite is there to keep an eye on each member (for example several Buffs you keep refreshing in turn), switch it to **{{ui:skillMonitor.buff.composite.modeMostUrgent}}**:

- One slot is shown while any member is active, and none once all are gone; there is no condition or icon to pick in this mode;
- When a member is missing, the slot shows that member dimmed and marked "Missing" (the one listed first if several are);
- Otherwise it shows the member ending soonest, with that member's icon, remaining time and stacks; on a tie, the member listed first;
- In the text area and in Custom Monitor, the name reads "composite · member";
- Buff Coverage counts the time any member is active;
- Voice announcements follow the composite as a whole: start = the first member appears, end = the last member is gone, about to end = before the last member runs out. To be told about one member, expand the composite in [Buff settings](#buff-settings) and give that member its own voice cue;
- The composite takes a single slot but does not hide its members: a member also added on its own to another area still shows its own row there. To see a single slot, remove those members from that area.

![Every member active: the member running out first is shown](../../../shared/img/monitor/composite_4.en-US.png)

![A member missing: the missing member is shown](../../../shared/img/monitor/composite_5.en-US.png)

For the full setup, see [Show only the Attribute Symphony that needs refreshing with "most urgent member"](./examples/symphony-most-urgent.md).

### Display: in sequence

Some effects keep their duration and their cooldown in two Buffs (for example "Tricolor Revelation" and "Tricolor Revelation - Cooldown"). To watch the duration and then, in the same row, the cooldown, set **{{ui:skillMonitor.buff.composite.mode}}** to **{{ui:skillMonitor.buff.composite.modeSequence}}**:

- The first member active in member order is shown: add the effect Buff first and the cooldown Buff second. Members are numbered, and **←** ({{ui:skillMonitor.buff.composite.moveEarlier}}) changes the order;
- Name, remaining time, progress bar and stacks follow the member shown, so the row reads the effect's name while it lasts and the cooldown's name after. To change a name, expand the composite in [Buff settings](#buff-settings) and rename the member under **{{ui:buffSettings.members}}**;
- Whether the cooldown Buff appears together with the effect or only after it ends, the member listed first is the one shown;
- Once every member has ended the row disappears; with **{{ui:skillMonitor.buff.composite.showReady}}** checked it reads "composite name Ready" instead;
- Text only: no icon and no condition to pick. It fits best in [Custom Monitor](./custom-panel.md); with **{{ui:skillMonitor.customPanel.entries.stateOnly}}** checked, the row reads "Active" while a member is active and "Inactive" (or "Ready") once none is;
- The composite's countdown alert applies to every stage;
- Buff Coverage counts the time any member is active;
- Voice announcements follow the composite as a whole: start = the first member appears, end = every member has ended (ready again), about to end = before the member ending last runs out. When the cooldown Buff appears together with the effect, "about to end" means "ready in a few seconds";
- Like other composites, it does not hide its members' own display;
- Older versions that receive such a composite in a share treat it as a plain composite requiring every member.

## Shown first

Each profile has one **{{ui:priorityList.title}}** list, and individual icons, every group and the text buff panel all follow it:

- Pick just the few Buffs that should come first; the rest keep their default order, so there is no need to rank everything;
- Click **★** on a Buff tag to put it first, and again to undo; you can also search the list for any Buff, including ones shown only by a "show all" switch;
- Reorder with ↑ ↓, and × takes a Buff off the list. Removing a Buff from a display area keeps its place on the list.

> [!NOTE]
> The old global priority and per-group priorities are merged into this list when you update: the global list first, then each group's pinned Buffs in group order, so the overlay order stays the same.

## Buff settings

The **{{ui:buffSettings.tab}}** sub-tab gathers each Buff's name, icon, countdown alert and voice in one place:

- It lists every Buff this profile uses (individual icons, groups, [Custom Monitor](./custom-panel.md), [Buff Coverage](./buff-coverage.md), resource bar countdowns and stack rings, the shown-first list), one row each, with where it is used and what is set; expand a row to edit it in place;
- The **⚙** on a Buff in other tabs opens the same editor;
- The search box at the top filters the list by name or ID and also lists matching Buffs that are not on it; click one to open it in place. Buffs watched through a category are not listed one by one; search here to set one up on its own;
- Any Buff can get a name and icon, monitored or not;
- Buffs with a custom name or icon that this profile does not use are listed separately at the end, where you can edit or reset them;
- [Composite buffs](#composite-buffs) in use are listed too, with their members under the name; searching for a member's name finds its composite. Expand one to set the composite's name, alert and voice; under **{{ui:buffSettings.members}}**, expand a member to set its name, icon and voice (its alert is the composite's). A member's voice is removed once the composite is no longer shown or the member leaves it, and a renamed member is not listed with the unused Buffs at the end. Members, their order and the condition are edited on **{{ui:skillMonitor.tabs.buff}}**.

### Names and icons

| Setting | What it does | Scope |
| --- | --- | --- |
| **{{ui:buffSettings.name}}** | Gives an alias to a Buff with an unclear name, for example showing "[热枕]" as "Life Fluctuation" | Shared by all profiles |
| **{{ui:buffSettings.icon}}** | Picks a custom image as the Buff's icon | Shared by all profiles |

Names are also used for Buff effects in the [factor zone](./custom-panel.md#factor-zone), and [Monster Monitor](../monster/buff.md) uses the same names.

Buffs that come from a Fantasy are shown as "Name | Tier n" when the Fantasy's tier can be detected.

### Countdown alerts

Under **{{ui:buffSettings.alert}}**, click **{{ui:buffSettings.alertAdd}}** to set a threshold: when the remaining time is ≤ the set number of seconds, it is highlighted in the chosen color, optionally **flashing**. Type the seconds directly (0.1–3600, in 0.1 s steps); the value applies when you press Enter or click elsewhere. Good for watching boosts that are about to drop.

To keep a timed Buff highlighted for its entire duration, set the threshold to its duration and turn off **flashing**. For example, enter 120 seconds for a 2-minute Buff. Permanent Buffs (∞) never trigger countdown alerts.

Alerts belong to the current profile. A Buff needs to be in a display area (individual icons, a category, a group, Custom Monitor, the resource bar) or on the shown-first list before it can have an alert or voice; once it is removed from all of them, its alert and voice are removed too. Being listed only in [Buff Coverage](./buff-coverage.md) does not count. Buffs drawn by a resource stack ring (such as the two buffs of Moonstrike's "Divine Sickle") can only have voice: the ring shows no alert.

### Voice announcements

Under **{{ui:monitorUi.voice}}**, add a rule (the Buff must be in a display area too, see above). You can choose four events, **on gain / x seconds left / on expiry / on stacking**, and the text can be generated automatically, written yourself, or taken from the phrase library. See [Voice](../voice/README.md#binding-announcements-on-feature-pages) for details.

**{{ui:voice.binding.event.stacks}}** speaks when the stacks reach N or more, and can be on together with on gain. Next to N, choose:

- **{{ui:voice.binding.stacks.repeat.once}}**: speaks once when the stacks climb from below N to N or more. After they drop below N (including the Buff ending), climbing back speaks again.
- **{{ui:voice.binding.stacks.repeat.everyLayer}}**: speaks on reaching N and again on every further stack; losing stacks speaks nothing.

The auto text is "(name) reached N stacks" or "(name) stacked" (spoken in Chinese). The same cue does not repeat within 2 seconds, so a fast stack-up may skip a few stacks.

![Buff voice announcement settings](../../../shared/img/voice/voice_1.png)

## Common Buff reference

You can type the search names in the table below directly into the search box:

| Type | Fantasy | Search name | Buff ID |
| --- | --- | --- | --- |
| Boost | Bandit Chief | Fiery Battle Will (Bandit Chief) | 2110065 |
| Boost | Tata | Heart of Flames (Tata) | 2110061 |
| Boost | Tina | Lower CD | 2110034 |
| Boost | Basilisk | Highland Blood (Basilisk) | 2110125 |
| Boost | Catagriff | Mechanical Power (Catagriff) | 2110140 |
| Fantasy CD | Catagriff | Mechanical Failure (Catagriff CD) | 2110049 |
| Fantasy CD | Tina | Time Stasis (Tina CD) | 2110056 |
| Fantasy CD | Tata | Exhausted: Flame Devour (Tata CD) | 2110055 |
| Fantasy CD | Revive type | Weakened: Wish Sealed (Revive CD) | 2110057 |
| Fantasy CD | Basilisk | Element Stasis (Basilisk CD) | 2110050 |

For vulnerabilities and damage boosts placed on monsters (such as Venom Vulnerability (Poison Hive) and Enchantment (Lorola)), see [Monster Monitor · Buff Monitor](../monster/buff.md#common-debuff-reference).

## Examples

- [Voice reminder when Tina's CD is ready](./examples/tina-cd.md)
- [Track the 3-stack "Attribute Symphony" buff with composite buffs](./examples/attribute-symphony.md)
- [Show only the Attribute Symphony that needs refreshing with "most urgent member"](./examples/symphony-most-urgent.md)