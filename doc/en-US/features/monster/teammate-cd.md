# Teammate CD

**{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.teammateCd}}** shows teammates' skill cooldowns in the monster overlay: by default beside each teammate's row of the in-game team panel, or as a standalone list panel. It helps a caller or support see when the team's ultimates, mitigation and group buffs come back.

The game only sends **your own** cooldowns to you, so each teammate's cooldowns are shared by that teammate's own copy of the app. All selected skills of a teammate show only while they also run this app with sharing turned on. For teammates without the app only role skills and their equipped fantasies show, derived on your side from the casts you see; see "Teammates without the app" below.

## Turn on sharing

1. Open **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}} → {{ui:appSettings.teamShare.title}}** and make sure **{{ui:appSettings.teamShare.enable}}** is ticked (on by default). **Both** the viewer and the teammate being shown need it on.
2. Start the game and join a team. Once the status reads "Connected", a teammate's cast updates your panel right away.

- Your app shares **all** of your skill cooldowns; everyone picks which ones to look at on their own side.
- Cooldowns are anchored to the game server's clock, so clock drift between PCs and relay latency never speed up or slow down a countdown.
- The Steam, Epic and standalone launchers of one game count as the same distribution and can share with each other.

> [!NOTE]
> When enabled, this sends your character ID, character name, class, team ID and skill cooldowns to bptimer.cn. The server only relays them to teammates in the same team who also share, keeps them in memory only and never writes them to a database; they are gone once you leave the team or turn this off.

## Choose the skills to show

In the **{{ui:monsterMonitor.tabs.teammateCd}}** tab:

1. With **{{ui:monsterMonitor.teammateCd.showFantasies}}** on, each teammate's two equipped fantasies come before the selected skills, for every class, ordered by skill ID (the game does not sync which slot a teammate's fantasy is in);
2. Click a class button to switch class; the number on it is how many skills are selected;
3. Click a skill icon to show or hide it, and use ← → below to reorder. The "{{ui:skillMonitor.skillCd.duty.title}}" group under the class skills lists only the role skills of that class's role and the encyclopedia role skills;
4. Teammates of a class with no selected skills are not shown; with fantasies shown, their equipped fantasies still are.

> [!NOTE]
> Turning fantasies on moves the selected skill icons two cells outward; the grid itself needs no realignment.

## Teammates without the app

When a teammate does not run the app or has sharing off, their role-skill cooldowns are derived on your side from the casts you see. Role skills ignore every cooldown reduction and acceleration: a cooldown depends only on the skill and its level, so a seen cast gives the exact cooldown.

- You see the role skills the teammate has **learned** and you have selected. The game syncs which role skills a teammate learned and at which level, but not which four are equipped, so a learned skill that is not equipped always shows as ready.
- Encyclopedia role skills (such as Thunderfall Grasp) use the teammate's own level.
- A wipe, a dungeon start and the first entry into a boss room clear everyone's cooldowns in game; they turn ready here as well.
- Only casts of teammates near you are seen. A skill cast while the teammate is out of sync range (spread out in a 20-player raid, on another channel or in another scene) is missed and then wrongly shows as ready.
- Class skills are not derived; they still need the teammate to share.

### Fantasies

With **{{ui:monsterMonitor.teammateCd.showFantasies}}** on, fantasy cooldowns of teammates who do not share are derived from the casts you see as well:

- The teammate's two equipped fantasies show, each with the cooldown of its remodel stage: from stage 3 the cooldown gets shorter, and for charge fantasies it is the time per charge that gets shorter. A fantasy swap updates them.
- While Tina's team-wide cooldown acceleration lasts, fantasy cooldowns run at the accelerated speed; role skills are not affected.
- Cooldown reduction and acceleration from gear, modules, talents and the like are not synced to other players, so they cannot be counted; for a teammate with such effects, fantasies are really ready earlier than shown.
- Fantasies that charge up first, such as Mighty Colossus, count from the start of the cast and may show ready a few seconds early. Valley Ranger's cooldown does not recover over time and is not shown.
- If the app starts after a teammate is already in view, their equipped fantasies are known only after a scene change or entering a dungeon; until then only fantasies seen cast show, counted as stage 0.

## Display modes

- **{{ui:monsterMonitor.teammateCd.mode.slots}}** (default): draws each teammate's selected skill icons beside their row of the team panel on the left of the game screen. When members join or leave, or the leader regroups the team, the icons move with the game's team panel. Your own row and bot rows stay empty; teammates without the app show only role skills and fantasies.
- **{{ui:monsterMonitor.teammateCd.mode.list}}**: a standalone panel; each row shows a teammate's name, class icon and skill cooldowns, in the in-game team panel order.

> [!NOTE]
> If the app starts after the team is formed, the team is filled in the next time someone joins or you change scenes (for example, by entering a dungeon). In a 20-player team, the group positions line up only after someone joins or the leader regroups the team.

## Line up with the team panel

With **{{ui:monsterMonitor.teammateCd.mode.slots}}**, the game draws 5- and 20-member team panels in different places, so line each one up once:

1. Turn on the overlay's edit mode and pick **{{ui:monsterOverlay.teammateCd.slotKind.five}}** or **{{ui:monsterOverlay.teammateCd.slotKind.twenty}}** under **{{ui:monsterMonitor.teammateCd.slots.editKind}}** (the edit mode shows the grid picked here). The overlay shows numbered placeholder icons for all 5 or 20 slots.
2. Drag the placeholders until slot 1 sits beside the first row of the game's team panel.
3. Adjust **{{ui:monsterMonitor.teammateCd.slots.rowPitch}}** until slot 5 matches row 5. For the 20-member panel, also use **{{ui:monsterMonitor.teammateCd.slots.columnOffset}}** to match slot 6 (first row of the right column) and **{{ui:monsterMonitor.teammateCd.slots.blockOffset}}** to match slot 11 (first row of the lower half).
4. **{{ui:monsterMonitor.teammateCd.slots.side}}** (for 20 members, **{{ui:monsterMonitor.teammateCd.slots.leftSide}}** and **{{ui:monsterMonitor.teammateCd.slots.rightSide}}**) sets which way the icons extend; the first skill always sits next to the team panel.

The four groups of the 20-member panel stay in place: group 1 top left, group 2 top right, group 3 bottom left, group 4 bottom right. When someone in a group leaves, the members below move up and so do their icons. Line the grid up again after changing the game's resolution or UI scale.

## Style

**{{ui:monsterMonitor.teammateCd.styleTitle}}**:

- **{{ui:monsterMonitor.teammateCd.mode.slots}}**: **{{ui:monsterMonitor.teammateCd.style.iconSize}}** and **{{ui:monsterMonitor.teammateCd.style.iconGap}}**.
- **{{ui:monsterMonitor.teammateCd.mode.list}}**: **{{ui:monsterMonitor.teammateCd.style.iconSize}}**, **{{ui:monsterMonitor.teammateCd.style.iconGap}}**, **{{ui:monsterMonitor.teammateCd.style.rowGap}}**, **{{ui:monsterMonitor.teammateCd.style.nameColumnWidth}}**, **{{ui:monsterMonitor.teammateCd.style.fontSize}}**, **{{ui:monsterMonitor.teammateCd.style.showClassIcon}}**, **{{ui:monsterMonitor.style.nameColor}}**, **{{ui:monsterMonitor.style.deadNameColor}}** and **{{ui:monsterMonitor.style.deadRowPlacement}}**.

Skill cells look the same as in [Skill CD](../monitor/skill-cd.md): a cooling skill darkens and shows the seconds left, and charge skills show the available charges in the top-right corner. Beside the team panel, a dead teammate's icons dim. While the connection to the server is down, shared icons (whole rows in the list) fade to show that they hold the last state received; derived teammates are not affected.

Whether it appears in the overlay is controlled by **{{ui:monsterOverlay.teammateCdGroupTag}}** in [Enable Window](./overlay.md).

## Examples

- [See teammates' mitigation next to the party panel](./examples/teammate-cd-slots.md)
