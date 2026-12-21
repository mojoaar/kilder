import { rssFeedAdapter } from './rss-adapter';

export const avisen = rssFeedAdapter({
  key: 'avisen',
  name: 'Avisen.dk',
  url: 'https://www.avisen.dk/rss.aspx',
  homeUrl: 'https://www.avisen.dk/',
});
