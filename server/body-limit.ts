/** Fastify's default bodyLimit, kept for every route without its own limit. */
export const DEFAULT_BODY_LIMIT = 1024 * 1024;

/** V8's maximum string length (2^29 − 24); Fastify buffers a JSON body as one string. */
const V8_MAX_STRING_LENGTH = 2 ** 29 - 24;

/**
 * Request body limit for a submit route, derived from the route's own content
 * cap so the two cannot drift. JSON escaping (`\n`, `\"`, `\r`) grows real
 * FASTA/GenBank content by a few percent, so 10% covers it with margin; the
 * extra 1 MiB covers names, params and the JSON structure.
 */
export function submitBodyLimit(maxSequenceBytes: number, maxSequences: number): number {
  const limit = Math.ceil((maxSequenceBytes * maxSequences * 11) / 10) + DEFAULT_BODY_LIMIT;
  if (limit >= V8_MAX_STRING_LENGTH) {
    throw new Error(`bodyLimit ${limit} must stay below V8's maximum string length`);
  }
  return limit;
}
