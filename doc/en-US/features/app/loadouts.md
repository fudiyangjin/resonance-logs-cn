# Loadouts

A **loadout** bundles together all the configuration you've prepared for a class: skill CDs, buffs, custom panels, monster monitoring, DPS window settings, and their voice bindings. When you change class, switch the loadout once and all the overlays switch with it.

## What a loadout is made of

| Profile                                     | Contents                                                                                                              |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **{{ui:loadout.page.skillProfileLabel}}**   | Skill CDs, buffs, custom panels and the attribute panel of the [Live Monitor](../monitor/README.md), plus their voice |
| **{{ui:loadout.page.monsterProfileLabel}}** | Buffs, Boss DBM and entity timers of the [Monster Monitor](../monster/README.md), plus their voice                    |
| **{{ui:loadout.page.liveProfileLabel}}**    | Columns, name display, refresh rate and so on for the [DPS window](../dps/settings.md)                                |
| **{{ui:loadout.page.damageProfileLabel}}**  | Skill groups and number styles for the [damage display](../skill-damage/README.md)                                    |

Loadouts can share profiles. If A and B use the same **{{ui:loadout.page.monsterProfileLabel}}**, adding a boss alert or changing a voice binding or text style in A also updates B. Deleting a group from a shared profile removes it from every loadout using that profile.

**Each loadout saves its own [overlay layout](../monitor/overlay.md)**, including panel positions and scales, icon sizes for individual Buffs and groups, text row widths, the minimap layout and offsets for the teammate CD grid. Changing the width of a panel that follows a shared style affects only that panel in this loadout. Font size and row height still follow the style. When you change profiles, fixed panels keep their positions in this loadout. Groups created in each profile return to their saved positions when you switch back.

Appearance, shortcuts, packet capture and other settings in [App Settings](./README.md) are not part of a loadout and don't change when you switch loadouts.

## Managing loadouts

Open **{{ui:routes.tools.loadouts}}**, or click **{{ui:loadout.sidebar.manage}}** next to **{{ui:loadout.sidebar.label}}** in the left sidebar:

- **{{ui:loadout.page.new}}**: create a new, empty loadout.
- **{{ui:loadout.page.activate}}**: switch to this loadout. You can also switch directly from **{{ui:loadout.sidebar.label}}** in the left sidebar.
- **{{ui:loadout.page.duplicate}}** creates independent copies of the loadout, its overlay layout and all four profiles. Your active loadout stays the same. Choose **{{ui:loadout.names.renameCopy}}** in the notification to name the copy.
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

Sharing one monster buff includes its source, alias, alert and voice settings. A new buff goes into the recipient’s default panel. Sharing a panel includes its members, style and placement. Existing panels keep their local appearance and placement by default. Select a buff under **{{ui:monsterBuffPanel.adopt}}** to move it from its local panel. Importing a style or layout alone requires the corresponding panel.

- **{{ui:share.entry.share}}**: the share icon on the right of each loadout. Pick what to share (everything by default) → add a title, description and language → confirm, then **{{ui:share.market.publish.button}}**, **{{ui:share.publish.exportFile}}** or **{{ui:share.publish.copyText}}**. Composite buffs, groups and counters that the picked items use are packed along automatically.
- **{{ui:loadout.page.importButton}}**: choose a file or paste text (share codes open on the **{{ui:routes.tools.market}}** page, see [Share details page](#share-details-page)), then:
  1. Choose whether to import into the current loadout, another loadout or a **{{ui:share.import.targetNew}}**.
  2. Pick the items to import. Each is marked {{ui:share.state.new}}, {{ui:share.state.differs}} or {{ui:share.state.same}}. The first merge into an existing loadout selects only monitored content by default. New panels include the author’s layout. To replace an existing panel’s position or size, select its layout item. This affects only the target loadout’s layout. If you import content or styles into a shared profile, the wizard lists other affected loadouts. It marks and skips items that exceed a limit, such as the maximum of 10 monitored skills.
  3. Click **{{ui:share.import.confirm}}**.
- A share includes the chosen loadout’s single-display positions and the game window dimensions recorded when the author arranged the panels. Spanning settings and secondary positions stay on the device. When importing into an existing loadout, the app first checks the game window recorded for that loadout. It uses the current game window for a new loadout or for the active loadout if it has no record. An inactive loadout without a record keeps the author’s coordinates. The same applies when the author’s window size is unknown.
- Panels aligned to the edges or centre of the game window stay aligned and scale with the game UI. Panels whose edit frames touch or overlap move as a group to preserve their arrangement. The confirmation screen shows both window sizes. After importing, choose **{{ui:share.done.viewLayout}}** to check the layout.
- Whole-loadout `.json` files exported by older versions still import.
- When exporting, an item whose data is broken and would not read back on import is left out, and the confirmation step lists it (that is an app bug, please report it).

> [!NOTE]
> Voice lines travel as bindings and text, and you generate them with your own voice: click **{{ui:voice.bindings.generateMissing}}** in **{{ui:routes.tools.voice}} → {{ui:voice.tabs.overview}}**. Custom audio the author imported into the phrase library (recordings, sound effects) can come along as a whole; when importing you choose **{{ui:share.import.audioAuthor}}** or **{{ui:share.import.audioMine}}**.

> [!TIP]
> Open **{{ui:share.history.title}}** to undo any of the last 20 imports. Undoing a supplementary import restores only the changes accepted in that operation. New panels you moved or resized are kept by default. You can include them in the removal when confirming.
>
> A new panel is also kept if you moved it, resized it or changed its display in another loadout that shares it. Choosing to remove the panel deletes its layout in every loadout that shares it. Undoing an import that created a loadout keeps the loadout if you changed the minimap layout or display settings.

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
- **Updates** appear under **{{ui:share.market.tabs.imported}}**, grouped by loadout. Choose **{{ui:share.market.imported.viewUpdate}}** to review a release. Updates can preselect new or changed content and some appearance settings if you have left them untouched. Items you edited or deleted and existing panels’ layouts start unchecked. Removing all of a share’s items from a loadout stops its update notifications for that loadout. You can reopen the share from import history.

For the sharing workflow, see [Example: Share a loadout with teammates](./examples/share-loadout.md); to find shares, see [Example: Find a loadout in the public market](./examples/find-loadout.md).

## Examples

- [Switch loadouts automatically when changing spec](./examples/spec-loadout.md)
- [Share a loadout with teammates](./examples/share-loadout.md)
- [Find a loadout in the public market](./examples/find-loadout.md)
