# Monster Monitor

**{{ui:routes.tools.monsterMonitor}}** uses a separate **monster overlay** to show information about your **current attack target**: the Buffs / Debuffs on it, effects applied by teammates, threat, stun value, HP, plus Boss skill warnings and the remaining time of entities on the field.

## What you can use it for

- Check whether the vulnerability and damage-amp effects you put on the Boss are still up, with a highlight when they are about to expire;
- See whether your teammates' Debuffs are all applied;
- Tanks can check the threat ranking, and DPS can see how much stun value is left before the Boss breaks;
- Pop up a DBM warning bar with a voice alert when the Boss starts casting;
- Show a skill's name as soon as any nearby monster casts it;
- Show the remaining time of summons and ground devices (such as the Scythe Cart).

## Follows your current target

The overlay switches automatically with your character's **attack target**; you don't need to specify a monster in advance:

- Attack or select another monster and the overlay switches to it;
- When the target dies or is lost, the related content is cleared until you have a new target;
- Training dummies and trash mobs work too, as long as they are your current attack target.

## Top switches and sub-profiles

| Switch | Effect |
| --- | --- |
| **{{ui:hudDomain.toggle.show}}** / **{{ui:hudDomain.toggle.hide}}** (page header) | Master switch; the current state is shown under the title |
| **{{ui:monsterMonitor.autoHideInDailyScenes.label}}** | Automatically hides the overlay in daily scenes |
| **{{ui:hudEdit.open}}** | Drag and resize each area; placeholder previews are shown when there is no live data |
| **{{ui:hudTextStyle.base.title}}** | Panels with **{{ui:overlay.style.followBase}}** on follow this text shadow and background |

Monster Monitor has its own **configuration sub-profiles**, switched, created, renamed and deleted from the drop-down on the right of the page header, and the main loadout references one of them. See [Loadouts](../app/loadouts.md).

## Page layout

Tabs are grouped into **{{ui:monsterMonitor.tabGroups.target}}**, **{{ui:monsterMonitor.tabGroups.team}}** and **{{ui:monsterMonitor.tabGroups.alert}}**; in a narrow window a group wraps as a whole. **{{ui:hudPanel.showOnOverlay}}** at the top of each tab decides whether its area appears on the monster overlay; a green dot on the tab means it is shown.

| Tab | Documentation | Examples |
| --- | --- | --- |
| **{{ui:monsterMonitor.tabs.buff}}** | [Target Buffs](./buff.md) | [Watch the vulnerability you applied](./examples/vulnerability.md) · [Monitor Lorola buffs and stacks](./examples/lorola.md) |
| **{{ui:monsterMonitor.tabs.teammate}}** | [Teammate Buffs](./teammate.md) | [Check that the whole party has your buffs](./examples/team-buffs.md) |
| **{{ui:monsterMonitor.tabs.teammateCd}}** | [Teammate CD](./teammate-cd.md) | [See teammates' mitigation next to the party panel](./examples/teammate-cd-slots.md) |
| **{{ui:monsterMonitor.tabs.hate}}** | [Threat List](./hate.md) | [Avoid pulling aggro as DPS](./examples/avoid-ot.md) |
| **{{ui:monsterMonitor.tabs.stun}}** / **{{ui:monsterMonitor.tabs.hp}}** / **{{ui:monsterMonitor.tabs.fantasy}}** | [Stun, HP and Teammate Fantasies](./status.md) | [Time your burst to the break and HP thresholds](./examples/break-burst.md) |
| **{{ui:monsterMonitor.tabs.roster}}** | [Battle Roster](./roster.md) | [See every monster's HP when you pull a pack](./examples/roster-pull.md) |
| **{{ui:monsterMonitor.tabs.bossDbm}}** | [Boss DBM](./boss-dbm.md) | [Give a Boss skill an alias and a voice warning](./examples/boss-alias.md) |
| **{{ui:monsterMonitor.tabs.monsterSkill}}** | [Monster Skills](./monster-skill.md) | [Warning for an elite's dangerous cast](./examples/elite-cast-warning.md) |
| **{{ui:monsterMonitor.tabs.entityDuration}}** | [Entity Duration](./entity-duration.md) | [Show the Scythe Cart's remaining time](./examples/scythe-cart.md) |
| **{{ui:hudPanel.showOnOverlay}}** at the top of each tab | [Overlay Display & Layout](./overlay.md) | [Set up the monster overlay for your role](./examples/tank-overlay.md) |

## How it differs from Live Monitor

| | Live Monitor | Monster Monitor |
| --- | --- | --- |
| Who it watches | You | Your current target |
| Typical content | Skill CDs, your own Buffs, factors, stats | Target Debuffs, threat, stun, Boss skills |
| Overlay | Live Monitor overlay | Monster overlay |

Their settings are independent of each other, and both can be on at the same time.
