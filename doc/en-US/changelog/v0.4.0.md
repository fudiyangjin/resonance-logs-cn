# Changelog v0.4.0

## Changes

### Sharing

- Rename a loadout and all four profiles together in the Loadout Manager. After duplicating, choose “Rename copy”. Filling from the loadout name skips shared profiles and fields you edited by hand.
- Import history lets you undo any of the last 20 imports. The market groups imported shares by loadout so you can find updates for each one.
- New "Share Codes" page in the sidebar: on the Loadouts page, click the share icon next to a loadout, pick what to share and click "Create share code". Others enter the code on the "Share Codes" page to view and import it
  - You can share just a few items, such as one dungeon's boss warnings and voices, or export to a file / copy as text instead
  - Tick "Also list it in the public market" so others can find it under "Discover" by spec, language, content and keywords
  - When the author publishes a new version, "Imported" shows an update; importing it pre-selects only what the author changed
- Importing now lets you tick items one by one: import into the current, another or a new loadout, with each item marked as new, different or same. When merging into an existing loadout, your own panels keep their positions
- Panels in a shared loadout are repositioned and resized to fit your game window

### Layout editing

- "Edit layout" rebuilt: panels can go anywhere on screen, including outside the game window. After editing, the overlay only covers the panels, so it no longer blocks other programs
- Panels snap to other panels and the game window edges while dragging (hold Alt to stop snapping, Shift to move along one axis). Select a panel to nudge it with the arrow keys; Tab switches panels
- Drag empty space to move all panels together. If the game window moved or changed size, editing offers "Move panels with it"
- The toolbar finds panels that are covered or off screen. New "Reset This Panel"; "Reset Positions" and "Reset Sizes" now need a second click to confirm
- Features you have not turned on can be shown temporarily while editing, so you can place them in advance

### Settings pages

- Live Monitor and Monster Monitor reorganized: the "Enable Window" tab is gone. Whether an area is shown is now the "Show on overlay" switch at the top of its tab, and a green dot on the tab means it is shown. "Show overlay / Hide overlay" in the page header is the master switch
- New "Buff settings" tab: rename buffs used in this loadout, change their icons, alerts and voices in one place
- Lists can be reordered by dragging (Shown first, Custom Monitor, Monster Skills, Entity Duration and more); the ↑↓ buttons stay
- Each Monster Skills and Entity Duration entry has a new "On panel" switch: turn it off to hide it from the overlay while voice keeps playing
- Text panels can turn on "Use the default text style" to follow the text shadow and background set at the top of the page

### Text panels

- Text panels and the Battle Roster can set width, bar height and bar background, and can show an icon before the bar
- New "Shared style": several panels share one set of font size, line spacing, width, bar height and icon settings; change one and all follow
- A live preview at the top of the style settings shows the result without the game running
- New "Dark bars" color scheme: dark bars with white text, readable in bright scenes
- "Name–value gap" removed: names align left and values align right

### Live Monitor

- New composite buff mode "In sequence": for effects whose duration and cooldown are two buffs, the cooldown continues on the same row when the duration ends, and the row can show "Ready" once both are over
- Composite buff members can be renamed, given icons and voices on their own
- Stormblade Moonstrike gets a "Divine Sickle" stack ring (Live Monitor - Resource bar - Resource sections): the outer ring shows stacks, and the centre turns purple while you hold a Divine Sickle

### Teammates

- The compact teammate buff layout shows each player’s active buffs next to their name. Permanent buffs display ∞, including those with zero or one stack.
- Teammate cooldown icons now default to 50 px with a 2 px gap.
- Teammate CD:
  - Teammates without the app now show role skill cooldowns too, worked out from the casts you see
  - New "Show teammates' equipped fantasies" (off by default). For teammates without the app, fantasy cooldowns are worked out from their casts, including upgrade tiers and Tina's cooldown acceleration
  - Role skills are now chosen once for all classes
  - "Beside team panel" now lines up with the in-game team panel in the top-right corner automatically, and icons scale with the game UI
  - New "Show teammates' specs": shows a short spec name under the class icon in the in-game team panel
- Fantasies now come from server data: the fantasy icons in the DPS window show the 2 fantasies a player has equipped (hover for upgrade tiers), even before combat. All 87 fantasies are recognized, and names match the game
- Teammate Fantasies has a new "Teammate Cast Voice": a voice alert when a teammate uses a selected fantasy

### Monster Monitor

- Split monster buffs across multiple panels with independent layouts. Share a single buff, a whole panel, its appearance or its position.
- Battle Roster: new "Sort by HP percentage", which can be set to "Lowest first"
- Monster Skills "Broadcast on trigger" adds "Start playback after x seconds" and "Use countdown voice" ([@nekoyama32767](https://github.com/nekoyama32767))

### Voice

- The Voice page now has five tabs: Broadcasts / Voices / Phrase Library / Match Alerts / Advanced. Switch the default voice on the "Voices" tab
- Every audio clip shows which voice made it; clips that differ from the current voice are flagged and can be regenerated in one click
- Buff voices add "Broadcast on stacking": announce at N stacks, either "Once" or "Every stack" ([@nekoyama32767](https://github.com/nekoyama32767))
- Buff "Broadcast on gain / on expiry" voices can use "Different voice for some tiers" to say different things per fantasy tier

### DPS / History

- DPS settings are split across four pages. Choose columns, names and number formats separately for the live overlay and main-window review. Open the same fight in the main window from the overlay.
- New "Burst review" in encounter details: treat each use of a sustained cast, buff or fantasy as one round and see the whole team's damage and buff coverage during it. Choose extra casts and buffs to record under App Settings - History; this applies to encounters recorded afterwards
- The header layout editor is now a mini header you drag directly: drop items where you want them, or click an item then click its new spot. Common items have an eye button to hide them in one click. New "Reset Layout"
- The classic header layout is removed; new "Header size" scales the whole header
- Specs now come from server data and show as soon as a player is in view

### Dungeon Mechanics

- New hints for Master - Illusion-Shroud Illusory Moonveil Wilds (Plague Nappo): door locations and types, hidden footprints and the bomb; a Valor Cyclone explosion countdown with an optional voice alert; boss targets and who holds the silver and pink gifts

### Other

- Automatic updates are off by default. Enable them in App Settings to have the Windows app download, verify and install new versions automatically.
- The main window uses the soft green theme on first launch and when you reset its colors.
- With two game clients running, only the one started first is recorded, so combat data no longer mixes
- Module Calculator explains its filters better: "Excluded Attributes" only stops counting those attributes and keeps the modules; "Target Attributes" removes modules outright, so picking too few can miss good combinations
- Game data updated

### Fixes

- Fixed loadouts that could not be imported after "Reset Sizes" or "Undo Changes" was used before exporting; such files exported from 0.3.1 now import too
- Fixed monster skill countdown voices not matching the time left on the panel
- Fixed panels changing size for no clear reason after editing the layout without the game running

## Docs

- New guides for sharing, the public market, burst review and buff settings; the "Enable Window" pages are now "Overlay Display & Layout"
- New example: find a loadout in the public market

## Notes

- Panel positions are now saved per monitor and converted automatically on update, so nothing moves on screen. Standalone buff icons you never dragged may shift once
- "Beside team panel" no longer has row height, column gap or block gap settings. After resizing the game window, open Edit layout and click "Move panels with it" to line up again
- Role skills chosen per class are merged into one list; the classic header layout switches to the default two-row layout
- Per-group priorities are merged into "Shown first" with the same order; buff aliases set in Monster Monitor join the global names
- Buff alerts and voices only apply to buffs that are shown; removing a buff from every display area removes them too. Self-buff voices that kept playing after you stopped monitoring are cleaned up once after updating
- Panels whose "Name–value gap" was set very wide to stretch them get a fixed width instead and look the same
- Teammate cooldown estimates cannot include cooldown reduction from gear, modules or talents. Casts made while a teammate is out of sync range are missed, so the skill may wrongly show as ready
- If you start the app after a teammate is already in view, their equipped fantasies appear after a scene change or entering a dungeon
- Shared voices carry only text. After importing, click "Generate missing voices" under Voice - Broadcasts to generate them in your own voice; custom audio attached by the author can be imported along with it
- Share codes belong to this computer's "Author credential". Export it in App Settings before reinstalling or switching computers, then import it to keep managing your shares


### Compatibility

- If you used 0.0.2 or 0.0.3, first launch on 0.0.4-0.4.0 requires deleting `resonance-logs-cn.db` under `%LOCALAPPDATA%\resonance-logs-cn` and restarting
- 0.2.2 and 0.2.1 went through large refactors; if existing features break, please contact me promptly
- 0.2.2 changed table fields; errors on old history records are expected, new records work normally
- Voice announcements require a separate model download; the first phrase generation may take a while, but playback after that does not reload the model. HTTP voice services do not require a model

### Important

- If you modify the code and share builds without opening a PR, please change the app name, version, and other upstream identifiers so your fork is not mistaken for the original
- The close button now hides to the bottom-right; drag the hidden bar back to the corner if you have many windows
- See the HTML user guide for common questions

### Community

- QQ group: `1084866292`
- Discord: https://discord.gg/RHeX47wvDU
