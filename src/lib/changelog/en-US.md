# Changelog v0.4.2

## Changes

### Builds and combat stats

- Build cards and combat history now show S4 and S5 imprints. Once your imprints have fully synced, changing an effect, quality or count creates a separate entry in Recent builds.
- In S5, the app cannot retrieve exact stat values for teammates’ equipment.
- Dissonance and Smite can now show the attack role icon.
- Training dummy mode prioritizes the nearest target to avoid locking onto the wrong one.
- Buff countdown warnings can now start up to 3,600 seconds early.
- Updated Chinese names for several monsters, skills, stat groups and talents, and standardized character attribute names in English and Japanese.

### Packet capture and voice announcements

- Automatic capture tries WinDivert first, then Npcap if installed. Npcap can select an adapter based on game traffic. Switch drivers or adapters without restarting the app. If the switch fails, your previous settings stay in place.
- Local voice generation still uses Qwen3-TTS 0.6B by default. You can also download or import the 1.7B model. Automatic mode checks for Vulkan acceleration and falls back to the CPU when needed.
- New announcements are normalized for loudness. During countdowns, other announcements play more quietly while each number is spoken. Their volume returns to normal between numbers and after the countdown.
- Local voice fine-tuning has been removed. If a fine-tuned voice was your default, the app switches to a local preset voice. Previously generated audio still plays.

### Help

- The About page now links to an intro video and user guide in your interface language.

## Notes

### Compatibility

- If you used 0.0.2 or 0.0.3, first launch on 0.0.4-0.4.2 requires deleting `resonance-logs-cn.db` under `%LOCALAPPDATA%\resonance-logs-cn` and restarting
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
