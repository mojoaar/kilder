import { rssFeedAdapter } from './rss-adapter';

export const nrk = rssFeedAdapter({
  key: 'nrk',
  name: 'NRK',
  url: 'https://www.nrk.no/toppsaker.rss',
  homeUrl: 'https://www.nrk.no/nyheter/',
});
