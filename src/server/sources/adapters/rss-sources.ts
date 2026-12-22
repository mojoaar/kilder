import type { SourceAdapter } from '../types';
import { rssFeedAdapter, type RssAdapterOptions } from './rss-adapter';

export const RSS_SOURCE_CONFIGS: readonly RssAdapterOptions[] = [
  {
    key: 'ainews',
    name: 'AiNews.dk',
    url: 'https://ainews.dk/feed.xml',
    homeUrl: 'https://ainews.dk/seneste/',
  },
  {
    key: 'arsai',
    name: 'Ars Technica (AI)',
    url: 'https://arstechnica.com/ai/feed/',
    homeUrl: 'https://arstechnica.com/ai/',
  },
  {
    key: 'arssecurity',
    name: 'Ars Technica (Security)',
    url: 'https://arstechnica.com/security/feed/',
    homeUrl: 'https://arstechnica.com/security/',
  },
  {
    key: 'arstechnica',
    name: 'Ars Technica',
    url: 'https://arstechnica.com/feed/',
    homeUrl: 'https://arstechnica.com/',
  },
  {
    key: 'avisen',
    name: 'Avisen.dk',
    url: 'https://www.avisen.dk/rss.aspx',
    homeUrl: 'https://www.avisen.dk/',
  },
  {
    key: 'cnbc',
    name: 'CNBC (Technology)',
    url: 'https://www.cnbc.com/id/19854910/device/rss/rss.html',
    homeUrl: 'https://www.cnbc.com/technology/',
  },
  {
    key: 'computerworld',
    name: 'Computerworld (Teknologi)',
    url: 'https://www.computerworld.dk/rss/sektion/teknologi',
    homeUrl: 'https://www.computerworld.dk/sektion/teknologi',
  },
  {
    key: 'computerworldall',
    name: 'Computerworld',
    url: 'https://www.computerworld.dk/rss/all',
    homeUrl: 'https://www.computerworld.dk/',
  },
  {
    key: 'csattack',
    name: 'Cybersecurity News (Cyber Attack)',
    url: 'https://cybersecuritynews.com/category/cyber-attack/feed/',
    homeUrl: 'https://cybersecuritynews.com/category/cyber-attack/',
  },
  {
    key: 'csbreaches',
    name: 'Cybersecurity News (Data Breaches)',
    url: 'https://cybersecuritynews.com/category/data-breaches/feed/',
    homeUrl: 'https://cybersecuritynews.com/category/data-breaches/',
  },
  {
    key: 'csnews',
    name: 'Cybersecurity News',
    url: 'https://cybersecuritynews.com/feed/',
    homeUrl: 'https://cybersecuritynews.com/',
  },
  {
    key: 'csthreats',
    name: 'Cybersecurity News (Threats)',
    url: 'https://cybersecuritynews.com/category/threats/feed/',
    homeUrl: 'https://cybersecuritynews.com/category/threats/',
  },
  {
    key: 'csvuln',
    name: 'Cybersecurity News (Vulnerability)',
    url: 'https://cybersecuritynews.com/category/vulnerability/feed/',
    homeUrl: 'https://cybersecuritynews.com/category/vulnerability/',
  },
  {
    key: 'dagensaidanmark',
    name: 'DagensAI (Danmark)',
    url: 'https://dagensai.dk/danmark/feed/',
    homeUrl: 'https://dagensai.dk/danmark/',
  },
  {
    key: 'dagensainyheder',
    name: 'DagensAI (Nyheder)',
    url: 'https://dagensai.dk/nyheder/feed/',
    homeUrl: 'https://dagensai.dk/nyheder/',
  },
  {
    key: 'nrk',
    name: 'NRK',
    url: 'https://www.nrk.no/toppsaker.rss',
    homeUrl: 'https://www.nrk.no/nyheter/',
  },
  {
    key: 'radar',
    name: 'Radar',
    url: 'https://radar.dk/rss',
    homeUrl: 'https://radar.dk/nyheder',
  },
  {
    key: 'svt',
    name: 'SVT',
    url: 'https://www.svt.se/rss.xml',
    homeUrl: 'https://www.svt.se/',
  },
  {
    key: 'techcrunch',
    name: 'TechCrunch (Latest)',
    url: 'https://techcrunch.com/feed/',
    homeUrl: 'https://techcrunch.com/latest/',
  },
  {
    key: 'techcrunchai',
    name: 'TechCrunch (AI)',
    url: 'https://techcrunch.com/category/artificial-intelligence/feed/',
    homeUrl: 'https://techcrunch.com/category/artificial-intelligence/',
  },
  {
    key: 'thn',
    name: 'The Hacker News',
    url: 'https://thehackernews.com/feeds/posts/default?alt=rss',
    homeUrl: 'https://thehackernews.com/',
  },
  {
    key: 'thnattack',
    name: 'The Hacker News (Cyber Attack)',
    url: 'https://thehackernews.com/feeds/posts/default/-/Cyber%20Attack?alt=rss',
    homeUrl: 'https://thehackernews.com/search/label/Cyber%20Attack',
  },
  {
    key: 'thnthreat',
    name: 'The Hacker News (Threat Intelligence)',
    url: 'https://thehackernews.com/feeds/posts/default/-/Threat%20Intelligence?alt=rss',
    homeUrl: 'https://thehackernews.com/search/label/Threat%20Intelligence',
  },
  {
    key: 'thnvuln',
    name: 'The Hacker News (Vulnerability)',
    url: 'https://thehackernews.com/feeds/posts/default/-/Vulnerability?alt=rss',
    homeUrl: 'https://thehackernews.com/search/label/Vulnerability',
  },
  {
    key: 'tv2no',
    name: 'TV2 (Norway)',
    url: 'https://www.tv2.no/rss/nyheter',
    homeUrl: 'https://www.tv2.no/nyheter',
  },
  {
    key: 'wired',
    name: 'Wired',
    url: 'https://www.wired.com/feed/rss',
    homeUrl: 'https://www.wired.com/',
  },
  {
    key: 'wiredsecurity',
    name: 'Wired (Security)',
    url: 'https://www.wired.com/feed/category/security/latest/rss',
    homeUrl: 'https://www.wired.com/category/security/',
  },
];

export const RSS_SOURCE_ADAPTERS: SourceAdapter[] = RSS_SOURCE_CONFIGS.map((cfg) => rssFeedAdapter(cfg));
