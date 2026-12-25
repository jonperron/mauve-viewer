## Context

`POST /api/align` only checked that sequences and an algorithm were present. Parameter values went straight into `--opt=${value}` arguments for the C++ aligners (`server/alignment/command-builder.ts`), and a non-string sequence `name` crashed `sanitizeFilename` in the job manager. `spawn` runs without a shell, so this was never command injection, but malformed values reached the binaries.

## Decisions

- **Validate in the route, no schema library.** Same `validateX(): string | null` style as `server/scoring/routes.ts`; no new dependency.
- **Keep existing error messages.** Clients and tests rely on them; new type and range checks name the field (`sequences[i].name`, `params.seedWeight`).
- **Seed weight 3–21, required.** Taken from the legacy slider (`mauve/src/org/gel/mauve/gui/AlignFrame.java:133-134`). A missing value previously produced `--seed-size=undefined`.
- **Numeric parameters 0 to 2147483647.** Legacy `MauveAlignFrame` accepts any parsed integer including 0 (a max backbone gap of 0 is meaningful). The upper bound is int32, what the binaries parse into; larger JSON numbers would reach argv in exponent form (`1e+300`).
- **Boolean flags optional.** An omitted flag means `false`, as before; the OpenAPI schema now matches instead of marking them required.

## Non-goals

- Per-sequence size cap and request body limit (separate change).
