import { SITE } from "../site";

/**
 * IndexNow: tells Bing (whose index ChatGPT search and Copilot answer from), Yandex and the other IndexNow
 * engines that pages changed, instead of waiting for their crawlers. The key is public by design: the file
 * public/<key>.txt holding it proves this host chose it. No environment variable needed.
 */
export const INDEXNOW_KEY = "7ea2e00a55d61f00e52b21c34aab2ef8";

/** Submit absolute URLs on this site. Never throws: a failed ping only means the crawlers find the change later. */
export async function submitIndexNow(urls: string[]) {
  const list = [...new Set(urls)];
  if (list.length === 0) return { ok: true, status: 0 };
  try {
    const res = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(SITE.url).host, key: INDEXNOW_KEY, keyLocation: `${SITE.url}/${INDEXNOW_KEY}.txt`, urlList: list }),
      signal: AbortSignal.timeout(10_000),
    });
    // 200 = accepted, 202 = accepted while the key is checked.
    if (res.status !== 200 && res.status !== 202) console.warn(`IndexNow answered ${res.status} for ${list.length} URLs`);
    return { ok: res.status === 200 || res.status === 202, status: res.status };
  } catch (e) {
    console.warn("IndexNow ping failed", e);
    return { ok: false, status: 0 };
  }
}

/** Site paths that changed, from a staff action. Production only: previews and dev must not announce URLs. */
export async function pingIndexNow(paths: string[]) {
  if (process.env.VERCEL_ENV !== "production") return;
  await submitIndexNow(paths.map((p) => `${SITE.url}${p}`));
}
