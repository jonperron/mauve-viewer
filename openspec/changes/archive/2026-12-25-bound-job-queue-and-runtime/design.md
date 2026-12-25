## Context

Three near-duplicate job managers spawn native processes for uploaded genomes with no bound on queue size or runtime.

## Goals / Non-Goals

- Goals: bound memory held by queued jobs; reclaim slots from runaway processes
- Non-Goals: rate limiting, authentication, per-client quotas

## Decisions

- Queue full is signalled by a `QueueFullError` thrown from `submit()`; routes map it to 429. Submissions waiting on `mkdir` are counted so a burst of concurrent requests cannot overshoot the bound.
- On timeout the job is marked `failed` immediately (like cancel marks `cancelled`) and killed via a shared `killWithGrace()` helper; the process `close` handler releases the slot exactly once, so concurrency is never exceeded while a killed process is still exiting.

## Risks / Trade-offs

- Legitimate alignments longer than 2 hours need `MAUVE_JOB_TIMEOUT_MS` raised.
