import type { SourceAdapter } from './types';
import { aljazeera } from './adapters/aljazeera';
import { apnews } from './adapters/apnews';
import { apdenmark } from './adapters/apnews-denmark';
import { apworld } from './adapters/apnews-world';
import { bbc } from './adapters/bbc';
import { cnn } from './adapters/cnn';
import { dr } from './adapters/dr';
import { guardian } from './adapters/guardian';
import { reuters } from './adapters/reuters';
import { tv2 } from './adapters/tv2';
import { tv2ostjylland } from './adapters/tv2ostjylland';

export const ADAPTERS: SourceAdapter[] = [
  aljazeera,
  apdenmark,
  apnews,
  apworld,
  bbc,
  cnn,
  dr,
  guardian,
  reuters,
  tv2,
  tv2ostjylland,
];

export function getAdapter(key: string): SourceAdapter | undefined {
  return ADAPTERS.find((adapter) => adapter.key === key);
}

export type { RawItem, SourceAdapter } from './types';
