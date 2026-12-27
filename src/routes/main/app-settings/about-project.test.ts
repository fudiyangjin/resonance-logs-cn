import { render } from "svelte/server";
import { afterEach, expect, it } from "vitest";
import { getLocale, setLocale } from "$lib/i18n/index.svelte";
import AboutProject from "./about-project.svelte";

const initialLocale = getLocale();
afterEach(() => {
  setLocale(initialLocale);
});

it.each([
  ["zh-CN", "BV1z5kozEETg"],
  ["en-US", "BV18qkfz3E5X"],
  ["ja-JP", "BV1QekfzGEbP"],
])("links to the %s intro video and user guide", (locale, videoId) => {
  setLocale(locale);
  const { body } = render(AboutProject);
  expect(body).toContain(`href="https://www.bilibili.com/video/${videoId}/"`);
  expect(body).toContain(`href="https://bptimer.cn/docs/${locale}/"`);
});
