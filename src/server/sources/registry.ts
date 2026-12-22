import type { SourceAdapter } from './types';
import { aljazeera } from './adapters/aljazeera';
import { bbc } from './adapters/bbc';
import { bbctopic } from './adapters/bbc-ai';
import { bbceurope } from './adapters/bbceurope';
import { bleepingcve } from './adapters/bleeping-cve';
import { cnn } from './adapters/cnn';
import { dr } from './adapters/dr';
import { drteknologi } from './adapters/dr-teknologi';
import { guardian } from './adapters/guardian';
import { nettavisen } from './adapters/nettavisen';
import { NEWS_SEARCH_ADAPTERS } from './adapters/news-search-sources';
import { RSS_SOURCE_ADAPTERS } from './adapters/rss-sources';
import { tv2 } from './adapters/tv2';
import { tv2ostjylland } from './adapters/tv2ostjylland';
import { uniteai } from './adapters/unite-ai';
import { videnskab } from './adapters/videnskab';

export const ADAPTERS: SourceAdapter[] = [
  aljazeera,
  bbc,
  bbctopic,
  bbceurope,
  bleepingcve,
  cnn,
  dr,
  drteknologi,
  guardian,
  nettavisen,
  tv2,
  tv2ostjylland,
  uniteai,
  videnskab,
  ...RSS_SOURCE_ADAPTERS,
  ...NEWS_SEARCH_ADAPTERS,
].sort((a, b) => a.key.localeCompare(b.key));

const byKey = new Map(ADAPTERS.map((adapter) => [adapter.key, adapter]));

export function getAdapter(key: string): SourceAdapter | undefined {
  return byKey.get(key);
}
