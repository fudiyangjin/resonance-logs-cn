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

In the **{{ui:monsterMonitor.tabs.teammateCd}}** tab. Each teammate's row shows fantasies, then role skills, then class skills.

1. With **{{ui:monsterMonitor.teammateCd.showFantasies}}** on, each teammate's two equipped fantasies come first, for every class, ordered by skill ID (the game does not sync which slot a teammate's fantasy is in);
2. **{{ui:monsterMonitor.teammateCd.duty.title}}**: every role skill, grouped into attack, survival, support and encyclopedia; pick them once. Each teammate shows only the ones their class can learn: Life Barrier, for example, only appears for healers. Use ← → below to reorder;
3. **{{ui:monsterMonitor.teammateCd.classSkills}}**: click a class button to switch class (the number on it is how many class skills are selected), click a skill icon to show or hide it, and reorder with ← →. Class skills only show for teammates who share;
4. A teammate with no selected role or class skills, and with fantasies not shown, gets no row.

> [!NOTE]
> Turning fantasies on moves the selected skill icons two cells outward; the grid itself needs no realignment.

## Teammates without the app

When a teammate does not run the app or has sharing off, the app calculates their role-skill cooldowns from the casts you see. Neither {{ui:game.panelAttr.11760}} nor {{ui:game.panelAttr.11960}} affects role skills. The skill and its level determine the exact cooldown.

- You see the role skills the teammate has **learned** and you have selected. The game syncs which role skills a teammate learned and at which level, but not which four are equipped, so a learned skill that is not equipped always shows as ready.
- Encyclopedia role skills (such as Thunderfall Grasp) use the teammate's own level.
- A wipe, a dungeon start and the first entry into a boss room clear everyone's cooldowns in game; they turn ready here as well.
- Only casts of teammates near you are seen. A skill cast while the teammate is out of sync range (spread out in a 20-player raid, on another channel or in another scene) is missed and then wrongly shows as ready.
- Class skills are not derived; they still need the teammate to share.

### Fantasies

With **{{ui:monsterMonitor.teammateCd.showFantasies}}** on, fantasy cooldowns of teammates who do not share are derived from the casts you see as well:

- The teammate's two equipped fantasies show, each with the cooldown of its remodel stage: from stage 3 the cooldown gets shorter, and for charge fantasies it is the time per charge that gets shorter. A fantasy swap updates them.
- Tina's team-wide {{ui:game.panelAttr.11960}} speeds up fantasy cooldowns while active. Role skills are unaffected.
- The game does not share {{ui:game.panelAttr.11760}} or {{ui:game.panelAttr.11960}} from gear, modules or talents with other players. A teammate with these effects may have their fantasies ready earlier than shown.
- Fantasies that charge up first, such as Mighty Colossus, count from the start of the cast and may show ready a few seconds early. Valley Ranger's cooldown does not recover over time and is not shown.
- If the app starts after a teammate is already in view, their equipped fantasies are known only after a scene change or entering a dungeon; until then only fantasies seen cast show, counted as stage 0.

## Display modes

Switch in the **{{ui:monsterMonitor.teammateCd.displayTitle}}** card:

- **{{ui:monsterMonitor.teammateCd.mode.slots}}** (default): draws each teammate's selected skill icons beside their row of the team panel at the top right of the game screen. When members join or leave, or the leader regroups the team, the icons move with the game's team panel. Your own row and bot rows stay empty; teammates without the app show only role skills and fantasies.
- **{{ui:monsterMonitor.teammateCd.mode.list}}**: a standalone panel; each row shows a teammate's name, class icon and skill cooldowns, in the in-game team panel order.

> [!NOTE]
> If the app starts after the team is formed, the team is filled in the next time someone joins or you change scenes (for example, by entering a dungeon). In a 20-player team, the group positions line up only after someone joins or the leader regroups the team.

## Line up with the team panel

With **{{ui:monsterMonitor.teammateCd.mode.slots}}** nothing needs lining up by hand. The game's team panel hangs off the top-right corner of the game window, and its place and size depend only on the window: the game UI is designed for 1920×1080 and scales as a whole with the window. The app works out every member card of the 5- and 20-member panels the same way, and the icons scale with the game UI too.

- It uses the game window the overlay recorded, the same one the other panels are lined up with. The game window is not watched all the time: after changing the game window size, resolution or system scaling, click **{{ui:hudEdit.open}}** and choose **{{ui:hudEdit.followGame}}** when prompted, and the grid sits right again. Until a game window has been remembered, it is read when the grid is needed; with the game not running and no window remembered, the grid is not shown.
- While editing the layout, each slot shows a dashed outline and number where the game draws that member card, so you can compare it with the game's team panel; **{{ui:monsterMonitor.teammateCd.slots.editKind}}** picks whether **{{ui:monsterOverlay.teammateCd.slotKind.five}}** or **{{ui:monsterOverlay.teammateCd.slotKind.twenty}}** is shown.
- If it is a few pixels off the game, drag the whole grid in the layout editor to fine-tune it. The offset is kept in proportion to the game UI, so it still holds after a resolution change; **{{ui:hudEdit.resetPanel}}** clears it.
- Once the grid is dragged off its place, the layout editor outlines "{{ui:hudEdit.attachedHome}}" with a dashed box, and dragging close to it snaps the grid back (hold `Alt` to stop snapping). As long as an offset remains, the toolbar says it is off the game's team panel whenever you open the layout editor, and the panel list tags it "{{ui:hudEdit.detachedTag}}"; click **{{ui:hudEdit.reattach}}** to put it back, or leave it where it is. "{{ui:monsterMonitor.teammateCd.mode.list}}" has no such notice; the offset is kept and the notice returns once you switch back.
- **{{ui:monsterMonitor.teammateCd.slots.side}}** sets which way the icons extend. **{{ui:monsterMonitor.teammateCd.slots.firstIconGap}}** is measured from the left edge of the class icon frame when extending left, or the right edge of the health bar background when extending right. At 0, the first icon touches that edge and stays in place as health changes.
- In a 20-member team, adjust **{{ui:monsterMonitor.teammateCd.slots.leftFirstIconGap}}** and **{{ui:monsterMonitor.teammateCd.slots.rightFirstIconGap}}** independently. Increase the left offset to leave the leader’s ready-check button visible. Set **{{ui:monsterMonitor.teammateCd.style.iconGap}}** to 0 to keep the remaining icons together. The right column starts at the health bar and extends rightward by default. Icons do not wrap or reverse direction at the screen edge.

The four groups of the 20-member panel stay in place: group 1 top left, group 2 top right, group 3 bottom left, group 4 bottom right. When someone in a group leaves, the members below move up and so do their icons.

## Teammate specs

With **{{ui:monsterMonitor.teammateCd.slots.showSpec}}** on (the default), the team-panel mode shows each teammate's spec, shortened, below their class icon on the game's team panel, for example "Iaido" or "Conc". It covers the level number shown there.

- The spec comes from the teammate attributes the game syncs, so it is known once you have seen the teammate; after that it stays when they leave view or you change scenes.
- Your own card shows none. Specs show even with no skills selected.

## Inspect a teammate’s gear and talents

1. Turn on **{{ui:hudPanel.showOnOverlay}}** and select **{{ui:monsterMonitor.teammateCd.mode.slots}}**. With the game in focus, hold **Alt** to inspect. To use a different key, open **{{ui:settings.shortcuts.inspectTeammate}}**, select **{{ui:settings.shortcuts.inspectMode.shortcut}}** and press your key combination. Switching back to Alt keeps your saved shortcut inactive.
2. Hold the shortcut and point at a teammate in the game's team panel. The left column shows all 11 equipment slots. The right column shows the talent tree for their current spec. Move to another teammate to switch, or release the key or move away to close.
3. The details stay fixed while you point at the same player. Move away and back to see a gear change.
4. Open **{{ui:monsterMonitor.teammateCd.styleTitle}}** and adjust **{{ui:monsterMonitor.teammateCd.style.detailScale}}** between 70% and 150% (default 100%). The details shrink to fit the available space. The team panel and cooldown icons keep their size.

![Equipment and stats on the left, the current spec tree on the right, Battle Imagines and factors below](../../../shared/img/monster/teammate-detail.en-US.png)

Each item shows an icon, name and item level. The colored numbers show **maximum advanced stats** at the highest upgrade stage. For example, {{ui:game.panelAttr.11930}} 13500 and {{ui:teammateDetail.crit}} 6750 are the two caps. The actual upgrade stage and rolls can be lower. If several stats are possible, the row shows “{{ui:teammateDetail.random}}”.

The spec tree branches down from the hexagon at the top. **DPS uses red, healers use teal and tanks use blue.** Bright icons mark confirmed talents. A dim icon may mean the teammate skipped the talent, the app missed the initial sync or the talent has no identifiable buff. Small circles show the stat type only. A link lights up when both ends are confirmed active.

Both Battle Imagines appear side by side at the bottom left, each with its name and tier. Identified **S4 factors** appear to their right. The X number distinguishes factors of the same type. “Insp.” means Inspiration, “Sing.” means Singularity, “Class” means Class Stasis and “Stasis” means general Stasis. Factors are sorted by type and number. The game does not report the G grade or slot order here.

**{{ui:teammateDetail.imprints}}** appear below factors in S4 and beside Battle Imagines in S5 when space allows. Matching effects are grouped together. Blue, purple, gold, and red dots show quality, each followed by the count for that quality. Arrows show which stats go up or down. Some teammate imprints, including flat stat bonuses, cannot be detected from buffs. The section stays hidden when no effects can be identified.

The game supplies these details locally for the current area. Teammates can keep sharing off and you can leave all CD skills unselected. Starting the app mid-run can leave gaps in equipment or factors. Details sync again when you change areas.

## Style

**{{ui:monsterMonitor.teammateCd.styleTitle}}** (collapsed by default):

- **{{ui:monsterMonitor.teammateCd.mode.slots}}**: **{{ui:monsterMonitor.teammateCd.slots.editKind}}**, **{{ui:monsterMonitor.teammateCd.slots.side}}**, **{{ui:monsterMonitor.teammateCd.slots.firstIconGap}}**, **{{ui:monsterMonitor.teammateCd.style.iconSize}}** and **{{ui:monsterMonitor.teammateCd.style.iconGap}}** (in pixels of a 1920×1080 game window, scaling with the game UI). **{{ui:monsterMonitor.teammateCd.slots.showSpec}}** is in the **{{ui:monsterMonitor.teammateCd.displayTitle}}** card.
- **{{ui:monsterMonitor.teammateCd.mode.list}}**: **{{ui:monsterMonitor.teammateCd.style.iconSize}}**, **{{ui:monsterMonitor.teammateCd.style.iconGap}}**, **{{ui:monsterMonitor.teammateCd.style.rowGap}}**, **{{ui:monsterMonitor.teammateCd.style.nameColumnWidth}}**, **{{ui:monsterMonitor.teammateCd.style.fontSize}}**, **{{ui:monsterMonitor.teammateCd.style.showClassIcon}}**, **{{ui:monsterMonitor.style.nameColor}}**, **{{ui:monsterMonitor.style.deadNameColor}}** and **{{ui:monsterMonitor.style.deadRowPlacement}}**.

Skill cells look the same as in [Skill CD](../monitor/skill-cd.md): a cooling skill darkens and shows the seconds left, and charge skills show the available charges in the top-right corner. Beside the team panel, a dead teammate's icons dim. While the connection to the server is down, shared icons (whole rows in the list) fade to show that they hold the last state received; derived teammates are not affected.

Whether it appears in the overlay is controlled by **{{ui:hudPanel.showOnOverlay}}** at the top of this tab.

## Examples

- [See teammates' mitigation next to the party panel](./examples/teammate-cd-slots.md)
