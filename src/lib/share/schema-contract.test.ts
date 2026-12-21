/**
 * @file The compile-time contract between what the app stores and what an
 * import reads (`npm run check` checks it): every profile the app can store,
 * as JSON keeps it, passes its schema, and the schema knows every field, so
 * none is dropped on the way in. A field whose absence means "use the
 * default" must be optional in its type; the schema then has to follow.
 */
import type * as v from "valibot";
import { expectTypeOf, test } from "vitest";
import {
  liveProfileSchema,
  monsterProfileSchema,
  skillProfileSchema,
  type LoadoutExport,
} from "$lib/loadout-import";
import type { SkillDamageProfile } from "$lib/skill-damage-settings";
import type {
  LiveMeterProfile,
  MonsterMonitorProfile,
  SkillMonitorProfile,
} from "$lib/settings-store";

/** What JSON keeps of `T`: it never stores `undefined`. */
type JsonStored<T> = T extends readonly (infer U)[]
  ? JsonStored<U>[]
  : T extends object
    ? { [K in keyof T]: JsonStored<Exclude<T[K], undefined>> }
    : T;

type Stored<T> = JsonStored<Omit<T, "id">>;
type Input<S extends v.GenericSchema> = v.InferInput<S>;

test("portable profiles keep the full legacy JSON contract", () => {
  expectTypeOf<JsonStored<LoadoutExport["skillProfile"]>>().toEqualTypeOf<
    Stored<SkillMonitorProfile>
  >();
  expectTypeOf<JsonStored<LoadoutExport["monsterProfile"]>>().toEqualTypeOf<
    Stored<MonsterMonitorProfile>
  >();
  expectTypeOf<JsonStored<LoadoutExport["liveProfile"]>>().toEqualTypeOf<
    Stored<LiveMeterProfile>
  >();
  expectTypeOf<
    JsonStored<NonNullable<LoadoutExport["damageProfile"]>>
  >().toEqualTypeOf<Stored<SkillDamageProfile>>();
});

test("profile schemas read every profile the app can store", () => {
  expectTypeOf<Stored<SkillMonitorProfile>>().toExtend<
    Input<typeof skillProfileSchema>
  >();
  expectTypeOf<Stored<MonsterMonitorProfile>>().toExtend<
    Input<typeof monsterProfileSchema>
  >();
  expectTypeOf<Stored<LiveMeterProfile>>().toExtend<
    Input<typeof liveProfileSchema>
  >();
});

test("profile schemas know every stored field", () => {
  expectTypeOf<
    Exclude<
      keyof Stored<SkillMonitorProfile>,
      keyof Input<typeof skillProfileSchema>
    >
  >().toEqualTypeOf<never>();
  expectTypeOf<
    Exclude<
      keyof Stored<MonsterMonitorProfile>,
      keyof Input<typeof monsterProfileSchema>
    >
  >().toEqualTypeOf<never>();
  expectTypeOf<
    Exclude<
      keyof Stored<LiveMeterProfile>,
      keyof Input<typeof liveProfileSchema>
    >
  >().toEqualTypeOf<never>();
});
