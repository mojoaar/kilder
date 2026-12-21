import { bbc } from './bbc';
import type { SourceAdapter } from '../types';

/** BBC's Artificial Intelligence topic uses the same article-card markup as the news listings. */
export const bbctopic = {
  ...bbc,
  key: 'bbctopic',
  name: 'BBC (AI)',
  url: 'https://www.bbc.com/news/topics/ce1qrvleleqt',
} satisfies SourceAdapter;
