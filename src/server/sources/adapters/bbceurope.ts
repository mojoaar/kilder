import { bbc } from './bbc';
import type { SourceAdapter } from '../types';

/** BBC's Europe section uses the same article-card markup as the main news listing. */
export const bbceurope: SourceAdapter = {
  ...bbc,
  key: 'bbceurope',
  name: 'BBC (Europe)',
  url: 'https://www.bbc.com/news/world/europe',
};
