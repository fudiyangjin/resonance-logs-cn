#!/usr/bin/env node
/**
 * Share codes and the public market end to end, without the UI:
 *
 *   window export (vitest)  ->  desktop market client (Rust)  <->  bptimer server  ->  window import (vitest)
 *
 * 1. Builds and starts a real bptimer server (`../bptimer-main/apps/server`, or
 *    `BPTIMER_SERVER_DIR`) on free loopback ports with a temporary DATA_DIR and
 *    the public market on.
 * 2. `src/lib/share/market.e2e.test.ts` (export phase) builds two versions of a
 *    share with the real export pipeline.
 * 3. `src-tauri/src/market/e2e.rs` publishes them with the real market client
 *    (gzip, audio blobs, idempotency), approves the share on the admin listener,
 *    browses, likes, imports and downloads as a second player.
 * 4. The import phase checks the downloads are the exported bundles, imports
 *    one into another loadout and checks the update to version 2.
 *
 * `E2E_DATABASE_URL=mysql://...` also mirrors the server into that MariaDB.
 * `E2E_KEEP=1` keeps the temporary directory (bundles, downloads, server log).
 *
 * Usage: npm run test:e2e:market
 */
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const serverDir = resolve(
  process.env.BPTIMER_SERVER_DIR ?? join(root, "../bptimer-main/apps/server"),
);
const vitest = join(root, "node_modules/vitest/vitest.mjs");
const ADMIN_TOKEN = "market-e2e-admin";
const COMMON_CONTROLS_MANIFEST = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <dependency>
    <dependentAssembly>
      <assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/>
    </dependentAssembly>
  </dependency>
</assembly>
`;

function step(name) {
  const started = Date.now();
  console.log(`\n▶ ${name}`);
  return () =>
    console.log(`✔ ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed (${result.status ?? result.signal})`,
    );
  }
}

/** Builds with cargo and returns the executable of the artifact `pick` selects. */
function cargoExecutable(args, pick, cwd) {
  const result = spawnSync("cargo", [...args, "--message-format=json"], {
    cwd,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (result.status !== 0) throw new Error(`cargo ${args.join(" ")} failed`);
  const artifacts = result.stdout
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line))
    .filter(
      (message) => message.reason === "compiler-artifact" && message.executable,
    );
  const found = artifacts.find(pick);
  if (!found)
    throw new Error(`cargo ${args.join(" ")}: no matching executable`);
  return found.executable;
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

async function waitForHealth(origin, server) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null)
      throw new Error(`the server exited (${server.exitCode})`);
    try {
      const response = await fetch(`${origin}/v1/health`);
      if (response.ok) return;
    } catch {
      // not listening yet
    }
    await new Promise((done) => setTimeout(done, 300));
  }
  throw new Error("the server did not answer /v1/health within 60 s");
}

function vitestPhase(phase, exchange) {
  run(process.execPath, [vitest, "run", "src/lib/share/market.e2e.test.ts"], {
    cwd: root,
    env: { ...process.env, MARKET_E2E_DIR: exchange, MARKET_E2E_PHASE: phase },
  });
}

async function main() {
  if (!existsSync(join(serverDir, "Cargo.toml"))) {
    throw new Error(
      `bptimer server not found at ${serverDir} (set BPTIMER_SERVER_DIR)`,
    );
  }
  const work = mkdtempSync(join(tmpdir(), "rl-market-e2e-"));
  const exchange = join(work, "exchange");
  mkdirSync(exchange);
  let server;
  const stop = () => {
    if (server && server.exitCode === null) server.kill();
  };
  process.on("SIGINT", () => {
    stop();
    process.exit(130);
  });
  try {
    let done = step("build the bptimer server");
    const serverBin = cargoExecutable(
      ["build", "--bin", "bptimer-server"],
      (a) => a.target.name === "bptimer-server",
      serverDir,
    );
    done();

    done = step("build the desktop market client tests");
    const testExe = cargoExecutable(
      ["test", "--lib", "--no-run"],
      (a) => a.profile?.test && /[\\/]src[\\/]lib\.rs$/.test(a.target.src_path),
      join(root, "src-tauri"),
    );
    // The test executable loads comctl32 v6, which only an external manifest provides in debug.
    if (process.platform === "win32") {
      writeFileSync(`${testExe}.manifest`, COMMON_CONTROLS_MANIFEST);
      const now = new Date();
      utimesSync(testExe, now, now);
    }
    done();

    done = step("start the server");
    const [port, adminPort] = [await freePort(), await freePort()];
    const origin = `http://127.0.0.1:${port}`;
    const admin = `http://127.0.0.1:${adminPort}`;
    const log = openSync(join(work, "server.log"), "w");
    server = spawn(serverBin, ["serve"], {
      cwd: work,
      stdio: ["ignore", log, log],
      env: {
        ...process.env,
        BIND_ADDR: `127.0.0.1:${port}`,
        ADMIN_BIND_ADDR: `127.0.0.1:${adminPort}`,
        ADMIN_TOKEN,
        DATA_DIR: join(work, "data"),
        RELEASES_DIR: join(work, "releases"),
        GAME_CONFIG: join(serverDir, "config/game.toml"),
        WEB_DIR: "",
        MARKET: "on",
        MARKET_PUBLIC: "on",
        MARKET_BLOCKLIST: join(work, "blocklist.txt"),
        DATABASE_URL: process.env.E2E_DATABASE_URL ?? "",
        RUST_LOG: "info,sqlx=warn",
      },
    });
    await waitForHealth(origin, server);
    done();

    done = step("window: export two versions of a share");
    vitestPhase("export", exchange);
    done();

    done = step(
      "desktop client <-> server: publish, review, browse, like, import, update",
    );
    run(
      testExe,
      ["market::e2e", "--ignored", "--nocapture", "--test-threads=1"],
      {
        cwd: join(root, "src-tauri"),
        env: {
          ...process.env,
          MARKET_E2E_ORIGIN: origin,
          MARKET_E2E_ADMIN: admin,
          MARKET_E2E_ADMIN_TOKEN: ADMIN_TOKEN,
          MARKET_E2E_DIR: exchange,
        },
      },
    );
    done();

    done = step("window: import the downloads and update to version 2");
    vitestPhase("import", exchange);
    done();

    const health = await (await fetch(`${origin}/v1/health`)).json();
    console.log(
      `\nserver health: ${JSON.stringify(health.market)} database=${JSON.stringify(health.db)}`,
    );
    console.log("\nmarket end to end passed");
  } catch (error) {
    const logFile = join(work, "server.log");
    if (existsSync(logFile)) {
      console.error("\n--- server log (last lines) ---");
      console.error(
        readFileSync(logFile, "utf8").split("\n").slice(-40).join("\n"),
      );
    }
    throw error;
  } finally {
    stop();
    await new Promise((done) => setTimeout(done, 300));
    if (process.env.E2E_KEEP) console.log(`kept ${work}`);
    else rmSync(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`\n✘ ${error.message}`);
  process.exit(1);
});
