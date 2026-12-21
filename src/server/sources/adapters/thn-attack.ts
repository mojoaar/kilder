import { rssFeedAdapter } from './rss-adapter';

export const thnattack = rssFeedAdapter({
  key: 'thnattack',
  name: 'The Hacker News (Cyber Attack)',
  url: 'https://thehackernews.com/feeds/posts/default/-/Cyber%20Attack?alt=rss',
  homeUrl: 'https://thehackernews.com/search/label/Cyber%20Attack',
});
