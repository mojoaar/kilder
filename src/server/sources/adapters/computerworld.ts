import { rssFeedAdapter } from './rss-adapter';

export const computerworld = rssFeedAdapter({
  key: 'computerworld',
  name: 'Computerworld (Teknologi)',
  url: 'https://www.computerworld.dk/rss/sektion/teknologi',
  homeUrl: 'https://www.computerworld.dk/sektion/teknologi',
});
