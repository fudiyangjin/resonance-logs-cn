<script lang="ts">
  import { SETTINGS } from "$lib/settings-store";
  import { untrack } from "svelte";
  import { t } from "$lib/i18n/index.svelte";
  import SettingsCard from "$lib/components/page/SettingsCard.svelte";
  import SettingsSelect from "$lib/components/settings/settings-select.svelte";
  import SettingsSlider from "../meter-slider.svelte";
  import SettingsInput from "$lib/components/settings/settings-input.svelte";
  import ExcludedMonsters from "../excluded-monsters.svelte";
  const TRAINING_WINDOW_DEFAULT_SECONDS = 183;
  const TRAINING_WINDOW_MIN_SECONDS = 30;
  const TRAINING_WINDOW_MAX_SECONDS = 600;

  function trainingWindowSecondsFromStore(): number {
    return Math.round(SETTINGS.live.general.state.trainingWindowMs / 1000);
  }

  let trainingWindowDraft = $state(String(trainingWindowSecondsFromStore()));

  $effect(() => {
    const next = String(trainingWindowSecondsFromStore());
    if (untrack(() => trainingWindowDraft) !== next) {
      trainingWindowDraft = next;
    }
  });

  function commitTrainingWindow() {
    const parsed = Number.parseInt(String(trainingWindowDraft).trim(), 10);
    const seconds = Number.isFinite(parsed)
      ? Math.min(
          TRAINING_WINDOW_MAX_SECONDS,
          Math.max(TRAINING_WINDOW_MIN_SECONDS, parsed),
        )
      : TRAINING_WINDOW_DEFAULT_SECONDS;
    SETTINGS.live.general.state.trainingWindowMs = seconds * 1000;
    trainingWindowDraft = String(seconds);
  }

  function onTrainingWindowKeydown(event: KeyboardEvent) {
    if (event.key === "Enter") {
      (event.currentTarget as HTMLInputElement).blur();
    }
  }
</script>

<SettingsCard
  title={t("settings.group.refreshTraining")}
  description={t("dps.config.rulesHint")}
>
  <SettingsInput
    bind:value={trainingWindowDraft}
    type="number"
    min={TRAINING_WINDOW_MIN_SECONDS}
    max={TRAINING_WINDOW_MAX_SECONDS}
    step={1}
    placeholder={String(TRAINING_WINDOW_DEFAULT_SECONDS)}
    label={t("settings.live.trainingWindow")}
    description={t("settings.live.trainingWindowDescription")}
    onblur={commitTrainingWindow}
    onkeydown={onTrainingWindowKeydown}
  />
  <SettingsSelect
    bind:selected={SETTINGS.live.general.state.trainingLockPolicy}
    label={t("settings.live.trainingLockPolicy")}
    description={t("settings.live.trainingLockPolicyDescription")}
    values={[
      {
        label: t("settings.live.trainingLockPolicy.eliteDummies"),
        value: "eliteDummies",
      },
      {
        label: t("settings.live.trainingLockPolicy.firstMonster"),
        value: "firstMonster",
      },
    ]}
  />
</SettingsCard>
<SettingsCard title={t("settings.live.excludedMonsters")}>
  <div>
    <ExcludedMonsters
      ids={SETTINGS.live.general.state.excludedDamageMonsterIds ?? []}
      onchange={(ids) =>
        (SETTINGS.live.general.state.excludedDamageMonsterIds = ids)}
    />
  </div>
</SettingsCard>

<SettingsCard title={t("dps.config.advanced")} collapsible open={false}>
  <SettingsSlider
    field="eventUpdateRateMs"
    bind:value={SETTINGS.live.general.state.eventUpdateRateMs}
    label={t("settings.live.refreshRate")}
    description={t("settings.live.refreshRateDescription")}
    min={50}
    max={2000}
    step={50}
    unit="ms"
  />
</SettingsCard>
