# Themes & Appearance

**{{ui:routes.tools.dps}} → {{ui:routes.dps.themes}}** determines what the live DPS window "looks like": color scheme, size, table style, and header layout. The page has three tabs: **{{ui:themes.tabs.general}}**, **{{ui:themes.tabs.live}}**, and **{{ui:themes.tabs.presets}}**.

![Themes page](../../../shared/img/dps/dps_4.png)

> [!TIP]
> The quickest way is to pick a color preset and a size preset in **{{ui:themes.tabs.presets}}** first, then fine-tune in the other tabs.

## Presets

### Recommended style

**{{ui:themes.presets.reference.title}}** applies the complete style the developer recommends in one click: colors, table, header, display format, columns and history display; the forbidden damages of Challenge Watch are kept. It overwrites these settings in the current DPS settings profile, and loadouts that share the profile change together (the confirmation lists them). A fresh install already uses this style.

### Color presets

| Preset | Style |
| --- | --- |
| **{{ui:themes.preset.color.dark.name}}** | Default dark theme, suits most situations |
| **{{ui:themes.preset.color.light.name}}** | Light background |
| **{{ui:themes.preset.color.pink.name}}** / **{{ui:themes.preset.color.green.name}}** / **{{ui:themes.preset.color.matcha.name}}** | Soft color schemes |
| **{{ui:themes.preset.color.rainbow.name}}** | Colorful gradient rows |

Color presets apply to the live window of the **current loadout**.

![Color presets](../../../shared/img/faq/faq_3.png)

### Size presets

| Preset | Effect |
| --- | --- |
| **{{ui:themes.preset.size.compact.name}}** | No padding and no header, leaving only the table itself |
| **{{ui:themes.preset.size.small.name}}** / **{{ui:themes.preset.size.medium.name}}** / **{{ui:themes.preset.size.large.name}}** | Row height, font size, and icons get progressively larger |

## Colors

In **{{ui:themes.tabs.general}} → {{ui:themes.section.colorThemes}}**:

- **{{ui:themes.section.customColorTheme}}**: edit colors one by one, including background, **Background (Live)**, text, buttons, borders, table text, K/M/% suffixes, and tooltips. Every item supports transparency.
- **{{ui:themes.section.classSpecColors}}**: the colors used to tint table rows by class / spec.

Lower the transparency of **Background (Live)** to get a semi-transparent window; see [Example: A transparent, minimal DPS window](./examples/transparent-window.md).

![Adjusting background transparency](../../../shared/img/faq/faq_2.png)

> [!NOTE]
> These colors only affect the DPS window. The main window's own color scheme, background image, and font are set in [App Settings · Appearance](../app/README.md#appearance).

## Tables

**{{ui:themes.table.playerSettings}}** and **{{ui:themes.skillTable.settings}}** control how each row looks:

- Row height, font size, icon size;
- Row highlight mode (Gradient (Underline) / Gradient / Solid), **{{ui:themes.table.rowGlowOpacity}}**, row corner radius;
- Whether the table header is shown, plus its height, font size, and color;
- Font size of the K/M/% suffixes.

## Compact mode

With **{{ui:themes.compact.enable}}** turned on, player tables hide headers, showing only total (DPS) and share per row, sorted by total in descending order. You can also turn on **{{ui:themes.compact.includeDetails}}** to apply the same format to detail pages. For the DPS panel you can choose whether the value in parentheses shows **{{ui:themes.compact.option.dps}}** or **{{ui:themes.compact.option.tdps}}**.

![Compact mode](../../../shared/img/dps/dps_5.png)

## Header Settings

**{{ui:themes.tabs.live}} → {{ui:themes.header.title}}** manages the bar at the top of the window:

- **{{ui:themes.header.overall}}**: **{{ui:themes.header.scale}}** scales the header's text, buttons and tabs together, keeping their proportions (saved when you release the slider); **{{ui:themes.header.buttonSize}}** and **{{ui:themes.header.buttonPadding}}** apply to every button.

- **{{ui:themes.header.layout}}**: the editor is a small copy of the header, each row with a left and a right side. Drag the timer, encounter name, training dummy status, total damage, total DPS, Boss HP, navigation tabs and control buttons to either side of any row; dropping between two rows starts a new row, and a row left empty disappears. Drag a row's handle to reorder rows. Without dragging, click a component and then click where it should go, or focus a component and press Alt+arrow keys. The eye button on a component hides or shows it in one click. **{{ui:settings.headerLayout.reset}}** restores only the rows, the order and the gaps.
- **Boss HP**: choose **{{ui:themes.header.bossHealthLayout.vertical}}** or **{{ui:themes.header.bossHealthLayout.horizontal}}**; horizontal suits narrow windows, giving HP a row of its own.
- **Buttons**: individually toggle the Reset, Pause, **{{ui:themes.header.showHeaderControl}}**, Settings, and Minimize buttons.
- **Timer**: **{{ui:themes.header.showActiveTimer}}** shows the active time used by True DPS next to the timer.
- **Navigation tabs**: you can turn off **{{ui:themes.header.showDeathTab}}** without affecting the death data itself.
- Turn on **{{ui:themes.header.showDetails}}** to set the font size of each item and the window and header padding individually.

![Header custom layout](../../../shared/img/dps/dps_6.png)

![Header settings](../../../shared/img/faq/faq_4.png)

## Clickthrough

When **{{ui:themes.tabs.live}} → Live Window Display Settings → {{ui:themes.liveDisplay.clickthrough}}** is enabled, the mouse passes through the DPS window to the game behind it. When you need to interact with the window again, turn it off with a [shortcut](../app/README.md#shortcuts) or the tray menu item **Disable Clickthrough**.

## Examples

- [A transparent, minimal DPS window](./examples/transparent-window.md)
- [Custom header layout and death replay](./examples/header-death.md)
- [Apply the recommended style in one click](./examples/recommended-style.md)