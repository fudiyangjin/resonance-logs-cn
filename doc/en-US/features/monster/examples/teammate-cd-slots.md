# See teammates' mitigation next to the party panel

Related page: [Teammate CD](../teammate-cd.md)

**Scenario**: You lead a 5-player dungeon and want to see, next to each teammate on the game's party panel, how long until their ultimate and mitigation are back, so you can assign who covers the next big attack.

## Step 1: Both sides turn on sharing

Teammates' CDs are shared by their own plugin, so you and your teammates all need this plugin with sharing on:

1. Open **{{ui:routes.tools.appSettings}} → {{ui:appSettings.tabs.general}} → {{ui:appSettings.teamShare.title}}** and make sure **{{ui:appSettings.teamShare.enable}}** is ticked (on by default).
2. Form a party in game; you are set once the status shows "Connected".

## Step 2: Pick the skills to show

Open **{{ui:routes.tools.monsterMonitor}} → {{ui:monsterMonitor.tabs.teammateCd}}**:

1. In **{{ui:monsterMonitor.teammateCd.duty.title}}**, click the mitigation role skills; you pick them once and every class that can learn them shows them;
2. In **{{ui:monsterMonitor.teammateCd.classSkills}}**, click a class button to switch to your teammate's class, then click skill icons to add their ultimate. Do this for every class that may show up.

## Step 3: Line up with the party panel

1. Turn on **{{ui:hudPanel.showOnOverlay}}** at the top of the **{{ui:monsterMonitor.tabs.teammateCd}}** tab and keep the display mode at **{{ui:monsterMonitor.teammateCd.mode.slots}}**.
2. The grid places itself beside the party panel from the game window. Click **{{ui:hudEdit.open}}** to see a dashed outline where each member card is and compare it with the game; if it is a few pixels off, drag the whole grid to fine-tune it.
3. Use **{{ui:monsterMonitor.teammateCd.slots.side}}** to choose which way the icons extend.

## Result

When a teammate uses a mitigation skill, the icon next to their row dims and shows the seconds left, then lights up again when it is ready. When people join or leave, the icons move with the party panel.

> [!NOTE]
> Teammates without the plugin show only role skills and fantasies, and bot rows stay empty. 20-player raids place themselves the same way; after changing the game window size, see [Line up with the team panel](../teammate-cd.md#line-up-with-the-team-panel).
