export interface RawItem {
  title: string;
  url: string;
  section?: string | null;
  publishedAt?: Date | string | null;
  teaser?: string | null;
  imageUrl?: string | null;
}

export interface SourceAdapter {
  key: string;
  name: string;
  url: string;
  /** Public page shown to users when the scraped feed lives on another host. */
  homeUrl?: string;
  parse(html: string): RawItem[];
}
