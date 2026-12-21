import { rssFeedAdapter } from './rss-adapter';

export const dagensaidanmark = rssFeedAdapter({
  key: 'dagensaidanmark',
  name: 'DagensAI (Danmark)',
  url: 'https://dagensai.dk/danmark/feed/',
  homeUrl: 'https://dagensai.dk/danmark/',
});
