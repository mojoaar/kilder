import { googleNewsScraper } from './google-news';

export const reuters = googleNewsScraper({
  key: 'reuters',
  name: 'Reuters',
  site: 'reuters.com',
  sourceSuffix: 'Reuters',
  hl: 'en-US',
  gl: 'US',
  ceid: 'US:en',
});
