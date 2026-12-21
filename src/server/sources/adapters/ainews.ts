import { rssFeedAdapter } from './rss-adapter';

export const ainews = rssFeedAdapter({
  key: 'ainews',
  name: 'AiNews.dk',
  url: 'https://ainews.dk/feed.xml',
  homeUrl: 'https://ainews.dk/seneste/',
});
