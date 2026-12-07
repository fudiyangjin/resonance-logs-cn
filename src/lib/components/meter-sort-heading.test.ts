import { render } from "svelte/server";
import { expect, it } from "vitest";
import SortHeading from "./meter-sort-heading.svelte";

it.each(["ascending", "descending", "none"] as const)(
  "keeps the column label separate from the %s sort indicator",
  (direction) => {
    const { body } = render(SortHeading, {
      props: { label: "队伍 DPS", direction, onsort: () => {}, size: 17 },
    });
    expect(body).toContain(`aria-sort="${direction}"`);
    expect(body).toMatch(/font-size:\s*17px/);
    const button = body.match(/<button\b[^>]*>([\s\S]*?)<\/button>/)![1]!;
    expect(button.replace(/<[^>]*>/g, "").trim()).toBe("队伍 DPS");
    if (direction === "none") expect(button).not.toContain("<svg");
    else expect(button).toMatch(/<svg\b[^>]*aria-hidden="true"/);
  },
);
