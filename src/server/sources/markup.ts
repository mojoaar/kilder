import { isTag, type ParentNode } from 'domhandler';

export const MAX_DOM_ELEMENTS = 20_000;
export const MAX_DOM_DEPTH = 128;
export const MAX_ELEMENT_CHILDREN = 16_000;

export type MarkupComplexityCode = 'depth' | 'elements' | 'children';

/**
 * Raised when a parsed document exceeds the complexity bounds. Treated as an
 * ordinary parse failure at the scrape/import boundary, never a fatal error.
 */
export class MarkupTooComplexError extends Error {
  constructor(
    public code: MarkupComplexityCode,
    message: string,
  ) {
    super(message);
    this.name = 'MarkupTooComplexError';
  }
}

/**
 * Walks the DOM iteratively (no recursion) and rejects documents whose depth,
 * element count, or per-element child count exceed the limits, before any CSS
 * selector or `.text()` runs on them. The Document root's direct children are
 * bounded by the element-count limit, not the per-element child limit.
 */
export function assertSafeMarkup(root: ParentNode): void {
  const stack: Array<{ node: ParentNode; depth: number }> = [{ node: root, depth: 0 }];
  let elements = 0;

  while (stack.length > 0) {
    const { node, depth } = stack.pop()!;
    const children = node.children ?? [];

    // Bound per-element children (tags only; text/comments are not selectors).
    if (isTag(node)) {
      let elementChildren = 0;
      for (const child of children) {
        if (isTag(child)) elementChildren += 1;
      }
      if (elementChildren > MAX_ELEMENT_CHILDREN) {
        throw new MarkupTooComplexError(
          'children',
          `Element has more than ${MAX_ELEMENT_CHILDREN} element children`,
        );
      }
    }

    for (const child of children) {
      if (!isTag(child)) continue;
      elements += 1;
      if (elements > MAX_DOM_ELEMENTS) {
        throw new MarkupTooComplexError('elements', `Markup has more than ${MAX_DOM_ELEMENTS} elements`);
      }
      const childDepth = depth + 1;
      if (childDepth > MAX_DOM_DEPTH) {
        throw new MarkupTooComplexError('depth', `Markup exceeds maximum depth of ${MAX_DOM_DEPTH}`);
      }
      stack.push({ node: child, depth: childDepth });
    }
  }
}
