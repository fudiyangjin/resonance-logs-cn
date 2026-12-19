// Run in a fresh Node process with --conditions=browser. This executes the real
// Svelte client effects without adding a DOM emulation dependency to the app.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compileModule } from "svelte/compiler";
import ts from "typescript";
import { flushSync as flush_sync } from "svelte";

const data = (code) =>
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const mock = (exports) => data(exports);
async function moduleAt(path, imports) {
  let code = ts.transpileModule(
    readFileSync(new URL(path, import.meta.url), "utf8"),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    },
  ).outputText;
  if (path.includes(".svelte."))
    code = compileModule(code, { filename: path, generate: "client" }).js.code;
  code = code.replace(/from (["'])([^"']+)\1/g, (_, quote, name) => {
    const url =
      imports[name] ??
      (name.startsWith("svelte") ? import.meta.resolve(name) : null);
    assert.ok(url, `missing test dependency: ${name}`);
    return `from ${JSON.stringify(url)}`;
  });
  return data(code);
}
// Exercise the public client runes instead of importing internal runtime APIs.
const runes = compileModule(
  "export function root(fn) { return $effect.root(fn); } export function state(value) { const data = $state(value); return data; }",
  { filename: "fixture.svelte.js", generate: "client" },
).js.code;
const { root: effect_root, state: proxy } = await import(
  data(
    runes.replace(
      /from (["'])([^"']+)\1/g,
      (_, quote, name) => "from " + JSON.stringify(import.meta.resolve(name)),
    ),
  )
);
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
const phrase = (name, text = name) => ({
  id: name,
  name,
  text,
  language: "zhCn",
  activeAssetId: null,
  updatedAtMs: 1,
});
const status = (phrases = []) => ({
  model: { kind: "missing" },
  fineTunedVoice: { kind: "missing" },
  catalog: {
    phrases,
    profiles: [],
    assets: [],
    httpProviders: [],
    schemaVersion: 1,
  },
  operation: { kind: "idle" },
});
const settings = proxy({
  voice: {
    state: {
      enabled: true,
      volume: 1,
      queuePolicy: "dropLowPriority",
      rules: [],
      selectedProfileId: null,
      selectedHttpProviderId: null,
    },
  },
});
const demands = proxy({ requests: [phrase("a"), phrase("b")] });
const upserts = [];
const snapshots = [];
let catalog = status();
const initial = deferred();
let getStatus = () => initial.promise;
let upsert = async (name, text, language) => {
  upserts.push(name);
  const p = { ...phrase(name, text), language };
  catalog.catalog.phrases.push(p);
  return { status: "ok", data: p };
};
globalThis.voiceTest = {
  settings,
  demands,
  snapshots,
  commands: {
    voiceGetStatus: (...args) => getStatus(...args),
    voiceUpsertPhrase: (...args) => upsert(...args),
  },
};
const bindings = mock("export const commands = globalThis.voiceTest.commands;");
const settingsModule = mock(`
  export const SETTINGS = globalThis.voiceTest.settings;
  export const ensureBuffVoiceConfigs = x => x;
  export const ensureDbmAliases = x => x ?? {};
  export const ensureDbmVoiceConfigs = x => x;
  export const resolveVoicePriority = x => x;
`);
const cloudSpeech = await moduleAt("./bptimer-speech.ts", {
  "./bptimer-labels": mock("export const spokenGameName=(k,i,l,name)=>name;"),
  "./phrase-key": await moduleAt("./phrase-key.ts", {
    "./tier-ranges": await moduleAt("./tier-ranges.ts", {}),
  }),
});
const storeUrl = await moduleAt("../stores/voice-store.svelte.ts", {
  "@tauri-apps/api/event": mock("export const listen=async()=>{};"),
  "$lib/voice/bptimer-speech": cloudSpeech,
  "$lib/voice/bptimer-queue": await moduleAt("./bptimer-queue.ts", {}),
  "$lib/api": mock(
    "export const onVoiceGenerationProgress = async () => {}; export const onVoiceModelDownloadProgress = async () => {};",
  ),
  "$lib/bindings": bindings,
  "$lib/i18n/index.svelte": mock(
    "export const t = x => x; export const getLocale = () => 'zh-CN';",
  ),
  "$lib/settings-store": settingsModule,
  "$lib/voice/generation-source": await moduleAt("./generation-source.ts", {
    "$lib/i18n/locales": await moduleAt("../i18n/locales.ts", {}),
  }),
});
const store = await import(storeUrl);
const syncUrl = await moduleAt("./sync.svelte.ts", {
  "$lib/bindings": bindings,
  "$lib/settings-store": settingsModule,
  "$lib/config/dbm-table": mock(
    "export const lookupDbmDefaultName = () => undefined;",
  ),
  "$lib/monster-monitor-profile.svelte.js": mock(
    "export const updateMonsterMonitor = () => {};",
  ),
  "$lib/runtime-monitor-sync": mock(
    "export async function saveAndApplyVoiceRuntimeSnapshot(s) { globalThis.voiceTest.snapshots.push(s); }",
  ),
  "$lib/skill-monitor-profile.svelte.js": mock(
    "export const activeProfile = () => null; export const updateActiveProfile = () => {};",
  ),
  "$lib/stores/voice-store.svelte": storeUrl,
  "./phrase-key": mock('export const voiceLanguageForLocale = () => "zhCn";'),
  "./phrase-resolver": await moduleAt("./phrase-resolver.ts", {}),
  "./snapshot-sync": await moduleAt("./snapshot-sync.ts", {}),
  "./compile": mock(`
    export const collectBindings = v => v;
    export const phraseRequests = b => b;
    export const compileVoiceRules = (b, index) => b.flatMap(r => index[r.name] ? [{ id: r.name, phraseId: index[r.name].phraseId }] : []);
  `),
  "./countdown": mock(
    "export const countdownPhraseRequests = () => []; export const countdownPhraseIds = () => [];",
  ),
  "./gc": mock(
    "export const collectVoicePhraseRefs = () => ({ names: new Set(), phraseIds: new Set() }); export const silentOrphanPhrases = () => [];",
  ),
  "./subject-types": mock(
    "export const mergeVoiceConfigPatch = (a, b) => ({ ...a, ...b });",
  ),
  "./view": mock(
    "export const buildVoiceBindingView = () => globalThis.voiceTest.demands.requests; export const buildVoiceGcViews = () => [];",
  ),
});
const sync = await import(syncUrl);
async function settle() {
  for (let i = 0; i < 30; i++) {
    await Promise.resolve();
    flush_sync();
  }
}

const destroy = effect_root(() => {
  sync.startVoiceRuntimeSync();
});
flush_sync();
await settle();
assert.deepEqual(
  upserts,
  [],
  "automatic upsert waits for catalog initialization",
);
const preview = sync.upsertManagedPhrase("a", "a", "zhCn");
getStatus = async () => ({ status: "ok", data: structuredClone(catalog) });
initial.resolve({ status: "ok", data: status() });
await settle();
assert.equal(await preview, "a");
assert.deepEqual(
  upserts,
  ["a", "b"],
  "real client effect creates each phrase once and shares preview",
);
assert.deepEqual(Object.keys(sync.currentPhraseIndex()), ["a", "b"]);

// A refresh that captured its catalog before a confirmed upsert cannot erase it.
const slow = deferred();
let refreshes = 0;
getStatus = () =>
  ++refreshes === 1
    ? slow.promise
    : Promise.resolve({ status: "ok", data: structuredClone(catalog) });
const stale = store.refreshVoiceStatus(true);
await sync.upsertManagedPhrase("c", "c", "zhCn");
slow.resolve({ status: "ok", data: status([phrase("a"), phrase("b")]) });
await stale;
await settle();
assert.ok(store.VOICE.status.catalog.phrases.some((p) => p.id === "c"));
assert.equal(
  refreshes,
  2,
  "one coalesced reconciliation follows concurrent edits",
);

demands.requests = [];
await settle();
const older = deferred();
const newer = deferred();
let requests = 0;
getStatus = () => (++requests === 1 ? older.promise : newer.promise);
const oldRefresh = store.refreshVoiceStatus(true);
const newRefresh = store.refreshVoiceStatus(true);
newer.resolve({
  status: "ok",
  data: {
    ...status([phrase("newer")]),
    catalog: {
      ...status().catalog,
      phrases: [phrase("newer")],
      profiles: [{ id: "keep" }],
    },
  },
});
settings.voice.state.selectedProfileId = "keep";
await newRefresh;
older.resolve({ status: "ok", data: status() });
await oldRefresh;
assert.equal(
  settings.voice.state.selectedProfileId,
  "keep",
  "stale catalog cannot clear selected profile",
);
assert.ok(store.VOICE.status.catalog.phrases.some((p) => p.id === "newer"));

let rejected = 0;
upsert = async () => {
  rejected++;
  return {
    status: "error",
    error: { code: "validation", message: "invalid phrase", retriable: false },
  };
};
demands.requests = [phrase("bad")];
await settle();
for (let i = 0; i < 5; i++) {
  settings.voice.state.volume = i / 10;
  await settle();
}
assert.equal(rejected, 1, "permanent failures never loop through real effects");
assert.equal(store.VOICE.phraseError, "invalid phrase");
destroy();
await settle();
// Cloud results are merged one at a time. Progress and dispatch outlive the UI.
catalog = status([phrase("a"), phrase("b"), phrase("c"), phrase("recorded")]);
catalog.catalog.phrases[3].activeAssetId = "recorded";
catalog.catalog.assets.push({
  id: "recorded",
  phraseId: "recorded",
  durationSec: 1,
  source: { kind: "imported" },
});
let reconciles = 0;
getStatus = async () => {
  reconciles++;
  return { status: "ok", data: structuredClone(catalog) };
};
settings.voice.state.enabled = false;
settings.voice.state.selectedSource = "http";
settings.voice.state.selectedHttpProviderId = "bptimer-preset";
await store.refreshVoiceStatus();
const defaultSource = store.savedGenerationSource();
assert.deepEqual(defaultSource, {
  mode: "http",
  providerId: "bptimer-preset",
});
assert.equal(store.generationBlocked(defaultSource), false);
const seen = [];
const first = deferred();
const voices = {
  owner: "test-1",
  presets: [{ language: "zh", revision: "r1" }],
  personal: null,
};
globalThis.voiceTest.commands.voiceBptimerVoices = async () => ({
  status: "ok",
  data: voices,
});
globalThis.voiceTest.commands.voiceBptimerGenerate = async (req) => {
  seen.push(req);
  if (seen.length === 1) await first.promise;
  const p = catalog.catalog.phrases.find((item) => item.id === req.phraseId);
  const asset = {
    id: "clip" + seen.length,
    phraseId: p.id,
    durationSec: 1,
    source: { kind: "http", providerId: req.providerId },
  };
  catalog.catalog.assets = catalog.catalog.assets.filter(
    (a) => a.phraseId !== p.id,
  );
  catalog.catalog.assets.push(asset);
  p.activeAssetId = asset.id;
  return { status: "ok", data: structuredClone({ phrase: p, asset }) };
};
const pending = (id) => ({
  providerId: defaultSource.providerId,
  phraseId: id,
  name: id,
});
const batch = store.generateCloud(
  ["a", "b", "c", "recorded"].map(pending),
  "batch",
);
await settle();
assert.equal(seen.length, 1);
assert.equal(seen[0].providerId, "bptimer-preset");
assert.equal(seen[0].language, "zh");
assert.equal(seen[0].revision, "r1");
assert.equal(settings.voice.state.enabled, false);
store.pauseCloudGeneration(true);
const one = store.generateCloud([pending("c")], "interactive");
first.resolve();
assert.equal((await one).completed, 1);
await settle();
assert.deepEqual(
  seen.map((v) => v.phraseId),
  ["a", "c"],
);
assert.equal(seen[1].priority, "interactive");
assert.equal(sync.currentPhraseIndex().c.hasAudio, true);
assert.equal(store.VOICE.cloudProgress.paused, true);
assert.equal(reconciles, 1);
store.pauseCloudGeneration(false);
assert.equal((await batch).completed, 3);
assert.equal(reconciles, 2);
assert.equal(seen.length, 3);
assert.equal(store.VOICE.operation.kind, "idle");
assert.equal(store.VOICE.status.catalog.assets.length, 4);
const regen = await store.generateCloud([pending("b")], "interactive");
assert.equal(regen.completed, 1);
assert.notEqual(seen.at(-1).seed, 42);
assert.equal(store.VOICE.status.catalog.assets.length, 4);
await settle();

// Missing presets must never look like a change of identity or trigger synthesis.
const beforeMissing = seen.length;
voices.presets = [];
const empty = await store.generateCloud([pending("a")], "batch");
assert.equal(empty.error, "voice.cloud.noPresets");
assert.equal(seen.length, beforeMissing);
assert.equal(store.VOICE.cloudProgress.paused, false);

voices.presets = [{ language: "ja", revision: "ja1" }];
voices.personal = { revision: "personal1" };
const mixed = await store.generateCloud(
  [pending("a"), { ...pending("b"), providerId: "bptimer-personal" }],
  "batch",
);
assert.equal(mixed.error, "voice.cloud.presetMissing");
assert.equal(mixed.completed, 1);
assert.equal(mixed.failed, 1);
assert.equal(seen.length, beforeMissing + 1);
assert.equal(seen.at(-1).revision, "personal1");
assert.equal(settings.voice.state.selectedHttpProviderId, "bptimer-preset");

voices.presets = [{ language: "zh", revision: "r1" }];
voices.personal = null;
assert.equal((await store.generateCloud([pending("a")], "batch")).completed, 1);
assert.equal(seen.at(-1).revision, "r1");

// A stale revision is refreshed once and waits for explicit user confirmation.
const generate = globalThis.voiceTest.commands.voiceBptimerGenerate;
let staleAttempts = 0;
globalThis.voiceTest.commands.voiceBptimerGenerate = async (req) => {
  if (staleAttempts++ === 0) {
    voices.presets[0].revision = "r2";
    return {
      status: "error",
      error: { code: "voice_changed", message: "revision changed" },
    };
  }
  return generate(req);
};
const staleBatch = store.generateCloud([pending("a")], "batch");
await settle();
assert.equal(store.VOICE.cloudProgress.paused, true);
assert.equal(store.VOICE.cloudProgress.pending, 1);
store.pauseCloudGeneration(false);
assert.equal((await staleBatch).completed, 1);
assert.equal(seen.at(-1).revision, "r2");
// Display names are editable. Only the same phrase and voice may share work.
catalog.catalog.phrases.push(
  { ...phrase("id-1", "one"), name: "same" },
  { ...phrase("id-2", "two"), name: "same" },
);
await store.refreshVoiceStatus();
const same = (id) => ({ ...pending(id), name: "same" });
const beforeSame = seen.length;
const duplicates = await store.generateCloud(
  [same("id-1"), same("id-2"), same("id-1")],
  "batch",
);
assert.equal(duplicates.completed, 2);
assert.deepEqual(
  seen.slice(beforeSame).map((req) => req.phraseId),
  ["id-1", "id-2"],
);

voices.personal = { revision: "personal1" };
const twoVoices = await store.generateCloud(
  [same("id-1"), { ...same("id-1"), providerId: "bptimer-personal" }],
  "batch",
);
assert.equal(twoVoices.completed, 2);

// A new managed phrase has no ID until its first upsert. A library click
// during generation must join that same job, even after the ID is known.
let managedUpserts = 0;
const managed = {
  ...same("id-1"),
  phraseId: undefined,
  materialize: async () => {
    managedUpserts++;
    return "id-1";
  },
};
const started = deferred();
const release = deferred();
globalThis.voiceTest.commands.voiceBptimerGenerate = async (req) => {
  started.resolve();
  await release.promise;
  return generate(req);
};
const beforeManaged = seen.length;
const autoBatch = store.generateCloud([managed, managed], "batch");
await started.promise;
const repeated = store.generateCloud(
  [same("id-1"), same("id-2")],
  "interactive",
);
release.resolve();
assert.equal((await autoBatch).completed, 1);
assert.equal((await repeated).completed, 2);
assert.equal(managedUpserts, 1);
assert.deepEqual(
  seen.slice(beforeManaged).map((req) => req.phraseId),
  ["id-1", "id-2"],
);

console.log("Svelte client effects and catalog refresh races passed");
