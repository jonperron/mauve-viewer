## Why

A security audit found that `POST /api/align` never type-checks sequence `name`/`content` (non-strings crash `sanitizeFilename` in the job manager with a 500) and passes numeric and boolean alignment parameters unvalidated into the native binaries' argv (`--opt=${value}`). `spawn` uses no shell, so this is not command injection, but malformed values reach the C++ aligners. The scoring and contig-reorder routes already validate their inputs.

## What Changes

- Reject sequences that are not objects or whose `name`/`content` are not strings.
- Require `seedWeight` to be `auto` or an integer from 3 to 21 (legacy `AlignFrame` seed length slider range, also the dialog's input range).
- Require `minLcbWeight`, `islandSize`, `backboneSize`, `maxBackboneGap` to be integers from 0 to 2147483647 when present.
- Require `collinear`, `fullAlignment`, `extendLcbs`, `seedFamilies`, `iterativeRefinement`, `sumOfPairsScoring` to be booleans when present.
- Each violation returns HTTP 400 naming the field; existing error messages are unchanged.

## Capabilities

### Modified Capabilities
- `genome-alignment`: input validation requirement extended to parameter types and ranges.

## Impact

- `server/alignment/routes.ts`, `server/alignment/routes.test.ts`, `server/openapi.yaml`. No client change: the dialog already clamps seed weight to 3–21 and sends booleans.
