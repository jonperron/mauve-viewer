## 1. Implementation

- [x] 1.1 Add `submitBodyLimit` in `server/body-limit.ts` with the V8 string-length check
- [x] 1.2 Set `bodyLimit` on the alignment, reorder and scoring submit routes
- [x] 1.3 Add the 50 MB per-sequence and 128 MB total caps to `POST /api/align`
- [x] 1.4 Write sequence files in `submit()` and keep only paths on the job in all three managers
- [x] 1.5 Reserve a slot per request in `onRequest` (`submitSlotHooks`), release it once on response, abort or timeout, and consume it in `submit()`
- [x] 1.6 Map 413 and over-cap 400 to size messages in the clients; keep the alignment dialog open until submission succeeds
- [x] 1.7 Settle all writes before removing a failed job dir; answer 500 without server paths
- [x] 1.8 Return 201 from `POST /api/score` without waiting for the process
- [x] 1.9 Lock the alignment dialog while submitting; abort and cancel on close

## 2. Verification

- [x] 2.1 Route tests for 201 above 1 MiB, 400 over the caps, 413 over the body limit, 429 for the 23rd concurrent upload on 2 + 20, reservation release on 400, 413 and abort, 500 without paths, and the 1 MiB default on other routes
- [x] 2.2 Manager tests for files written at submit, no retained content, cleanup on write failure, and `isFull()`
- [x] 2.3 Client tests for size messages and inline dialog errors
- [x] 2.4 Update `server/openapi.yaml`, specs and docs
