import { rssFeedAdapter } from './rss-adapter';

export const thnvuln = rssFeedAdapter({
  key: 'thnvuln',
  name: 'The Hacker News (Vulnerability)',
  url: 'https://thehackernews.com/feeds/posts/default/-/Vulnerability?alt=rss',
  homeUrl: 'https://thehackernews.com/search/label/Vulnerability',
});
