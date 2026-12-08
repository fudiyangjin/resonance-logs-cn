# Loadouts

A **loadout** bundles together all the configuration you've prepared for a class: skill CDs, buffs, custom panels, monster monitoring, DPS window settings, and their voice bindings. When you change class, switch the loadout once and all the overlays switch with it.

## What a loadout is made of

| Profile | Contents |
| --- | --- |
| **{{ui:loadout.page.skillProfileLabel}}** | Skill CDs, buffs, custom panels and the attribute panel of the [Live Monitor](../monitor/README.md), plus their voice |
| **{{ui:loadout.page.monsterProfileLabel}}** | Buffs, Boss DBM and entity timers of the [Monster Monitor](../monster/README.md), plus their voice |
| **{{ui:loadout.page.liveProfileLabel}}** | Columns, name display, refresh rate and so on for the [DPS window](../dps/settings.md) |
| **{{ui:loadout.page.damageProfileLabel}}** | Skill groups, number styles and placement for the [damage display](../skill-damage/README.md) |

Profiles can be shared between loadouts. For example, two DPS classes may use different skill monitoring but the same monster monitoring: just select the same **{{ui:loadout.page.monsterProfileLabel}}** in both loadouts, and a change in one place takes effect in both.

Appearance, shortcuts, packet capture and other settings in [App Settings](./README.md) are not part of a loadout and don't change when you switch loadouts.

## Managing loadouts

Open **{{ui:routes.tools.loadouts}}**, or click **{{ui:loadout.sidebar.manage}}** next to **{{ui:loadout.sidebar.label}}** in the left sidebar:

- **{{ui:loadout.page.new}}**: create a new, empty loadout.
- **{{ui:loadout.page.activate}}**: switch to this loadout. You can also switch directly from **{{ui:loadout.sidebar.label}}** in the left sidebar.
- **{{ui:loadout.page.duplicate}}** creates independent copies of the loadout and all four profiles. Your active loadout stays the same. Choose **{{ui:loadout.names.renameCopy}}** in the notification to name the copy.
- Choose **{{ui:loadout.page.rename}}** on any card to edit the loadout name and its four profile names together. Enter a loadout name, choose **{{ui:loadout.names.fill}}**, then **{{ui:common.save}}**. Filling skips shared profiles and fields you edited by hand in this dialog. Each shared field lists the other loadouts that will show its name if you change it manually.
- The four dropdowns select which profiles a loadout uses. After **{{ui:loadout.page.delete}}**, at least one loadout must remain.

## Preset loadouts

**{{ui:loadout.page.presetsTitle}}** offers ready-made loadouts for some specs (such as Shield, Recovery, Block, Earthfort, Smite, Lifebind, Vanguard and Concerto). Clicking one creates a new loadout that you can modify from there without affecting any other loadout. The **{{ui:loadout.firstRun.title}}** dialog shown on first launch offers these same presets.

## Auto-switching by spec

1. Set **{{ui:loadout.page.linkedSpecLabel}}** for each loadout, for example link the "Lifebind" loadout to the Lifebind spec.
2. Turn on **{{ui:loadout.autoSwitch.toggle}}**.

After that, when you change spec in the game, the app automatically switches to the linked loadout. **{{ui:loadout.autoSwitch.detected}}** shows the current spec the app has detected; if it shows **{{ui:loadout.autoSwitch.unknown}}**, change zones once. For the full steps, see [Example: Switch loadouts automatically when changing spec](./examples/spec-loadout.md).

## Import and export

You can share a whole loadout or only some of it, such as one dungeon's boss timers and their voice lines.

Sharing one monster buff includes its source, alias, alert and voice settings. A new buff goes into the recipient’s default panel. Sharing a panel includes its members, style and placement. When merging, existing panels keep their local appearance and placement. Select a buff under **{{ui:monsterBuffPanel.adopt}}** to move it from its local panel. Importing a style or layout alone requires the corresponding panel.

- **{{ui:share.entry.share}}**: the share icon on the right of each loadout. Pick what to share (everything by default) → add a title, description and language → confirm, then **{{ui:share.market.publish.button}}**, **{{ui:share.publish.exportFile}}** or **{{ui:share.publish.copyText}}**. Composite buffs, groups and counters that the picked items use are packed along automatically.
- **{{ui:loadout.page.importButton}}**: choose a file or paste text (share codes open on the **{{ui:routes.tools.market}}** page, see [Share details page](#share-details-page)), then:
  1. choose whether to import into the current loadout, another loadout or a **{{ui:share.import.targetNew}}**;
  2. tick the items to import; each is marked {{ui:share.state.new}}, {{ui:share.state.differs}} or {{ui:share.state.same}}. When merging into an existing loadout only monitored content is ticked by default, and panel looks and positions stay as they are: groups, regions and panels you already have keep their position and size, only their content is updated. When the target loadout shares a sub-profile with other loadouts, the wizard lists the loadouts that change along with it; when a list is full (e.g. at most 10 monitored skills), the items with no room are marked and not imported;
  3. click **{{ui:share.import.confirm}}**.
- A share carries the game window the author placed the panels for. Importing adapts the author's positions to your game window: panels against an edge or the middle of the window stay there, sizes scale with the window the way the game's own interface does (it is designed for 1920×1080 and follows the height of windows wider than 16:9 and the width of narrower ones), panels the author packed together (edit frames touching or overlapping) move as one group and keep their arrangement, and groups the author put outside the game window stay on your screen whole. The confirmation step shows the author's window size and yours; after importing, click **{{ui:share.done.viewLayout}}** to check them in layout editing. "Your game window" is the one remembered when you last finished editing the layout with the game running; before that it is the current game window. When neither is known (the game is not running and no window was ever remembered), nothing is adapted and positions import as the author placed them; the same goes for a share whose author had no game window remembered. Panels you already have keep their own positions, and exporting and importing on the same computer leaves positions as they are.
- Whole-loadout `.json` files exported by older versions still import.
- When exporting, an item whose data is broken and would not read back on import is left out, and the confirmation step lists it (that is an app bug, please report it).

> [!NOTE]
> Voice lines travel as bindings and text, and you generate them with your own voice: click **{{ui:voice.bindings.generateMissing}}** in **{{ui:routes.tools.voice}} → {{ui:voice.tabs.overview}}**. Custom audio the author imported into the phrase library (recordings, sound effects) can come along as a whole; when importing you choose **{{ui:share.import.audioAuthor}}** or **{{ui:share.import.audioMine}}**.

> [!TIP]
> Open **{{ui:share.history.title}}** to undo any of the last 20 imports. Undoing a supplementary import restores only the changes accepted in that operation. New panels you moved or resized are kept by default. You can include them in the removal when confirming.

### Share codes

- On the confirm step, click **{{ui:share.market.publish.button}}**: the content is uploaded to bptimer.cn and you get a share code like `RL-XXXX-XXXX`. Anyone with the code can view and import it in the app.
- The **{{ui:routes.tools.market}}** page in the sidebar: enter someone's code to open its [details page](#share-details-page). **{{ui:share.market.mine.title}}** lists what you published: copy the code, publish a **{{ui:share.market.mine.newVersion}}** (same code; the next lookup gets the new version), edit the title, description and language, or delete it. Deleting only disables the code; players who already imported keep their copy.
- Custom audio that comes along is limited to 30 MB per version. An exported file or copied text is limited to 48 MB in all (custom audio and damage-number fonts take the most room). Damage-number fonts travel by name only: the importer's font of the same name is used, otherwise the default font (exported files still carry fonts).
- Shares belong to this install's anonymous credential. Before reinstalling or moving to another PC, export it under **{{ui:appSettings.authorCredential.title}}** in [App Settings](./README.md#general), then import it to keep managing your shares.

### Share details page

Entering a code on the **{{ui:routes.tools.market}}** page, opening a card under **{{ui:share.market.tabs.discover}}**, or clicking **{{ui:share.market.imported.viewUpdate}}** under **{{ui:share.market.tabs.imported}}** opens the share's details page:

- **Look**: the author's screenshots (click one for full size), the description and what changed in this version, and what the share holds. Each item is marked {{ui:share.state.new}}, {{ui:share.state.differs}} or {{ui:share.state.same}} compared with your current loadout.
- **Voice**: what each voice line says and when; after importing you generate them with your own voice on the Voice page. Audio the author attached plays with ▶.
- **Import**: **{{ui:share.market.detail.import}}** opens the import wizard, where you choose the loadout and the items. A share you imported before shows which loadout it went into.
- Click ♥ if it helps; **{{ui:share.market.report.button}}** flags inappropriate content.

### Public market

Once the public market is open, the **{{ui:routes.tools.market}}** page gets a **{{ui:share.market.tabs.discover}}** tab:

- **Find shares**: filter by spec (**{{ui:share.market.discover.specAny}}** by default; or your current spec, or any one spec), language (**{{ui:share.market.discover.languageAny}}** by default), content, sort and keywords, and click a tag on a card to search by it. Cards show the author's first screenshot; opening one goes to the [details page](#share-details-page).
- **List your own**: tick **{{ui:share.market.publish.public}}** and add tags when creating a share code, or click **{{ui:share.market.mine.makePublic}}** under **{{ui:share.market.tabs.mine}}**. The first time is reviewed; meanwhile it shows “{{ui:share.market.status.pending}}” and the share code works. Once approved, new titles, tags and versions apply right away. If it isn't approved you see why and can ask again; **{{ui:share.market.mine.makeUnlisted}}** takes it off the market.
- **Screenshots**: a public share can carry up to 4 screenshots under “{{ui:share.market.images.label}}” (pick files, drop them, or paste with Ctrl+V). Hide character names, UIDs and chat first. You can change them when editing under **{{ui:share.market.tabs.mine}}**, and the change shows at once. Shares that use a code only carry none.
- **Author name**: set it at the top of **{{ui:share.market.tabs.mine}}**; public shares show it instead of “Player#xxxxxx”.
- **Updates** appear under **{{ui:share.market.tabs.imported}}**, grouped by loadout. Choose **{{ui:share.market.imported.viewUpdate}}** to review a release. Items you edited or deleted start unchecked. Removing all of a share’s items from a loadout stops its update notifications for that loadout. You can reopen the share from import history.

For the sharing workflow, see [Example: Share a loadout with teammates](./examples/share-loadout.md); to find shares, see [Example: Find a loadout in the public market](./examples/find-loadout.md).

## Examples

- [Switch loadouts automatically when changing spec](./examples/spec-loadout.md)
- [Share a loadout with teammates](./examples/share-loadout.md)
- [Find a loadout in the public market](./examples/find-loadout.md)
