# Share a loadout with teammates

Related page: [Loadouts](../loadouts.md)

**Scenario**: you spent an evening setting up Lifebind skill CDs, a factor area and Boss announcements. Another Lifebind player in your group wants all of it; a third teammate only wants your Boss announcements.

## Your side: share

1. Open **{{ui:routes.tools.loadouts}}** and click the share icon (**{{ui:share.entry.share}}**) on the right of the loadout.
2. Tick what to share (everything by default; to share only the Boss announcements, keep just the Boss DBM items). Composite buffs, groups and counters the items use come along automatically.
3. Add a title and description, pick the **{{ui:share.market.language.label}}** they and any custom voice text are written in (your interface language by default), then continue.
4. The confirm step lists what is handled for you. If your announcements use [sound effects you imported](../../voice/voices.md#method-4-import-existing-audio), keep **Include custom audio** ticked so they go along.
5. Click **{{ui:share.market.publish.button}}** and send the `RL-XXXX-XXXX` code to your teammates. If you'd rather not upload, **{{ui:share.publish.exportFile}}** gives you a `.rlshare.json` file, or use **{{ui:share.publish.copyText}}**. To list it in the public market too, tick **{{ui:share.market.publish.public}}**; you can then add screenshots (see [Public market](../loadouts.md#public-market)).

## Your teammate's side: import

1. Open **{{ui:routes.tools.market}}**, paste the code and click **{{ui:share.market.lookup.button}}** to open the share's details page, check what it holds and what the voice lines say, then click **{{ui:share.market.detail.import}}**.
2. In the import wizard choose where it goes: the teammate who only wants the Boss announcements picks the current loadout; the one who wants the whole loadout picks **{{ui:share.import.targetNew}}**. Tick the items and click **{{ui:share.import.confirm}}**. Items identical to what they already have are marked {{ui:share.state.same}} and are not imported again.
3. For a file, open **{{ui:routes.tools.loadouts}}**, click **{{ui:loadout.page.importButton}}**, choose the file or paste the text and click **{{ui:share.import.read}}**; in the wizard choose where it goes, tick the items and click **{{ui:share.import.confirm}}**.
4. After importing, click **{{ui:share.done.toVoice}}** and, on the Voice page, **{{ui:voice.bindings.generateMissing}}** to generate the voice with their own voice.
5. Try it in combat. Imports cannot be undone: a share imported as a new loadout can simply be deleted; one merged into the current loadout is changed back on the pages concerned.

## Updating it later

After you change your setup, click **{{ui:share.market.mine.newVersion}}** under **{{ui:share.market.mine.title}}** on the **{{ui:routes.tools.market}}** page, pick what to update and add a short note. The code stays the same; teammates who enter it again get the new version, and those who imported it see the new version under **{{ui:share.market.tabs.imported}}**, where **{{ui:share.market.imported.viewUpdate}}** opens the details page and **{{ui:share.market.detail.importUpdate}}** preselects only what you changed.

> [!NOTE]
> When a whole loadout is imported as a new loadout, its linked spec comes along as long as none of your loadouts is linked to that spec yet. With **{{ui:loadout.autoSwitch.toggle}}** on, switching to that spec then uses this loadout automatically.
