/**
 * @file What bptimer.cn offers: whether it runs the public market
 * (`MARKET_PUBLIC`) and where its blobs are served (screenshots, clips).
 * Until it answers, the app offers share codes only: no "Discover" tab and
 * no "make public" switch.
 */
import { commands } from "$lib/bindings";

let open = $state(false);
let blobBase = $state("");
let loading: Promise<void> | null = null;

export function marketPublic(): boolean {
  return open;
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
