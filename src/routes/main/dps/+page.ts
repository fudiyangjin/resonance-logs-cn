import { redirect } from "@sveltejs/kit";

/** The DPS tool opens on its history list. */
export function load() {
  redirect(307, "/main/dps/history");
}
