<!--
  Display options the DPS window and the history views share: names and
  power badges, number format, and how bars are scaled. Each settings page
  adds its own extras below.
-->
<script lang="ts">
  import { t } from "$lib/i18n/index.svelte";
  import type { SETTINGS } from "$lib/settings-store";
  import SettingsSelect from "$lib/components/settings/settings-select.svelte";
  import SettingsSwitch from "$lib/components/settings/settings-switch.svelte";
  import ToggleMatrix from "$lib/components/settings/toggle-matrix.svelte";

  type MeterGeneral = Pick<
    typeof SETTINGS.live.general.state,
    | "showYourName"
    | "showOthersName"
    | "showYourAbilityScore"
    | "showOthersAbilityScore"
    | "showYourSeasonStrength"
    | "showOthersSeasonStrength"
    | "showFantasyCastIcons"
    | "relativeToTopDPSPlayer"
    | "relativeToTopDPSSkill"
    | "relativeToTopHealPlayer"
    | "relativeToTopHealSkill"
    | "relativeToTopTankedPlayer"
    | "relativeToTopTankedSkill"
    | "shortenAbilityScore"
    | "shortenDps"
    | "shortenTps"
    | "abbreviationStyle"
    | "abbreviatedDecimalPlaces"
  >;

  let { general = $bindable() }: { general: MeterGeneral } = $props();
</script>

<section class="space-y-1">
  <h3 class="text-muted-foreground px-3 text-xs font-medium">
    {t("settings.group.namesPower")}
  </h3>
  <div class="grid md:grid-cols-2">
    <SettingsSelect
      bind:selected={general.showYourName}
      values={[
        {
          label: t("settings.common.name.option.yourName"),
          value: "Show Your Name",
        },
        {
          label: t("settings.common.name.option.yourClass"),
          value: "Show Your Class",
        },
        {
          label: t("settings.common.name.option.yourNameClass"),
          value: "Show Your Name - Class",
        },
        {
          label: t("settings.common.name.option.yourNameSpec"),
          value: "Show Your Name - Spec",
        },
        {
          label: t("settings.common.name.option.hideYourName"),
          value: "Hide Your Name",
        },
      ]}
      label={t("settings.common.name.your")}
      description={t("settings.common.name.yourDescription")}
    />
    <SettingsSelect
      bind:selected={general.showOthersName}
      values={[
        {
          label: t("settings.common.name.option.othersName"),
          value: "Show Others' Name",
        },
        {
          label: t("settings.common.name.option.othersClass"),
          value: "Show Others' Class",
        },
        {
          label: t("settings.common.name.option.othersNameClass"),
          value: "Show Others' Name - Class",
        },
        {
          label: t("settings.common.name.option.othersNameSpec"),
          value: "Show Others' Name - Spec",
        },
        {
          label: t("settings.common.name.option.hideOthersName"),
          value: "Hide Others' Name",
        },
      ]}
      label={t("settings.common.name.others")}
      description={t("settings.common.name.othersDescription")}
    />
  </div>
  <ToggleMatrix
    columns={[t("settings.matrix.self"), t("settings.matrix.others")]}
    rows={[
      {
        label: t("settings.matrix.abilityScore"),
        cells: [
          {
          checked: general.showYourAbilityScore,
          onchange: (value) => (general.showYourAbilityScore = value),
          label: t("settings.common.ability.your"),
        },
          {
          checked: general.showOthersAbilityScore,
          onchange: (value) => (general.showOthersAbilityScore = value),
          label: t("settings.common.ability.others"),
        },
        ],
      },
      {
        label: t("settings.matrix.seasonStrength"),
        cells: [
          {
          checked: general.showYourSeasonStrength,
          onchange: (value) => (general.showYourSeasonStrength = value),
          label: t("settings.common.seasonStrength.your"),
        },
          {
          checked: general.showOthersSeasonStrength,
          onchange: (value) => (general.showOthersSeasonStrength = value),
          label: t("settings.common.seasonStrength.others"),
        },
        ],
      },
    ]}
  />
  <SettingsSwitch
    bind:checked={general.showFantasyCastIcons}
    label={t("settings.live.fantasyCastIcons")}
    description={t("settings.live.fantasyCastIconsDescription")}
  />
</section>

<section class="space-y-1">
  <h3 class="text-muted-foreground px-3 text-xs font-medium">
    {t("settings.group.numberFormat")}
  </h3>
  <div class="grid md:grid-cols-2">
    <SettingsSwitch
      bind:checked={general.shortenDps}
      label={t("settings.common.shorten.dps")}
      description={t("settings.common.shorten.dpsDescription")}
    />
    <SettingsSwitch
      bind:checked={general.shortenTps}
      label={t("settings.common.shorten.tps")}
      description={t("settings.common.shorten.tpsDescription")}
    />
    <SettingsSwitch
      bind:checked={general.shortenAbilityScore}
      label={t("settings.common.shorten.abilityScore")}
      description={t("settings.common.shorten.abilityScoreDescription")}
    />
  </div>
  <div class="grid md:grid-cols-2">
    <SettingsSelect
      bind:selected={general.abbreviationStyle}
      label={t("settings.common.abbreviationStyle")}
      description={t("settings.common.abbreviationStyleDescription")}
      values={[
        {
          label: t("settings.common.abbreviationStyle.western"),
          value: "western",
        },
        { label: t("settings.common.abbreviationStyle.cn"), value: "cn" },
      ]}
    />
    <SettingsSelect
      bind:selected={general.abbreviatedDecimalPlaces}
      label={t("settings.common.decimalPlaces")}
      description={t("settings.common.decimalPlacesDescription")}
      values={[
        { label: t("settings.common.decimalPlaces.1"), value: 1 },
        { label: t("settings.common.decimalPlaces.2"), value: 2 },
        { label: t("settings.common.decimalPlaces.3"), value: 3 },
        { label: t("settings.common.decimalPlaces.4"), value: 4 },
      ]}
    />
  </div>
</section>

<section class="space-y-1">
  <h3 class="text-muted-foreground px-3 text-xs font-medium">
    {t("settings.group.relativeBars")}
  </h3>
  <ToggleMatrix
    description={t("settings.group.relativeBarsDescription")}
    columns={[t("settings.matrix.player"), t("settings.matrix.skill")]}
    rows={[
      {
        label: t("settings.matrix.dps"),
        cells: [
          {
          checked: general.relativeToTopDPSPlayer,
          onchange: (value) => (general.relativeToTopDPSPlayer = value),
          label: t("settings.common.relative.dpsPlayer"),
        },
          {
          checked: general.relativeToTopDPSSkill,
          onchange: (value) => (general.relativeToTopDPSSkill = value),
          label: t("settings.common.relative.dpsSkill"),
        },
        ],
      },
      {
        label: t("settings.matrix.heal"),
        cells: [
          {
          checked: general.relativeToTopHealPlayer,
          onchange: (value) => (general.relativeToTopHealPlayer = value),
          label: t("settings.common.relative.healPlayer"),
        },
          {
          checked: general.relativeToTopHealSkill,
          onchange: (value) => (general.relativeToTopHealSkill = value),
          label: t("settings.common.relative.healSkill"),
        },
        ],
      },
      {
        label: t("settings.matrix.tanked"),
        cells: [
          {
          checked: general.relativeToTopTankedPlayer,
          onchange: (value) => (general.relativeToTopTankedPlayer = value),
          label: t("settings.common.relative.tankedPlayer"),
        },
          {
          checked: general.relativeToTopTankedSkill,
          onchange: (value) => (general.relativeToTopTankedSkill = value),
          label: t("settings.common.relative.tankedSkill"),
        },
        ],
      },
    ]}
  />
</section>
