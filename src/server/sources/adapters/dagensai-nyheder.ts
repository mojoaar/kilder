import { rssFeedAdapter } from './rss-adapter';

export const dagensainyheder = rssFeedAdapter({
  key: 'dagensainyheder',
  name: 'DagensAI (Nyheder)',
  url: 'https://dagensai.dk/nyheder/feed/',
  homeUrl: 'https://dagensai.dk/nyheder/',
});
