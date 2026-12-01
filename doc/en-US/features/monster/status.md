# Stun, HP and Teammate Fantasies

These three tabs correspond to three areas of the monster overlay, and all of them follow the current target.

## Stun bar

**{{ui:monsterMonitor.tabs.stun}}** shows the target's current stun value / maximum stun value; when it reaches 0 the target is broken. Useful for the party to burst together during the break window.

**{{ui:monsterMonitor.stun.styleTitle}}** lets you adjust colors and size.

## HP bar

**{{ui:monsterMonitor.tabs.hp}}** shows the target's HP and percentage, useful for timing phase transitions or execute thresholds.

**{{ui:monsterMonitor.hp.styleTitle}}** lets you adjust colors and size.

## Teammate fantasies

**{{ui:monsterMonitor.tabs.fantasy}}** shows the resonance fantasies your teammates just cast.

- Turn on **{{ui:monsterMonitor.fantasy.showAll}}** to list every teammate fantasy;
- Or search by name / skill ID to show only the few you care about.

**{{ui:monsterMonitor.fantasy.styleTitle}}** lets you adjust row spacing, font size and colors.

### Teammate cast voice

**{{ui:monsterMonitor.fantasy.voice.title}}** speaks when a teammate casts one of the chosen fantasies. The automatic line reads like "队友蒂娜已释放" ("teammate Tina cast").

- Search a fantasy name or skill ID to add it; it is kept once **{{ui:voice.binding.event.cast}}** is switched on;
- Only other members of your team count: your own casts are silent (voice your own fantasies in [Skill CD](../monitor/skill-cd.md)), and so are nearby players outside the team. In a 20-player raid, everyone in the raid counts;
- The list has nothing to do with the panel list above, **{{ui:monsterMonitor.fantasy.showAll}}**, or whether the overlay shows;
- It can [play a different voice by the caster's fantasy tier](../voice/playback.md#different-voices-by-tier), e.g. a separate line for a max-tier Time Decree;
- The line cannot include the teammate's name, since voices are generated from text ahead of time. Several teammates casting the same fantasy at once are announced once.

> [!NOTE]
> **Stun Bar Area** and **HP Bar Area** are off by default; turn on **{{ui:hudPanel.showOnOverlay}}** at the top of the **{{ui:monsterMonitor.tabs.stun}}** and **{{ui:monsterMonitor.tabs.hp}}** tabs.

## Examples

- [Time your burst to the break and HP thresholds](./examples/break-burst.md)
