import { dr } from './dr';
import type { SourceAdapter } from '../types';

/** DR's technology section uses the same article links as the main news listing. */
export const drteknologi: SourceAdapter = {
  ...dr,
  key: 'drteknologi',
  name: 'DR (Teknologi)',
  url: 'https://www.dr.dk/nyheder/viden/teknologi',
  parse(html: string) {
    return dr.parse(html).filter((item) => String(item.url).includes('/teknologi/'));
  },
};
