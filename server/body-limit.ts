/** Fastify's default bodyLimit, kept for every route without its own limit. */
export const DEFAULT_BODY_LIMIT = 1024 * 1024;

/**
 * Request body limit for a submit route, derived from the route's own
 * per-sequence cap so the two cannot drift. JSON escaping (`\n`, `\"`, `\r`)
 * grows real FASTA/GenBank content by a few percent, so 10% covers it with
 * margin; the extra 1 MiB covers names, params and the JSON structure.
 */
export function submitBodyLimit(maxSequenceBytes: number, maxSequences: number): number {
  return Math.ceil((maxSequenceBytes * maxSequences * 11) / 10) + DEFAULT_BODY_LIMIT;
}
