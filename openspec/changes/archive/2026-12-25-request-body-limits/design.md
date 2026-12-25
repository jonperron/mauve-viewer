## Context

Fastify buffers a JSON request body as one string, parses it, and the route then holds the parsed object. A review measured peak memory at about 3.5× the body size per upload. With an 8 × 50 MB alignment cap (441 MiB body), two concurrent uploads OOM-killed a 2 GB container. Job managers also kept the full request, sequence content included, on every queued job and on finished or cancelled jobs for the 5-minute cleanup delay, outside the queue count, so submit-and-cancel loops grew memory without bound.

## Goals / Non-Goals

- Goals: accept real genomes (8 × 15 MB GenBank, 2 × 50 MB); bound memory per upload; release sequence content as soon as it is on disk; refuse work before buffering a body the server cannot queue
- Non-Goals: streaming uploads, rate limiting, authentication, per-client quotas

## Decisions

- Body limits are derived from each route's own caps by `submitBodyLimit(cap, count)` = `ceil(cap × count × 1.1) + 1 MiB`. The 10% covers JSON escaping of newlines and quotes in FASTA and GenBank; the 1 MiB covers names, params and JSON structure. The helper throws at startup if a limit reaches V8's maximum string length (2^29 − 24).
- Alignment is capped on bytes, not on sequence count: 50 MB per sequence and 128 MB in total, so the body limit is `submitBodyLimit(128 MiB, 1)` ≈ 141.8 MiB and peak memory is about 500 MB per upload. Legacy Mauve has no sequence-count limit, and memory, not count, is the real constraint.
- Job managers write sequence files in `submit()`, right after `mkdir`, while the submission still counts in `pendingSubmits`. The job keeps only file paths and parameters. If writing fails, the job directory is removed and `submit()` rejects. Because the job is registered only after its files are written, it cannot be cancelled mid-write, and `startJob()` no longer awaits I/O before spawning.
- Each manager exposes `isFull()`. An `onRequest` hook on the submit routes returns 429 with the `QueueFullError` message before the body is read; `submit()` still checks for races.
- The alignment dialog awaits `onConfirm`: it closes on success and shows the rejection message inline otherwise, replacing the previous silent failure.

## Risks / Trade-offs

- `isFull()` in `onRequest` is a point-in-time check: several large bodies can still be buffered concurrently while the queue has room, so worst-case memory is the number of concurrent uploads × about 500 MB. A reverse-proxy connection limit is the place to cap that.
- A disk-write failure during submit now returns HTTP 500 instead of creating a job that fails.
