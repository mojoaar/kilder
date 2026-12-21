import { rssFeedAdapter } from './rss-adapter';

export const svt = rssFeedAdapter({
  key: 'svt',
  name: 'SVT',
  url: 'https://www.svt.se/rss.xml',
  homeUrl: 'https://www.svt.se/',
});
