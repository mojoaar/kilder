import { googleNewsScraper } from './google-news';

export const apnews = googleNewsScraper({
  key: 'apnews',
  name: 'AP News',
  site: 'apnews.com',
  sourceSuffix: 'AP News',
  hl: 'en-US',
  gl: 'US',
  ceid: 'US:en',
});
