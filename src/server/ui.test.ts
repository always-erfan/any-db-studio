import { describe, expect, it } from 'vitest';
import { injectBaseTags, normalizeBasePath } from './ui';

describe('normalizeBasePath', () => {
  it('normalizes empty and root values to a single slash', () => {
    expect(normalizeBasePath(undefined)).toBe('/');
    expect(normalizeBasePath('')).toBe('/');
    expect(normalizeBasePath('/')).toBe('/');
  });

  it('adds a leading slash and removes trailing slashes', () => {
    expect(normalizeBasePath('studio')).toBe('/studio');
    expect(normalizeBasePath('/studio/')).toBe('/studio');
    expect(normalizeBasePath('/a/b///')).toBe('/a/b');
  });
});

describe('injectBaseTags', () => {
  it('injects base and metadata tags after the head tag', () => {
    const html = injectBaseTags(
      '<!doctype html><html><head><title>Studio</title></head></html>',
      '/studio'
    );

    expect(html).toContain(
      '<head>\n    <base href="/studio/">\n    <meta name="db-studio-base" content="/studio/">'
    );
  });

  it('uses root-relative href for the root base path', () => {
    expect(injectBaseTags('<head></head>', '/')).toContain(
      '<base href="/">'
    );
  });

  it('prepends tags when the document has no head element', () => {
    expect(injectBaseTags('<main>app</main>', '/studio/')).toMatch(
      /^<base href="\/studio\/">/
    );
  });
});
