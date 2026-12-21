import { rssFeedAdapter } from './rss-adapter';

export const radar = rssFeedAdapter({
  key: 'radar',
  name: 'Radar',
  url: 'https://radar.dk/rss',
  homeUrl: 'https://radar.dk/nyheder',
});
