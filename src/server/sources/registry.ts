import type { SourceAdapter } from './types';
import { aftonbladet } from './adapters/aftonbladet';
import { ainews } from './adapters/ainews';
import { aljazeera } from './adapters/aljazeera';
import { arsai } from './adapters/ars-ai';
import { arssecurity } from './adapters/ars-security';
import { arstechnica } from './adapters/arstechnica';
import { apnews } from './adapters/apnews';
import { apai } from './adapters/apnews-ai';
import { apdenmark } from './adapters/apnews-denmark';
import { apworld } from './adapters/apnews-world';
import { apus } from './adapters/apnews-us';
import { avisen } from './adapters/avisen';
import { bbc } from './adapters/bbc';
import { bleepingcve } from './adapters/bleeping-cve';
import { bbceurope } from './adapters/bbceurope';
import { bbctopic } from './adapters/bbc-ai';
import { nettavisen } from './adapters/nettavisen';
import { nrk } from './adapters/nrk';
import { cnbc } from './adapters/cnbc';
import { computerworld } from './adapters/computerworld';
import { computerworldall } from './adapters/computerworld-all';
import { cnn } from './adapters/cnn';
import { dr } from './adapters/dr';
import { drteknologi } from './adapters/dr-teknologi';
import { csattack } from './adapters/cs-attack';
import { dagensaidanmark } from './adapters/dagensai-danmark';
import { dagensainyheder } from './adapters/dagensai-nyheder';
import { csbreaches } from './adapters/cs-breaches';
import { csnews } from './adapters/cs-news';
import { csthreats } from './adapters/cs-threats';
import { csvuln } from './adapters/cs-vuln';
import { guardian } from './adapters/guardian';
import { radar } from './adapters/radar';
import { reuters } from './adapters/reuters';
import { reuterstech } from './adapters/reuters-technology';
import { reutersuk } from './adapters/reuters-uk';
import { reutersworld } from './adapters/reuters-world';
import { reutersai } from './adapters/reuters-ai';
import { reutersworldeurope } from './adapters/reuters-world-europe';
import { svt } from './adapters/svt';
import { techcrunch } from './adapters/techcrunch';
import { techcrunchai } from './adapters/techcrunch-ai';
import { tv2 } from './adapters/tv2';
import { tv2no } from './adapters/tv2no';
import { thn } from './adapters/thn';
import { thnattack } from './adapters/thn-attack';
import { thnthreat } from './adapters/thn-threat';
import { thnvuln } from './adapters/thn-vuln';
import { tv2ostjylland } from './adapters/tv2ostjylland';
import { uniteai } from './adapters/unite-ai';
import { wired } from './adapters/wired';
import { videnskab } from './adapters/videnskab';
import { wiredsecurity } from './adapters/wired-security';

export const ADAPTERS: SourceAdapter[] = [
  aftonbladet,
  ainews,
  aljazeera,
  apai,
  apdenmark,
  apnews,
  apus,
  apworld,
  arsai,
  arssecurity,
  arstechnica,
  avisen,
  bbc,
  bbceurope,
  bbctopic,
  bleepingcve,
  cnbc,
  cnn,
  computerworld,
  computerworldall,
  csattack,
  csbreaches,
  csnews,
  csthreats,
  csvuln,
  dagensaidanmark,
  dagensainyheder,
  dr,
  drteknologi,
  guardian,
  nettavisen,
  nrk,
  radar,
  reuters,
  reutersai,
  reuterstech,
  reutersuk,
  reutersworld,
  reutersworldeurope,
  svt,
  techcrunch,
  techcrunchai,
  thn,
  thnattack,
  thnthreat,
  thnvuln,
  tv2,
  tv2no,
  tv2ostjylland,
  uniteai,
  videnskab,
  wired,
  wiredsecurity,
];

export function getAdapter(key: string): SourceAdapter | undefined {
  return ADAPTERS.find((adapter) => adapter.key === key);
}

export type { RawItem, SourceAdapter } from './types';
