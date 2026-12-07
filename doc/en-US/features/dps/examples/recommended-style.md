# Apply the recommended style in one click

Related page: [Themes & Appearance](../themes.md)

**Scenario**: After many tweaks, your DPS window's colors, columns and header have become a mess. You want the complete style the developer recommends and then fine-tune from there; the game overlay panels should get one matching color scheme too.

## Step 1: Apply the recommended style

1. Open **{{ui:routes.tools.dps}} → {{ui:routes.dps.settings}} → {{ui:dps.config.appearance}}**.
2. Under **{{ui:themes.presets.reference.title}}**, preview the player and skill tables, then choose **{{ui:dps.config.applyRecommended}}** and confirm.
3. Color presets change colors only. Size presets change dimensions only. Recommended appearance updates colors, table styling and the header layout. It preserves statistical columns, name and number formats, history preferences, excluded targets, dummy settings and challenge rules.

> [!NOTE]
> The recommended style is written into the current loadout's DPS settings profile. If several loadouts share that profile, the confirmation lists them and they all change together.

## Result

The live window uses the recommended colors and layout. Its statistical columns and your main window review settings stay unchanged.

![DPS window after applying the recommended style](../../../../shared/img/changelog/v0.2.6_2.en-US.png)

## Step 2: Fine-tune

Starting from the recommended style, adjust opacity, font size and so on in **{{ui:dps.config.appearance}}** and **{{ui:dps.config.live}}**, or add and remove columns in [Display Settings](../settings.md). To go back to the recommended style, just apply it again.

## Step 3 (optional): One color scheme for the game overlay

**{{ui:hudScheme.open}}** at the top of the **{{ui:routes.tools.skillMonitor}}** and **{{ui:routes.tools.monsterMonitor}}** pages applies one color scheme ({{ui:hudScheme.scheme.vivid.name}}, {{ui:hudScheme.scheme.contrast.name}}, {{ui:hudScheme.scheme.ice.name}}, {{ui:hudScheme.scheme.amber.name}}, {{ui:hudScheme.scheme.jade.name}}, {{ui:hudScheme.scheme.violet.name}}, {{ui:hudScheme.scheme.muted.name}}) to the current loadout's game overlay panels. Only the colors of names, values, progress bars and the bar background change; font sizes, spacing and backgrounds stay. Semantic colors such as HP, stun and Boss warnings keep their hue in every scheme. "{{ui:hudScheme.scheme.contrast.name}}" puts deep fills and white text on a dark bar background, readable even over bright scenes; switching to another scheme brings the light bar background back.

> [!TIP]
> On a fresh install, the DPS window already uses the recommended style and the game overlay uses the "{{ui:hudScheme.scheme.vivid.name}}" scheme.
