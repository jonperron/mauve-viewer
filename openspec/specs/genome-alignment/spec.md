## Purpose

Defines how Mauve aligns two or more genome sequences using the mauveAligner (original) and progressiveMauve algorithms, including alignment execution, parameter tuning, and LCB weight-based filtering.
## Requirements
### Requirement: Multiple genome alignment with mauveAligner
The system SHALL align two or more genome sequences using the original mauveAligner algorithm, which uses anchored alignment with seed-and-extend multi-genome unique match detection, greedy breakpoint elimination for LCB selection, and ClustalW or MUSCLE for gapped global alignment within each LCB.

#### Scenario: Align two closely related bacterial genomes
- **WHEN** user provides two genome sequences (e.g., E. coli and Salmonella) and selects "Align sequences" from the File menu
- **THEN** system launches the native mauveAligner binary, produces an XMFA alignment file, and loads the result into the viewer

#### Scenario: Align with custom seed weight
- **WHEN** user sets a custom match seed weight in the alignment dialog
- **THEN** system uses the specified seed weight for anchor detection instead of the auto-calculated default

#### Scenario: Align with custom LCB weight
- **WHEN** user sets a minimum LCB weight in the alignment dialog
- **THEN** system applies greedy breakpoint elimination using the specified weight threshold to filter spurious rearrangements

#### Scenario: Align collinear genomes
- **WHEN** user selects "Assume collinear genomes" in the alignment dialog
- **THEN** system skips rearrangement detection and aligns genomes as a single collinear block

#### Scenario: Align without full alignment
- **WHEN** user deselects the "Full alignment" option
- **THEN** system identifies LCBs but does not perform recursive anchor search or gapped alignment

### Requirement: Progressive multiple genome alignment with progressiveMauve
The system SHALL align two or more genome sequences using the progressiveMauve algorithm, which aligns regions conserved among any subset of the input genomes (pan-genome), uses three palindromic spaced seed patterns, computes a guide tree from pairwise genome content distances, applies adaptive breakpoint penalties, and rejects forced alignment of unrelated sequence via an HMM.

#### Scenario: Align divergent genomes
- **WHEN** user provides genomes with as little as 50% nucleotide identity and selects "Align with progressiveMauve" from the File menu
- **THEN** system produces an alignment that includes regions conserved among subsets of the input genomes

#### Scenario: Use seed families for improved sensitivity
- **WHEN** user enables "Use seed families" in the progressiveMauve alignment dialog
- **THEN** system uses three spaced seed patterns instead of one for match detection

#### Scenario: Apply iterative refinement
- **WHEN** user enables "Iterative Refinement"
- **THEN** system applies MUSCLE tree-independent iterative refinement to avoid biasing phylogenetic inference with a single guide tree

#### Scenario: Sum-of-pairs LCB scoring
- **WHEN** user leaves "Sum-of-pairs LCB scoring" enabled (default)
- **THEN** system applies breakpoint penalties among all pairs of extant sequences during LCB computation

### Requirement: Alignment execution as external process
The system SHALL launch native alignment binaries (mauveAligner, progressiveMauve) as external processes via Node.js `child_process.spawn()`, manage process I/O via stdout/stderr streaming, and report progress to connected clients via WebSocket events. A command builder SHALL translate typed alignment parameters into CLI argument arrays for each binary, mirroring the legacy Java `MauveAlignFrame.makeAlignerCommand()` and `ProgressiveMauveAlignFrame.makeAlignerCommand()` logic.

#### Scenario: Build mauveAligner command with default seed weight
- **WHEN** an alignment request specifies algorithm `mauveAligner` with seedWeight `auto` and fullAlignment `true`
- **THEN** the command builder SHALL produce a command array starting with the `mauveAligner` binary path, include `--output`, `--output-guide-tree`, `--id-matrix`, and `--output-alignment` flags, and append all sequence file paths

#### Scenario: Build mauveAligner command with custom parameters
- **WHEN** an alignment request specifies algorithm `mauveAligner` with a numeric seedWeight, collinear `true`, and extendLcbs `false`
- **THEN** the command builder SHALL include `--seed-size=<value>`, `--collinear`, and `--no-lcb-extension` flags

#### Scenario: Build progressiveMauve command with seed families
- **WHEN** an alignment request specifies algorithm `progressiveMauve` with seedFamilies `true` and iterativeRefinement `true`
- **THEN** the command builder SHALL produce a command array starting with the `progressiveMauve` binary path and include `--seed-family`, `--output`, `--output-guide-tree`, and `--backbone-output` flags

#### Scenario: Build progressiveMauve command with ancestral scoring
- **WHEN** an alignment request specifies algorithm `progressiveMauve` with sumOfPairsScoring `false`
- **THEN** the command builder SHALL include `--scoring-scheme=ancestral` in the command array

### Requirement: Alignment parameter auto-tuning
The system SHALL auto-select alignment parameters appropriate for the genome sizes when "Default seed weight" is enabled. The default seed size is approximately 11 for 1MB genomes and 15 for 5MB genomes, scaling with genome size.

#### Scenario: Auto-select seed weight
- **WHEN** user leaves "Default seed weight" enabled
- **THEN** system calculates a seed weight appropriate for the lengths of the input sequences

### Requirement: LCB weight-based filtering
The system SHALL support dynamic filtering of LCBs by minimum weight via a slider control. Adjusting the slider applies greedy breakpoint elimination to remove LCBs below the threshold, updating the visualization in real time.

#### Scenario: Increase LCB weight threshold
- **WHEN** user moves the LCB weight slider to a higher value
- **THEN** system removes LCBs with weight below the threshold and updates the display to show only the remaining LCBs

### Requirement: REST API for alignment job submission
The server SHALL expose a `POST /api/align` endpoint that accepts a JSON body with `sequences` (array of at least 2 items, each with `name`, `content`, and `format`) and `params` (with `algorithm` and alignment-specific options). On valid input, it SHALL create a job, return HTTP 201 with `{ jobId, status: "queued" }`. On invalid input, it SHALL return HTTP 400 with an error message.

#### Scenario: Submit a valid alignment request
- **WHEN** a client sends POST /api/align with at least 2 sequences within the size limits and a valid algorithm
- **THEN** the server SHALL return HTTP 201 with a unique jobId and status "queued"

#### Scenario: Submit with fewer than two sequences
- **WHEN** a client sends POST /api/align with fewer than 2 sequences
- **THEN** the server SHALL return HTTP 400 with error "At least two sequences are required"

#### Scenario: Submit with invalid algorithm
- **WHEN** a client sends POST /api/align with an algorithm other than "mauveAligner" or "progressiveMauve"
- **THEN** the server SHALL return HTTP 400 with error "Invalid algorithm"

#### Scenario: Submit with invalid sequence format
- **WHEN** a client sends POST /api/align with a sequence format not in [fasta, genbank, embl, raw]
- **THEN** the server SHALL return HTTP 400 with the invalid format identified in the error

### Requirement: Alignment request size limits
Sizes in this requirement are in MiB (1 MB = 1 MiB = 1,048,576 bytes), measured on the UTF-8 bytes of `content`. `POST /api/align` SHALL accept at most 50 MB of `content` per sequence and at most 128 MB of `content` across all sequences; there SHALL be no limit on the number of sequences beyond that. Its request body limit SHALL be derived from the total cap as `ceil(128 MiB × 1.1) + 1 MiB` (148,688,077 bytes, about 141.8 MiB): 10% headroom for JSON escaping plus 1 MiB for the rest of the body. The derived limit SHALL stay below V8's maximum string length (2^29 − 24), because Fastify buffers the JSON body as one string. All other API routes SHALL keep Fastify's default 1 MiB body limit. The route SHALL reserve a job slot in an `onRequest` hook, before the body is read, and SHALL answer HTTP 429 when running + queued + reserved jobs already reach `maxConcurrent + maxQueued`. The reservation SHALL be released exactly once when the request ends (response sent, client abort, or timeout), or earlier by submit once the job is queued or running, so a job is never counted twice. If the job cannot be created (for example a sequence file write fails), the server SHALL remove the job directory after all pending writes settle and answer HTTP 500 with error "Failed to create job", without exposing server paths. The job manager SHALL write the sequence files into the job directory during submit and SHALL keep only their paths and the parameters on the job, not the sequence content. The alignment dialog SHALL check the per-sequence and total caps before upload, SHALL stay open while the job is submitted, SHALL show any submit error (size, HTTP 413, HTTP 429) inline, SHALL close only when the submission succeeds, and SHALL clear the inline error when the sequence list changes. While a submission is pending, the dialog SHALL disable Submit and adding or removing sequences. Closing the dialog while a submission is pending SHALL abort the request; if the server still creates the job, the viewer SHALL cancel it and SHALL NOT open the progress dialog.

#### Scenario: Body above the default limit within the caps
- **WHEN** a client sends POST /api/align with a body larger than 1 MiB whose sequences are each within 50 MB and within 128 MB in total
- **THEN** the server SHALL accept the request and return HTTP 201

#### Scenario: Sequence over the per-sequence cap
- **WHEN** a client sends POST /api/align where `sequences[i].content` exceeds 50 MB
- **THEN** the server SHALL return HTTP 400 with error "sequences[i]: content exceeds maximum allowed size"

#### Scenario: Total over the cap
- **WHEN** a client sends POST /api/align whose sequences are each within 50 MB but exceed 128 MB in total
- **THEN** the server SHALL return HTTP 400 with error "sequences: total content exceeds maximum allowed size"

#### Scenario: Body over the route limit
- **WHEN** a client sends POST /api/align with a body larger than 148,688,077 bytes
- **THEN** the server SHALL return HTTP 413

#### Scenario: Queue full before the body is read
- **WHEN** `maxConcurrent + maxQueued` requests are still uploading their bodies and another client sends POST /api/align
- **THEN** the server SHALL return HTTP 429 without reading the body or creating a job

#### Scenario: Reservation released when the upload ends without a job
- **WHEN** a POST /api/align request ends with HTTP 400, HTTP 413, or a client abort
- **THEN** the slot it reserved SHALL be free for the next request

#### Scenario: Client reports oversize uploads
- **WHEN** the alignment API client receives HTTP 413 or the total-size HTTP 400
- **THEN** it SHALL raise "Files too large: maximum 128 MB in total"; for the per-sequence HTTP 400 it SHALL raise "File too large: maximum 50 MB per sequence"; the alignment dialog SHALL show the message inline

### Requirement: REST API for alignment job status
The server SHALL expose a `GET /api/align/:jobId/status` endpoint that returns the current job status object with `jobId`, `status` (one of queued, running, completed, failed, cancelled), optional `progress` text, and optional `error` message. If the job does not exist, it SHALL return HTTP 404.

#### Scenario: Query status of an existing job
- **WHEN** a client sends GET /api/align/:jobId/status for a valid jobId
- **THEN** the server SHALL return the current status object

#### Scenario: Query status of a non-existent job
- **WHEN** a client sends GET /api/align/:jobId/status for an unknown jobId
- **THEN** the server SHALL return HTTP 404 with error "Job not found"

### Requirement: REST API for alignment job cancellation
The server SHALL expose a `DELETE /api/align/:jobId` endpoint that cancels a queued or running job by sending SIGTERM to the child process (if running) and removing it from the queue (if queued). On success, it SHALL return HTTP 204. If the job cannot be cancelled (not found or already terminal), it SHALL return HTTP 409.

#### Scenario: Cancel a running job
- **WHEN** a client sends DELETE /api/align/:jobId for a running job
- **THEN** the server SHALL kill the process with SIGTERM, set job status to "cancelled", and return HTTP 204

#### Scenario: Cancel an already completed job
- **WHEN** a client sends DELETE /api/align/:jobId for a completed or failed job
- **THEN** the server SHALL return HTTP 409 with error "Job cannot be cancelled"

### Requirement: REST API for alignment result retrieval
The server SHALL expose a `GET /api/align/:jobId/result` endpoint that returns the XMFA alignment output as `text/plain` for completed jobs. If the job is not completed or does not exist, it SHALL return HTTP 404.

#### Scenario: Retrieve result of a completed job
- **WHEN** a client sends GET /api/align/:jobId/result for a completed job
- **THEN** the server SHALL return the XMFA content with Content-Type text/plain

#### Scenario: Retrieve result of an incomplete job
- **WHEN** a client sends GET /api/align/:jobId/result for a job that is not completed
- **THEN** the server SHALL return HTTP 404 with error "Result not available"

### Requirement: WebSocket progress streaming
The server SHALL expose a WebSocket endpoint at `GET /api/align/:jobId/progress` that streams real-time progress events to connected clients. Each event SHALL be a JSON object with `jobId`, `type` (one of progress, completed, failed, cancelled), and optional `message`. The connection SHALL close automatically when the job reaches a terminal state (completed, failed, cancelled). If the job does not exist, the server SHALL close the socket with code 4004.

#### Scenario: Receive progress events during alignment
- **WHEN** a client opens a WebSocket to /api/align/:jobId/progress for a running job
- **THEN** the server SHALL send JSON progress events as the alignment binary writes to stdout/stderr

#### Scenario: Connection closes on job completion
- **WHEN** a job completes while a WebSocket is connected
- **THEN** the server SHALL send a final event with type "completed" and close the connection with code 1000

#### Scenario: Connect to non-existent job
- **WHEN** a client opens a WebSocket to /api/align/:jobId/progress for an unknown jobId
- **THEN** the server SHALL close the socket with code 4004 and reason "Job not found"

### Requirement: Alignment job queue with concurrency control
The server SHALL maintain a job queue that limits the number of concurrently running alignment processes to a configurable maximum (`maxConcurrent`). Jobs submitted beyond the limit SHALL be queued with status "queued" and started in FIFO order as running jobs complete or are cancelled.

#### Scenario: Exceed concurrent job limit
- **WHEN** the server has `maxConcurrent` jobs running and a new job is submitted
- **THEN** the new job SHALL be queued with status "queued" and started when a running job finishes

#### Scenario: Queued job starts after cancellation
- **WHEN** a running job is cancelled and there are queued jobs waiting
- **THEN** the next queued job SHALL be started immediately

### Requirement: Input validation and path traversal prevention
The server SHALL validate all alignment request inputs before any job is created or any argument reaches the alignment binaries: each sequence MUST be an object whose `name` and `content` are non-empty strings and whose `format` is one of [fasta, genbank, embl, raw]; algorithm MUST be one of the supported values; `seedWeight` MUST be `auto` or an integer from 3 to 21 (the legacy seed weight slider range); `minLcbWeight`, `islandSize`, `backboneSize` and `maxBackboneGap` MUST be integers from 0 to 2147483647 (int32, what the aligners parse) when present; `collinear`, `fullAlignment`, `extendLcbs`, `seedFamilies`, `iterativeRefinement` and `sumOfPairsScoring` MUST be JSON booleans when present. Omitted boolean flags SHALL be treated as `false`. Any violation SHALL return HTTP 400 with an error describing it; the type and range checks name the field as `sequences[i].<field>` or `params.<name>`. Sequence filenames written to disk SHALL be sanitized by replacing any character not in `[a-zA-Z0-9._-]` with underscore to prevent path traversal attacks.

#### Scenario: Sanitize sequence filename with path traversal attempt
- **WHEN** a sequence name contains path traversal characters (e.g., `../../etc/passwd`)
- **THEN** the system SHALL sanitize the name to `______etc_passwd` before writing to disk

#### Scenario: Reject sequence with missing fields
- **WHEN** a sequence in the request has an empty name or missing content
- **THEN** the server SHALL return HTTP 400 with error "Each sequence must have name, content, and format"

#### Scenario: Reject non-string sequence name or content
- **WHEN** a sequence in the request has a `name` or `content` that is not a string (e.g., a number or array)
- **THEN** the server SHALL return HTTP 400 with an error such as "sequences[1].name: must be a string"

#### Scenario: Reject out-of-range seed weight
- **WHEN** a request has a `seedWeight` that is missing, not `auto`, not an integer, or outside 3–21
- **THEN** the server SHALL return HTTP 400 with error "params.seedWeight: must be 'auto' or an integer between 3 and 21"

#### Scenario: Reject malformed numeric parameter
- **WHEN** a request has `minLcbWeight`, `islandSize`, `backboneSize` or `maxBackboneGap` that is negative, fractional, or not a number
- **THEN** the server SHALL return HTTP 400 with error "params.<name>: must be an integer between 0 and 2147483647"

#### Scenario: Reject non-boolean flag
- **WHEN** a request has a boolean parameter (e.g., `collinear`) set to a non-boolean value such as the string "true"
- **THEN** the server SHALL return HTTP 400 with error "params.<name>: must be a boolean"

### Requirement: Client-side alignment API
The client SHALL provide typed functions for interacting with the alignment server API: `submitAlignment()` for POST /api/align, `getAlignmentStatus()` for GET status, `cancelAlignment()` for DELETE cancel, `getAlignmentResult()` for GET result, and `subscribeToProgress()` for WebSocket progress streaming. All functions SHALL use `encodeURIComponent` on jobId path parameters. Error responses SHALL be parsed and thrown as Error objects with the server's error message.

#### Scenario: Submit alignment via client
- **WHEN** the client calls `submitAlignment()` with a valid request
- **THEN** it SHALL POST to /api/align and return the AlignmentJobCreated response

#### Scenario: Subscribe to progress events
- **WHEN** the client calls `subscribeToProgress()` with a jobId and callback
- **THEN** it SHALL open a WebSocket connection and invoke the callback for each parsed progress event, returning a cleanup function to close the connection

#### Scenario: Handle server error response
- **WHEN** any client API function receives a non-OK HTTP response with a JSON error body
- **THEN** it SHALL throw an Error with the server's error message extracted from the response body

### Requirement: Alignment parameter dialog
The system SHALL provide a modal dialog for configuring genome alignment parameters. The dialog SHALL be implemented as a native HTML `<dialog>` element opened via `showModal()`. It SHALL accept pre-loaded sequences and an `onConfirm` callback, and return a handle with `element` and `destroy()` for lifecycle control.

#### Scenario: Open alignment dialog
- **WHEN** the user triggers the alignment action
- **THEN** the system SHALL display a modal dialog titled "Align Sequences" with fields for algorithm selection, parameters, and sequence input

#### Scenario: Close dialog via Cancel button
- **WHEN** the user clicks the Cancel button
- **THEN** the dialog SHALL close and be removed from the DOM without invoking the confirm callback

#### Scenario: Close dialog via backdrop click
- **WHEN** the user clicks the dialog backdrop (outside the dialog content)
- **THEN** the dialog SHALL close and be removed from the DOM without invoking the confirm callback

#### Scenario: Close dialog via Escape key
- **WHEN** the user presses Escape while the dialog is open
- **THEN** the dialog SHALL close and be removed from the DOM without invoking the confirm callback

#### Scenario: Destroy dialog programmatically
- **WHEN** the caller invokes `destroy()` on the dialog handle
- **THEN** the dialog SHALL close (if open) and be removed from the DOM

### Requirement: Algorithm selection in dialog
The dialog SHALL provide a select control for choosing the alignment algorithm. The options SHALL be `progressiveMauve` (default) and `mauveAligner`. Selecting an algorithm SHALL show only the parameter fieldset relevant to that algorithm.

#### Scenario: Select mauveAligner algorithm
- **WHEN** the user selects "mauveAligner" from the algorithm dropdown
- **THEN** the dialog SHALL show the mauveAligner options (Extend LCBs) and hide the progressiveMauve options

#### Scenario: Select progressiveMauve algorithm
- **WHEN** the user selects "progressiveMauve" from the algorithm dropdown
- **THEN** the dialog SHALL show the progressiveMauve options (seed families, iterative refinement, sum-of-pairs scoring) and hide the mauveAligner options

### Requirement: Shared alignment parameter controls
The dialog SHALL provide controls for shared alignment parameters: seed weight mode (auto checkbox and numeric input, range 3–21), minimum LCB weight (text input accepting "default" or a positive integer), collinear genomes toggle (checkbox, unchecked by default), and full alignment toggle (checkbox, checked by default).

#### Scenario: Toggle custom seed weight
- **WHEN** the user unchecks "Default seed weight"
- **THEN** the dialog SHALL reveal a numeric input for seed weight with min 3, max 21

#### Scenario: Keep default seed weight
- **WHEN** the user leaves "Default seed weight" checked
- **THEN** the dialog SHALL hide the seed weight input and use `auto` in the result

#### Scenario: Set custom min LCB weight
- **WHEN** the user enters a numeric value in the min LCB weight field
- **THEN** the result params SHALL include the parsed integer as `minLcbWeight`

#### Scenario: Leave default min LCB weight
- **WHEN** the user leaves the min LCB weight field as "default" or empty
- **THEN** the result params SHALL omit `minLcbWeight` (undefined)

### Requirement: Algorithm-specific parameter controls
The dialog SHALL provide algorithm-specific checkboxes. For mauveAligner: "Extend LCBs" (checked by default). For progressiveMauve: "Use seed families" (unchecked by default), "Iterative refinement" (checked by default), "Sum-of-pairs LCB scoring" (checked by default).

#### Scenario: Configure mauveAligner options
- **WHEN** the user selects mauveAligner and modifies the "Extend LCBs" checkbox
- **THEN** the result params SHALL reflect the checkbox state in `extendLcbs`

#### Scenario: Configure progressiveMauve options
- **WHEN** the user selects progressiveMauve and modifies seed families, iterative refinement, or sum-of-pairs checkboxes
- **THEN** the result params SHALL reflect each checkbox state in `seedFamilies`, `iterativeRefinement`, and `sumOfPairsScoring`

### Requirement: Sequence input management
The dialog SHALL display pre-loaded sequences in a list showing name, format selector, and a remove button for each. Users SHALL be able to add sequences via drag-and-drop or file browser (click on drop zone). Supported file extensions SHALL be detected to set format: `.gbk`/`.gb`/`.genbank` → genbank, `.embl` → embl, `.fasta`/`.fa`/`.fna`/`.fas` → fasta; unknown extensions default to fasta. Each sequence's format SHALL be individually overridable via a select control.

#### Scenario: Display pre-loaded sequences
- **WHEN** the dialog opens with pre-loaded sequences
- **THEN** each sequence SHALL appear in the list with its name, detected format, and a remove button

#### Scenario: Add sequences via drag-and-drop
- **WHEN** the user drops files onto the drop zone
- **THEN** the dialog SHALL read each file, detect its format from extension, and add it to the sequence list

#### Scenario: Add sequences via file browser
- **WHEN** the user clicks the drop zone and selects files
- **THEN** the dialog SHALL read each file, detect its format from extension, and add it to the sequence list

#### Scenario: Remove a sequence
- **WHEN** the user clicks the remove button on a sequence
- **THEN** the sequence SHALL be removed from the list and the count updated

#### Scenario: Override sequence format
- **WHEN** the user changes the format selector for a sequence
- **THEN** the sequence's format SHALL be updated in the internal state

#### Scenario: Detect GenBank format from extension
- **WHEN** a file named "genome.gbk" is added
- **THEN** the format SHALL be set to "genbank"

### Requirement: Submit validation
The dialog submit button SHALL be disabled when fewer than 2 sequences are loaded. Clicking submit with 2 or more sequences SHALL invoke the `onConfirm` callback with an `AlignmentDialogResult` containing the configured sequences and parameters, then close the dialog.

#### Scenario: Submit disabled with fewer than 2 sequences
- **WHEN** fewer than 2 sequences are loaded
- **THEN** the Align button SHALL be disabled

#### Scenario: Submit enabled with 2+ sequences
- **WHEN** 2 or more sequences are loaded
- **THEN** the Align button SHALL be enabled

#### Scenario: Confirm alignment
- **WHEN** the user clicks Align with 2+ sequences loaded
- **THEN** the dialog SHALL invoke `onConfirm` with the structured result and close

### Requirement: Alignment progress dialog
The system SHALL provide a modal dialog that displays real-time alignment progress for a running job. The dialog SHALL be implemented as a native HTML `<dialog>` element opened via `showModal()`. It SHALL accept a container element, an `AlignmentClientConfig`, a `jobId`, and `AlignmentProgressCallbacks`, and return an `AlignmentProgressHandle` with `element` and `destroy()` for lifecycle control.

#### Scenario: Open progress dialog for a running job
- **WHEN** `createAlignmentProgress()` is called with a valid container, config, jobId, and callbacks
- **THEN** the system SHALL create a `<dialog>` with class `alignment-progress-dialog`, append it to the container, and open it as a modal with `showModal()`

#### Scenario: Display initial status
- **WHEN** the progress dialog opens
- **THEN** it SHALL show the status message "Starting alignment...", a progress indicator, a scrollable log area, and an enabled Cancel button

### Requirement: Real-time progress display via WebSocket
The progress dialog SHALL subscribe to the WebSocket progress stream for the given job via `subscribeToProgress()` and update the status message and log area as events arrive. Each progress event with a message SHALL update the status text and append an entry to the scrollable log.

#### Scenario: Receive progress event with message
- **WHEN** a progress event with message "Anchoring matches..." arrives via WebSocket
- **THEN** the status text SHALL update to "Anchoring matches..." and a log entry SHALL be appended

#### Scenario: Receive progress event without message
- **WHEN** a progress event arrives with no message
- **THEN** the status text and log SHALL remain unchanged

#### Scenario: Accumulate multiple progress messages
- **WHEN** multiple progress events arrive (e.g., "Anchoring...", "Extending LCBs...", "Refining alignment...")
- **THEN** each message SHALL be appended as a separate log entry and the log SHALL auto-scroll to the latest entry

### Requirement: Terminal event handling
The progress dialog SHALL handle terminal events (completed, failed, cancelled) by updating the status, disabling the Cancel button, and showing a Close button. Terminal events SHALL invoke the appropriate lifecycle callback.

#### Scenario: Alignment completed
- **WHEN** a "completed" event arrives
- **THEN** the status SHALL show "Alignment completed", the Cancel button SHALL be disabled, a Close button SHALL appear, and the `onComplete` callback SHALL be invoked with the jobId

#### Scenario: Alignment failed with message
- **WHEN** a "failed" event arrives with message "Out of memory"
- **THEN** the status SHALL show "Alignment failed: Out of memory", the Cancel button SHALL be disabled, a Close button SHALL appear, and the `onError` callback SHALL be invoked with the error message

#### Scenario: Alignment failed without message
- **WHEN** a "failed" event arrives with no message
- **THEN** the status SHALL show "Alignment failed" and the `onError` callback SHALL be invoked with "Alignment failed"

#### Scenario: Alignment cancelled
- **WHEN** a "cancelled" event arrives
- **THEN** the status SHALL show "Alignment cancelled", the Cancel button SHALL be disabled, a Close button SHALL appear, and the `onCancel` callback SHALL be invoked

### Requirement: Cancel button behavior
The Cancel button SHALL call `cancelAlignment()` with the current config and jobId when clicked. While the cancellation request is in flight, the button SHALL be disabled. If the request fails, the button SHALL be re-enabled and the status SHALL show the error. After a terminal event, the Cancel button SHALL be permanently disabled and cancel clicks SHALL be ignored.

#### Scenario: Click cancel for a running job
- **WHEN** the user clicks the Cancel button while the job is running
- **THEN** the system SHALL call `cancelAlignment()` with the config and jobId, and disable the Cancel button during the request

#### Scenario: Cancel request fails
- **WHEN** the cancellation API request fails with a network error
- **THEN** the Cancel button SHALL be re-enabled and the status SHALL show "Cancel failed: <error message>"

#### Scenario: Cancel request fails with non-Error rejection
- **WHEN** the cancellation API request rejects with a non-Error value
- **THEN** the status SHALL show "Cancel failed: Unknown error"

#### Scenario: Click cancel after terminal event
- **WHEN** the user clicks the Cancel button after a terminal event has occurred
- **THEN** `cancelAlignment()` SHALL NOT be called

### Requirement: WebSocket error handling
The progress dialog SHALL handle WebSocket connection errors by displaying "Connection lost" in the status and log. If the connection is lost after a terminal event has already been received, the error SHALL be ignored.

#### Scenario: WebSocket connection error
- **WHEN** the WebSocket connection encounters an error before any terminal event
- **THEN** the status SHALL show "Connection lost" and a log entry SHALL be appended

#### Scenario: WebSocket error after terminal event
- **WHEN** the WebSocket connection encounters an error after a terminal event (completed/failed/cancelled) has been received
- **THEN** the status SHALL remain unchanged (showing the terminal event status)

### Requirement: Escape key prevention
The progress dialog SHALL prevent the Escape key from closing the dialog. Users MUST use the Cancel button (during alignment) or the Close button (after a terminal event) to dismiss the dialog.

#### Scenario: Press Escape while alignment is running
- **WHEN** the user presses Escape while the progress dialog is open
- **THEN** the dialog SHALL NOT close (the cancel event SHALL be prevented)

### Requirement: Dialog cleanup and destruction
The `destroy()` method on the `AlignmentProgressHandle` SHALL unsubscribe from the WebSocket progress stream, close the dialog if open, and remove it from the DOM. The Close button shown after terminal events SHALL invoke `destroy()`.

#### Scenario: Destroy dialog programmatically
- **WHEN** the caller invokes `destroy()` on the progress handle
- **THEN** the WebSocket subscription SHALL be cleaned up, the dialog SHALL be closed and removed from the DOM

#### Scenario: Close via Close button after completion
- **WHEN** the user clicks the Close button after a terminal event
- **THEN** the dialog SHALL be destroyed (WebSocket unsubscribed, dialog removed)

### Requirement: Alignment job queue and runtime limits
The server SHALL bound the alignment job queue to `maxQueued` waiting jobs (default 20, env `MAUVE_MAX_QUEUED`) and SHALL limit each job process to `timeoutMs` of runtime (default 2 hours, env `MAUVE_JOB_TIMEOUT_MS`). A timed-out job SHALL send a `failed` progress event to connected WebSocket clients. When all concurrent slots are busy and the queue is full, `POST /api/align` SHALL return HTTP 429 with an `error` message and SHALL NOT create a job or job directory. When a running job exceeds the time limit, the server SHALL send SIGTERM to the process, send SIGKILL if it has not exited after a 5-second grace period, and mark the job `failed` with error `Job exceeded time limit`. The job's slot SHALL be released once, when the process exits, and the next queued job SHALL then start.

#### Scenario: Submit while the queue is full
- **WHEN** `maxConcurrent` jobs are running, `maxQueued` jobs are queued, and a new job is submitted
- **THEN** the server SHALL return HTTP 429 and SHALL NOT create a job directory

#### Scenario: Job exceeds the time limit
- **WHEN** a running job's process runs longer than `timeoutMs`
- **THEN** the server SHALL kill the process, set the job status to `failed` with error `Job exceeded time limit`, and start the next queued job once the process has exited

