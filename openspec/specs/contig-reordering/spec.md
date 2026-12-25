## Purpose

Defines the Mauve Contig Mover (MCM) which reorders draft genome contigs relative to a reference genome through an iterative alignment-and-reorder process, with GUI and command-line interfaces.
## Requirements
### Requirement: Iterative contig reordering
The Mauve Contig Mover (MCM) SHALL reorder draft genome contigs relative to a reference genome through an iterative process. The system aligns draft against reference using progressiveMauve, reorders contigs based on the alignment, and repeats until the order converges or a maximum of 15 iterations is reached.

#### Scenario: Reorder draft contigs via GUI
- **WHEN** user selects Tools → Order Contigs, specifies an output directory, provides a reference genome and a draft genome
- **THEN** system iteratively aligns and reorders contigs, producing alignment output in numbered subdirectories (alignment1/, alignment2/, ...) until the order stabilizes

#### Scenario: Convergence detection
- **WHEN** a contig ordering repeats a previously seen arrangement
- **THEN** system terminates the iterative process and reports completion

#### Scenario: Maximum iterations reached
- **WHEN** the ordering process reaches 15 iterations without convergence
- **THEN** system terminates and uses the last ordering as the final result

### Requirement: Two-sequence input constraint
The MCM SHALL accept exactly two sequences: the reference genome (first) and the draft genome (second). Only the second genome is reordered.

#### Scenario: Valid input
- **WHEN** user provides exactly one reference and one draft genome
- **THEN** system proceeds with reordering

### Requirement: Reorder request size limits
Sizes in this requirement are in MiB (1 MB = 1 MiB = 1,048,576 bytes), measured on the UTF-8 bytes of `content`. `POST /api/reorder` SHALL accept at most 10 MB of `content` per sequence (reference and draft). Its request body limit SHALL be derived from that cap as `ceil(2 × 10 MiB × 1.1) + 1 MiB` (23 MiB). The route SHALL reserve a job slot in an `onRequest` hook, before the body is read, and SHALL answer HTTP 429 when running + queued + reserved jobs already reach `maxConcurrent + maxQueued`. The reservation SHALL be released exactly once when the request ends (response sent, client abort, or timeout), or earlier by submit once the job is queued or running, so a job is never counted twice. If the job cannot be created (for example a sequence file write fails), the server SHALL remove the job directory after all pending writes settle and answer HTTP 500 with error "Failed to create job", without exposing server paths. The job manager SHALL write the reference and draft files into the job directory during submit and SHALL keep only their paths on the job, not their content. The reorder dialog SHALL reject files over 10 MB before upload with "File too large: maximum 10 MB per sequence (reference|draft)", and SHALL show "File too large: maximum 10 MB per sequence" when the server answers HTTP 413 or an over-cap HTTP 400. For other server error responses, including HTTP 429, it SHALL show the server's error message.

#### Scenario: Body above the default limit within the cap
- **WHEN** a client sends POST /api/reorder with a body larger than 1 MiB whose sequences are each within 10 MB
- **THEN** the server SHALL return HTTP 201

#### Scenario: Sequence over the per-sequence cap
- **WHEN** the reference or draft content exceeds 10 MB
- **THEN** the server SHALL return HTTP 400 with error "<reference|draft>: content exceeds maximum allowed size"

#### Scenario: Body over the route limit
- **WHEN** a client sends POST /api/reorder with a body larger than 23 MiB
- **THEN** the server SHALL return HTTP 413

#### Scenario: Queue full before the body is read
- **WHEN** `maxConcurrent + maxQueued` slots are running, queued, or reserved by uploads and a client sends POST /api/reorder
- **THEN** the server SHALL return HTTP 429 without reading the body or creating a job

### Requirement: Draft format constraint
The draft genome SHALL be provided in FASTA or GenBank format. If GenBank format is used, each contig SHALL have a unique identifier in the LOCUS tag.

#### Scenario: GenBank draft input
- **WHEN** user provides a GenBank file as draft with unique LOCUS tags per contig
- **THEN** system preserves and adjusts annotation coordinates through reordering

### Requirement: Contig grouping
The system SHALL group contigs based on proximity in the reference (max distance = 50 positions) and minimum length ratio (0.01), detecting inversions and ordering conflicts.

#### Scenario: Group adjacent contigs
- **WHEN** multiple contigs align to proximate regions of the reference
- **THEN** system groups them into a ContigGroup and orders them together

### Requirement: Output file generation
For each iteration, the system SHALL produce: standard Mauve alignment files, a contig ordering tab file (*_contigs.tab) with three sections (contigs to reverse, ordered contigs, contigs with conflicting order information), and if GenBank input, a features tab file (*_features.tab) with adjusted annotations.

#### Scenario: Generate contig tab file
- **WHEN** an iteration of reordering completes
- **THEN** system produces a *_contigs.tab file listing reversed contigs, ordered contigs with pseudocoordinates, and contigs with conflicting placement

#### Scenario: Preserve GenBank annotations
- **WHEN** draft genome was input as GenBank
- **THEN** system outputs a *_features.tab file with adjusted orientation and coordinates for each annotation

### Requirement: Command-line operation
The MCM SHALL support batch command-line operation via `java -cp Mauve.jar org.gel.mauve.contigs.ContigOrderer -output <dir> -ref <reference> -draft <draft>`.

#### Scenario: CLI contig reordering
- **WHEN** user runs the ContigOrderer from the command line with -output, -ref, and -draft arguments
- **THEN** system performs the full iterative reordering without GUI interaction

### Requirement: Cancellation support
The MCM SHALL allow cancellation at any point. If cancelled after the first iteration, intermediate reordered FASTA is available in the corresponding output directory.

#### Scenario: Cancel mid-process
- **WHEN** user cancels the reordering process after two iterations
- **THEN** system stops, and alignment1/ and alignment2/ contain usable results

### Requirement: Contig reordering job queue and runtime limits
The server SHALL bound the contig reordering job queue to `maxQueued` waiting jobs (default 20, env `MAUVE_MAX_QUEUED`) and SHALL limit each job process to `timeoutMs` of runtime (default 2 hours, env `MAUVE_JOB_TIMEOUT_MS`). Both environment variables are shared with alignment jobs. When all concurrent slots are busy and the queue is full, `POST /api/reorder` SHALL return HTTP 429 with an `error` message and SHALL NOT create a job or job directory. When a running job exceeds the time limit, the server SHALL send SIGTERM to the process, send SIGKILL if it has not exited after a 5-second grace period, and mark the job `failed` with error `Job exceeded time limit`. The job's slot SHALL be released once, when the process exits, and the next queued job SHALL then start.

#### Scenario: Submit while the queue is full
- **WHEN** `maxConcurrent` jobs are running, `maxQueued` jobs are queued, and a new job is submitted
- **THEN** the server SHALL return HTTP 429 and SHALL NOT create a job directory

#### Scenario: Job exceeds the time limit
- **WHEN** a running job's process runs longer than `timeoutMs`
- **THEN** the server SHALL kill the process, set the job status to `failed` with error `Job exceeded time limit`, and start the next queued job once the process has exited

