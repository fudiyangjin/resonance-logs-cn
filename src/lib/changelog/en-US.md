# Changelog v0.4.1

## Changes

### Teammate builds and combat history

- Enable the teammate CD overlay and select “Beside team panel”. Hold `Alt` and hover over a teammate to see their equipment and specialization talents. You can also set a custom shortcut.

  ![Teammate details with equipment and stats on the left and the specialization tree on the right](/images/changelog/teammate-detail.en-US.png)

- History saves your build and each teammate’s build when that player first joins the fight. Click a class icon for that fight’s build, or search by name or UID in the main window and open “Recent builds”. Select a build and expand “View encounters” to find the fights where it was used. Older fights have no build data.

  ![Recent builds with the build list on the left and the matching encounters above the details](/images/changelog/player-build-history.en-US.png)

- Collapse the timeline and “Buff coverage this round” in Burst review independently. The app remembers both choices across restarts. Collapsing the timeline clears the selection and restores full-fight statistics.

### HUD layout and monitoring

- Each loadout saves its own panel positions, sizes, scales and display assignments, even when loadouts share a profile. Updating an imported loadout keeps your layout by default.
- With multiple displays connected, turn on “Span displays” in the layout toolbar and drag a panel to another monitor. Secondary display positions stay on this PC. Disconnecting the monitor or sharing the loadout uses the single-display layout.

  ![Two-display setup with “Span displays” enabled in the layout toolbar](/images/changelog/v0.4.1-hud.en-US.png)

- Adjust the gap between the team panel and the first cooldown icon, separately for each column in a 20-player raid. Use “Snap back to team panel” to restore slots you moved.
- Click “Move to new ring area” beside a custom counter to move and resize it independently. The ring can show a count, a percentage or a cooldown timer.

  ![Counter rings showing a count, a percentage and cooldown time](/images/changelog/v0.4.1-ring.en-US.png)

- Restored the buff group icon size setting. Fixed clipping in full buff grids, panels shifting when leaving the editor and team panel misalignment when Windows text scaling is enabled.

### Voice alerts

- Added cloud presets and personal voice cloning. New installations default to “Cloud female voice API”. Upgrades keep your selected voice. Cloud generation uploads alert text. The female voice API forwards it to a third-party voice service.
- Set “Default language” under Voice → Broadcasts independently of the interface. Choose Chinese, Japanese or English for individual alerts and stages. Custom text stays as written. After switching languages, click “Generate missing voices” to fill in any gaps.
- Pause or cancel batch generation. Generate a cloud voice clip before previewing it. Replays use the local copy.

### Other changes

- Fixed the player marker sometimes disappearing after changing maps. Rotated the Illusion-Shroud Illusory Moonveil Wilds minimap 90° clockwise.
- The About page now lists project partners and lets you copy the QQ group number or open the Discord invite.

## Notes

### Compatibility

- If you used 0.0.2 or 0.0.3, first launch on 0.0.4-0.4.1 requires deleting `resonance-logs-cn.db` under `%LOCALAPPDATA%\resonance-logs-cn` and restarting
- 0.2.2 and 0.2.1 went through large refactors; if existing features break, please contact me promptly
- 0.2.2 changed table fields; errors on old history records are expected, new records work normally
- Only local voice generation requires a separate model download. You can skip it for cloud voices, HTTP voice services and imported recordings.

### Important

- If you modify the code and share builds without opening a PR, please change the app name, version, and other upstream identifiers so your fork is not mistaken for the original
- The close button now hides to the bottom-right; drag the hidden bar back to the corner if you have many windows
- See the HTML user guide for common questions

### Community

- QQ group: `1084866292`
- Discord: https://discord.gg/RHeX47wvDU
