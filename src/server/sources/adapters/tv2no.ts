import { rssFeedAdapter } from './rss-adapter';

export const tv2no = rssFeedAdapter({
  key: 'tv2no',
  name: 'TV2 (Norway)',
  url: 'https://www.tv2.no/rss/nyheter',
  homeUrl: 'https://www.tv2.no/nyheter',
});
