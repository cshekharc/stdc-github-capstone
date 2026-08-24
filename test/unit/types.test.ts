/**
 * Structural-compliance tests for src/types.ts (T-02).
 *
 * These tests verify that all five cross-component types are exported and that
 * TypeScript accepts correctly-shaped objects for each interface. Because the
 * types exist only at compile-time, the primary gate is `npm run build`; these
 * tests serve as runnable documentation that each type's shape is importable
 * and constructable.
 */

import { describe, it, expect } from 'vitest';
import type {
  ExportedFunction,
  DocSection,
  ComparisonResult,
  RollbackEntry,
  PipelineResult,
} from '../../src/types.js';

describe('ExportedFunction', () => {
  it('accepts an added function object', () => {
    const fn: ExportedFunction = {
      name: 'myFn',
      signature: 'export function myFn(x: string): void',
      jsdoc: 'Does something.',
      sourceFilePath: 'src/utils.ts',
      changeType: 'added',
    };
    expect(fn.name).toBe('myFn');
    expect(fn.changeType).toBe('added');
  });

  it('accepts a modified function object', () => {
    const fn: ExportedFunction = {
      name: 'parse',
      signature: 'export function parse(input: string | Buffer): number',
      jsdoc: '',
      sourceFilePath: 'src/parser.ts',
      changeType: 'modified',
    };
    expect(fn.changeType).toBe('modified');
    expect(fn.jsdoc).toBe('');
  });
});

describe('DocSection', () => {
  it('accepts a markdown section with all offset fields', () => {
    const section: DocSection = {
      functionName: 'myFn',
      target: 'markdown',
      markdownFilePath: 'docs/api.md',
      sectionStartOffset: 42,
      sectionEndOffset: 120,
      sectionContent: '## myFn\n\nsome content',
    };
    expect(section.target).toBe('markdown');
    expect(section.sectionStartOffset).toBe(42);
  });

  it('accepts a confluence section with version number', () => {
    const section: DocSection = {
      functionName: 'myFn',
      target: 'confluence',
      confluencePageId: '32833537',
      confluencePageTitle: 'My Page',
      confluenceVersionNumber: 5,
      sectionContent: '<h2>myFn</h2><p>content</p>',
      sectionStartOffset: 0,
      sectionEndOffset: 27,
    };
    expect(section.target).toBe('confluence');
    expect(section.confluenceVersionNumber).toBe(5);
  });

  it('accepts a not-found section with empty sectionContent', () => {
    const section: DocSection = {
      functionName: 'ghostFn',
      target: 'not-found',
      sectionContent: '',
    };
    expect(section.target).toBe('not-found');
    expect(section.sectionContent).toBe('');
    expect(section.markdownFilePath).toBeUndefined();
    expect(section.confluencePageId).toBeUndefined();
    expect(section.sectionStartOffset).toBeUndefined();
    expect(section.sectionEndOffset).toBeUndefined();
  });
});

describe('ComparisonResult', () => {
  it('allows all three discriminant values', () => {
    const stale: ComparisonResult = 'stale';
    const current: ComparisonResult = 'current';
    const notFound: ComparisonResult = 'not-found';
    expect(stale).toBe('stale');
    expect(current).toBe('current');
    expect(notFound).toBe('not-found');
  });
});

describe('RollbackEntry', () => {
  it('accepts an entry with an async undo closure', async () => {
    let undoCalled = false;
    const entry: RollbackEntry = {
      description: 'delete temp branch',
      undo: async () => {
        undoCalled = true;
      },
    };
    expect(entry.description).toBe('delete temp branch');
    await entry.undo();
    expect(undoCalled).toBe(true);
  });

  it('undo returns a Promise<void>', async () => {
    const entry: RollbackEntry = {
      description: 'restore file',
      undo: async () => undefined,
    };
    const result = entry.undo();
    expect(result).toBeInstanceOf(Promise);
    await expect(result).resolves.toBeUndefined();
  });
});

describe('PipelineResult', () => {
  it('accepts a full successful result', () => {
    const result: PipelineResult = {
      triggerCommitSha: 'abc123',
      regenerated: [{ name: 'myFn', target: 'markdown', location: 'docs/api.md' }],
      scaffolded: [{ name: 'newFn', target: 'confluence', location: '32833537' }],
      notFound: [{ name: 'ghostFn', sourceFilePath: 'src/ghost.ts' }],
      confluenceDraftPageIds: ['32833537'],
      prUrl: 'https://github.com/org/repo/pull/42',
      skipped: false,
    };
    expect(result.triggerCommitSha).toBe('abc123');
    expect(result.regenerated).toHaveLength(1);
    expect(result.scaffolded).toHaveLength(1);
    expect(result.notFound).toHaveLength(1);
    expect(result.confluenceDraftPageIds).toContain('32833537');
    expect(result.prUrl).not.toBeNull();
    expect(result.skipped).toBe(false);
  });

  it('accepts an idempotency-skip result with null prUrl and empty arrays', () => {
    const result: PipelineResult = {
      triggerCommitSha: 'def456',
      regenerated: [],
      scaffolded: [],
      notFound: [],
      confluenceDraftPageIds: [],
      prUrl: null,
      skipped: true,
    };
    expect(result.skipped).toBe(true);
    expect(result.prUrl).toBeNull();
    expect(result.regenerated).toHaveLength(0);
  });
});
