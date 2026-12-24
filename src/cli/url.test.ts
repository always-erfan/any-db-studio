import { describe, expect, it } from 'vitest';
import { buildStudioUrl, formatHostForUrl, resolveDisplayHost } from './url';

describe('CLI URL formatting', () => {
  it('formats hostnames and IPv4 addresses without brackets', () => {
    expect(formatHostForUrl('localhost')).toBe('localhost');
    expect(formatHostForUrl('0.0.0.0')).toBe('0.0.0.0');
    expect(buildStudioUrl('localhost', 3000)).toBe('http://localhost:3000');
    expect(buildStudioUrl('127.0.0.1', 3000, '/studio')).toBe(
      'http://127.0.0.1:3000/studio'
    );
  });

  it('wraps IPv6 addresses in brackets', () => {
    expect(formatHostForUrl('::1')).toBe('[::1]');
    expect(formatHostForUrl('::')).toBe('[::]');
    expect(formatHostForUrl('[::1]')).toBe('[::1]');
    expect(buildStudioUrl('::1', 3000)).toBe('http://[::1]:3000');
    expect(buildStudioUrl('2001:db8::1', 8080, '/studio')).toBe(
      'http://[2001:db8::1]:8080/studio'
    );
  });

  it('does not add a trailing slash for the root base path', () => {
    expect(buildStudioUrl('::1', 3000, '/')).toBe('http://[::1]:3000');
  });

  it('displays loopback and wildcard binds as localhost', () => {
    expect(resolveDisplayHost('localhost', '::1')).toBe('localhost');
    expect(resolveDisplayHost('::1', '::1')).toBe('localhost');
    expect(resolveDisplayHost('127.0.0.1', '127.0.0.1')).toBe('localhost');
    expect(resolveDisplayHost('127.0.0.1', '127.0.0.2')).toBe('localhost');
    expect(resolveDisplayHost('0.0.0.0', '0.0.0.0')).toBe('localhost');
    expect(resolveDisplayHost('::', '::')).toBe('localhost');
    expect(resolveDisplayHost('localhost', '::ffff:127.0.0.1')).toBe(
      'localhost'
    );
    expect(resolveDisplayHost('[::1]', '::1')).toBe('localhost');

    expect(
      buildStudioUrl(resolveDisplayHost('localhost', '::1'), 3000)
    ).toBe('http://localhost:3000');
  });

  it('keeps explicit non-local addresses and formats IPv6 correctly', () => {
    expect(resolveDisplayHost('0.0.0.0', '192.168.1.10')).toBe('192.168.1.10');
    expect(resolveDisplayHost('::1', '2001:db8::1')).toBe('2001:db8::1');
    expect(
      buildStudioUrl(resolveDisplayHost('::1', '2001:db8::1'), 3000)
    ).toBe('http://[2001:db8::1]:3000');
  });
});
