import { describe, it, expect } from 'vitest';
import { submitBodyLimit } from './body-limit.js';

const MiB = 1024 * 1024;

describe('submitBodyLimit', () => {
  it('adds 10% escaping headroom and 1 MiB to cap × count', () => {
    expect(submitBodyLimit(10 * MiB, 2)).toBe(23 * MiB);
    expect(submitBodyLimit(128 * MiB, 1)).toBe(148_688_077);
  });

  it('refuses a limit that reaches V8 maximum string length', () => {
    expect(() => submitBodyLimit(2 ** 29, 1)).toThrow(/maximum string length/);
  });
});
