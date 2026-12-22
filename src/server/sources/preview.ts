import { rssFeedAdapter } from './adapters/rss-adapter';
import { assertFetchableUrl, fetchText, resolveFetchableUrl } from './fetch';
import { validateItems } from './validate';

export type FeedPreviewSample = {
  title: string;
  url: string;
  publishedAt: string | null;
};

export type FeedPreviewResult =
  | { ok: true; itemCount: number; sample: FeedPreviewSample[] }
  | { ok: false; error: string };

export type PreviewResult = FeedPreviewResult;

export async function previewFeedUrl(
  url: string,
  fetcher: typeof fetchText = fetchText,
): Promise<FeedPreviewResult> {
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
    if (fetcher === fetchText) {
      await assertFetchableUrl(parsed);
    } else {
      await resolveFetchableUrl(parsed, async () => [{ address: '93.184.216.34', family: 4 }]);
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid feed URL' };
  }

  try {
    const { text, finalUrl } = await fetcher(parsed.toString());
    const effective = new URL(finalUrl || parsed.toString());
    const adapter = rssFeedAdapter({
      key: 'preview',
      name: 'Preview',
      url: effective.toString(),
      homeUrl: effective.origin,
    });
    const validated = validateItems(adapter.parse(text), effective.toString());
    return {
      ok: true,
      itemCount: validated.length,
      sample: validated.slice(0, 3).map((item) => ({
        title: item.title,
        url: item.url,
        publishedAt:
          item.publishedAt instanceof Date ? item.publishedAt.toISOString() : (item.publishedAt ?? null),
      })),
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Feed preview failed' };
  }
}
