/**
 * @file What bptimer.cn offers: whether it runs the public market
 * (`MARKET_PUBLIC`) and where its blobs are served (screenshots, clips).
 * Until it answers, the app offers share codes only ("make public" stays
 * hidden); the market page still shows "Discover" unless the server said the
 * market is closed, so its first page loads alongside this question.
 */
import { commands } from "$lib/bindings";

/** `null` until the server answered. */
let open = $state<boolean | null>(null);
let blobBase = $state("");
let loading: Promise<void> | null = null;

/** The server said the public market is open. */
export function marketPublic(): boolean {
  return open === true;
}

/** The server said the public market is closed. */
export function marketClosed(): boolean {
  return open === false;
}

/** Prefix of a blob's address; empty until the server answered. */
export function marketBlobBase(): string {
  return blobBase;
}

/** Asks the server once per session; `force` asks again (page refresh). */
export function loadMarketInfo(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = commands
    .marketInfo()
    .then((result) => {
      if (result.status === "ok") {
        open = result.data.public;
        blobBase = result.data.blobBase;
      }
    })
    .catch(() => {});
  return loading;
}
