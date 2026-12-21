import { rssFeedAdapter } from './rss-adapter';

export const computerworldall = rssFeedAdapter({
  key: 'computerworldall',
  name: 'Computerworld',
  url: 'https://www.computerworld.dk/rss/all',
  homeUrl: 'https://www.computerworld.dk/',
});
