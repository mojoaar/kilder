import { rssFeedAdapter } from './rss-adapter';

export const cnbc = rssFeedAdapter({
  key: 'cnbc',
  name: 'CNBC (Technology)',
  url: 'https://www.cnbc.com/id/19854910/device/rss/rss.html',
  homeUrl: 'https://www.cnbc.com/technology/',
});
