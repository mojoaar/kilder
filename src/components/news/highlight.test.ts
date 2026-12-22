import { describe, expect, it } from 'vitest';
import { highlightParts } from './highlight';

describe('highlightParts', () => {
  it('marks query tokens case-insensitively', () => {
    expect(highlightParts('Danish Climate news', 'climate danish')).toEqual([
      { text: 'Danish', match: true },
      { text: ' ', match: false },
      { text: 'Climate', match: true },
      { text: ' news', match: false },
    ]);
  });

  it('handles regex characters and empty queries safely', () => {
    expect(highlightParts('C++ (beta)', 'c++')).toEqual([
      { text: 'C++', match: true },
      { text: ' (beta)', match: false },
    ]);
    expect(highlightParts('plain', '')).toEqual([{ text: 'plain', match: false }]);
    expect(highlightParts('plain', 'a')).toEqual([{ text: 'plain', match: false }]);
  });
});
