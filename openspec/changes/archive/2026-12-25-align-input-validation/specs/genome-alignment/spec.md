## MODIFIED Requirements

### Requirement: Input validation and path traversal prevention
The server SHALL validate all alignment request inputs before any job is created or any argument reaches the alignment binaries: each sequence MUST be an object whose `name` and `content` are non-empty strings and whose `format` is one of [fasta, genbank, embl, raw]; algorithm MUST be one of the supported values; `seedWeight` MUST be `auto` or an integer from 3 to 21 (the legacy seed weight slider range); `minLcbWeight`, `islandSize`, `backboneSize` and `maxBackboneGap` MUST be non-negative integers when present; `collinear`, `fullAlignment`, `extendLcbs`, `seedFamilies`, `iterativeRefinement` and `sumOfPairsScoring` MUST be JSON booleans when present. Any violation SHALL return HTTP 400 with an error naming the offending field. Sequence filenames written to disk SHALL be sanitized by replacing any character not in `[a-zA-Z0-9._-]` with underscore to prevent path traversal attacks.

#### Scenario: Sanitize sequence filename with path traversal attempt
- **WHEN** a sequence name contains path traversal characters (e.g., `../../etc/passwd`)
- **THEN** the system SHALL sanitize the name to `______etc_passwd` before writing to disk

#### Scenario: Reject sequence with missing fields
- **WHEN** a sequence in the request has an empty name or missing content
- **THEN** the server SHALL return HTTP 400 with an error identifying the missing field

#### Scenario: Reject non-string sequence name or content
- **WHEN** a sequence in the request has a `name` or `content` that is not a string (e.g., a number or array)
- **THEN** the server SHALL return HTTP 400 with an error such as "sequences[1].name: must be a string"

#### Scenario: Reject out-of-range seed weight
- **WHEN** a request has a `seedWeight` that is missing, not `auto`, not an integer, or outside 3–21
- **THEN** the server SHALL return HTTP 400 with error "params.seedWeight: must be 'auto' or an integer between 3 and 21"

#### Scenario: Reject malformed numeric parameter
- **WHEN** a request has `minLcbWeight`, `islandSize`, `backboneSize` or `maxBackboneGap` that is negative, fractional, or not a number
- **THEN** the server SHALL return HTTP 400 with error "params.<name>: must be a non-negative integer"

#### Scenario: Reject non-boolean flag
- **WHEN** a request has a boolean parameter (e.g., `collinear`) set to a non-boolean value such as the string "true"
- **THEN** the server SHALL return HTTP 400 with error "params.<name>: must be a boolean"

