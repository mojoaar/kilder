import { googleNewsScraper } from './google-news';

export const guardian = googleNewsScraper({
  key: 'guardian',
  name: 'The Guardian',
  site: 'theguardian.com',
  sourceSuffix: 'The Guardian',
  hl: 'en-GB',
  gl: 'GB',
  ceid: 'GB:en',
});
