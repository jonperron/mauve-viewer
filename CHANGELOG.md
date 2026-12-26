# Changelog

## [0.6.6](https://github.com/jonperron/mauve-viewer/compare/0.6.5...0.6.6) (2026-12-26)


### Bug Fixes

* **alignment:** validate types and ranges of POST /api/align input ([#120](https://github.com/jonperron/mauve-viewer/issues/120)) ([58efc2a](https://github.com/jonperron/mauve-viewer/commit/58efc2ae08c57d3091af70ad80edfe4943c1f700))
* **docker:** run the container as the unprivileged node user ([#117](https://github.com/jonperron/mauve-viewer/issues/117)) ([dc0c7c1](https://github.com/jonperron/mauve-viewer/commit/dc0c7c133b3a4d49da0587c8e91ac643a30897e2))
* **server:** bound job queue and runtime ([#121](https://github.com/jonperron/mauve-viewer/issues/121)) ([45188ec](https://github.com/jonperron/mauve-viewer/commit/45188eca1894751eb8eb5eafd007a4f9ad723b4a))
* **server:** raise request body limits to fit real genomes ([#122](https://github.com/jonperron/mauve-viewer/issues/122)) ([d049613](https://github.com/jonperron/mauve-viewer/commit/d0496138c3f9d97bcca628dd53971424325fba8b))
* **server:** send security headers on every response ([#119](https://github.com/jonperron/mauve-viewer/issues/119)) ([6c39f89](https://github.com/jonperron/mauve-viewer/commit/6c39f8934db4538ac5b140a237be0f59196a4c1b))

## [0.6.5](https://github.com/jonperron/mauve-viewer/compare/0.6.4...0.6.5) (2026-08-31)


### Bug Fixes

* add a mention about the data policy of the service ([#96](https://github.com/jonperron/mauve-viewer/issues/96)) ([4981247](https://github.com/jonperron/mauve-viewer/commit/49812478dfd51e3845a3b613baa33a535df01a14))

## [0.6.4](https://github.com/jonperron/mauve-viewer/compare/0.6.3...0.6.4) (2026-08-31)


### Bug Fixes

* update package lock ([#94](https://github.com/jonperron/mauve-viewer/issues/94)) ([8c45a72](https://github.com/jonperron/mauve-viewer/commit/8c45a723a81a403b25011aec4600b44a5e645ec3))

## [0.6.3](https://github.com/jonperron/mauve-viewer/compare/0.6.2...0.6.3) (2026-08-21)


### Bug Fixes

* **ci:** trigger docker build on release-please releases ([#91](https://github.com/jonperron/mauve-viewer/issues/91)) ([911a862](https://github.com/jonperron/mauve-viewer/commit/911a862ff2e0aadaea210dfc0a2048749b037f1a))

## [0.6.2](https://github.com/jonperron/mauve-viewer/compare/0.6.1...0.6.2) (2026-08-11)


### Bug Fixes

* **lib:** update fastify ([#89](https://github.com/jonperron/mauve-viewer/issues/89)) ([bd583c9](https://github.com/jonperron/mauve-viewer/commit/bd583c9398c484b89a6e61a2c41d80bbcb6fa402))

## [0.6.1](https://github.com/jonperron/mauve-viewer/compare/0.6.0...0.6.1) (2026-05-30)


### Bug Fixes

* **deployment:** fix deployment on clever cloud ([#81](https://github.com/jonperron/mauve-viewer/issues/81)) ([42bf5db](https://github.com/jonperron/mauve-viewer/commit/42bf5db9199628bf1e30e8c3532698cad2bba7d6))
* **release:** make release-please using semver ([#78](https://github.com/jonperron/mauve-viewer/issues/78)) ([ad1b698](https://github.com/jonperron/mauve-viewer/commit/ad1b698e25159f3004b406e1085210cc824118fc))

## [0.6.0](https://github.com/jonperron/mauve-viewer/compare/mauve-viewer-v0.5.0...mauve-viewer-v0.6.0) (2026-05-10)


### Features

* **agent:** add commit messages instructions ([b6b666e](https://github.com/jonperron/mauve-viewer/commit/b6b666e1fc7a5fbba3f65cd2cb6041ff26a4621c))
* **agent:** add commit messages instructions ([ec3be98](https://github.com/jonperron/mauve-viewer/commit/ec3be98bae36194c48c712c5829ec4c2860f25f9))
* **agent:** add new instruction to compare created feature with legacy ones to update plan ([e0253ba](https://github.com/jonperron/mauve-viewer/commit/e0253ba5e34af478268300cd8fb7e4c443856659))
* **agent:** add new instruction to compare created feature with legacy ones to update plan ([c4a3553](https://github.com/jonperron/mauve-viewer/commit/c4a355303cc2232270b83667cc984fe66db500e7))
* **agents:** bootstrap documentation instructions and subagents ([#40](https://github.com/jonperron/mauve-viewer/issues/40)) ([841e72d](https://github.com/jonperron/mauve-viewer/commit/841e72d11a302b994345b193c5ab477676e1c456))
* **agents:** setup minimal agent setup ([745f7c9](https://github.com/jonperron/mauve-viewer/commit/745f7c941c866c85210eb4fba30f6426e8f2b44c))
* **agents:** setup minimal agent setup ([435356c](https://github.com/jonperron/mauve-viewer/commit/435356ca69703d4d5ac1b540c440e1dde2e30644))
* **alignment:** add alignment parameter dialog ([#49](https://github.com/jonperron/mauve-viewer/issues/49)) ([641eb31](https://github.com/jonperron/mauve-viewer/commit/641eb31ea51c1872acac95932638d5bdab72cca2))
* **alignment:** add alignment progress dialog with real-time updates ([#50](https://github.com/jonperron/mauve-viewer/issues/50)) ([54cf8dc](https://github.com/jonperron/mauve-viewer/commit/54cf8dc42527dbec9e22967950d4562093a59d8f))
* **alignment:** add server API for genome alignment jobs ([#48](https://github.com/jonperron/mauve-viewer/issues/48)) ([f088079](https://github.com/jonperron/mauve-viewer/commit/f08807960f7682b78c370de3c6fa4c5b8fde720a))
* **alignment:** finalize server lifecycle and document genome alignment ([#52](https://github.com/jonperron/mauve-viewer/issues/52)) ([97becc8](https://github.com/jonperron/mauve-viewer/commit/97becc8f45085730449bb329ec11d81e961f6ebc))
* **analysis:** add rearrangement analysis modules ([#26](https://github.com/jonperron/mauve-viewer/issues/26)) ([0ba9832](https://github.com/jonperron/mauve-viewer/commit/0ba9832b665a5bc23956b6ddc409c207edcdb306))
* **analysis:** add SNP export from XMFA alignments ([#29](https://github.com/jonperron/mauve-viewer/issues/29)) ([1578560](https://github.com/jonperron/mauve-viewer/commit/157856000abf8e8ae453696027073d8f46b4e0f2))
* **binaries:** add mauve binaries to project ([#56](https://github.com/jonperron/mauve-viewer/issues/56)) ([4d5afc9](https://github.com/jonperron/mauve-viewer/commit/4d5afc93fc6d39f80ef235d72d00453342dfd536))
* **bootstrap:** minimal bootstrap of project and cicd ([c79bce8](https://github.com/jonperron/mauve-viewer/commit/c79bce8e8f3124f62775adc47e09d4507403d8ed))
* **bootstrap:** minimal bootstrap of project and cicd ([4cb9ec7](https://github.com/jonperron/mauve-viewer/commit/4cb9ec7517ba7d9825d609ed9a749da4e37c04d3))
* **contig-reorder:** add MCM configuration UI  ([#57](https://github.com/jonperron/mauve-viewer/issues/57)) ([c0611ab](https://github.com/jonperron/mauve-viewer/commit/c0611aba1c19f9cf33c7aa4a027a54aa9ad8bd59))
* **contig-reorder:** add MCM results display and server algorithm (phases 7.3–7.4) ([#58](https://github.com/jonperron/mauve-viewer/issues/58)) ([094a3b5](https://github.com/jonperron/mauve-viewer/commit/094a3b50685fe4df5238e1144729972098107eba))
* **contig-reordering:** add mcm reorder api client and api specs ([#53](https://github.com/jonperron/mauve-viewer/issues/53)) ([d9263d3](https://github.com/jonperron/mauve-viewer/commit/d9263d31f6c2173adceaa8371bf56aacae3b7a19))
* **display:** add advanced display mode ([#27](https://github.com/jonperron/mauve-viewer/issues/27)) ([981c03c](https://github.com/jonperron/mauve-viewer/commit/981c03c597acd5f9c10a24780a8bfa8ae4e721c7))
* **docker:** add dockerfile and build step in CI ([#21](https://github.com/jonperron/mauve-viewer/issues/21)) ([8a73c9e](https://github.com/jonperron/mauve-viewer/commit/8a73c9efc7ced5f6b7802950add3ae8495350559))
* **export:** add CDS error detection and export ([#36](https://github.com/jonperron/mauve-viewer/issues/36)) ([92ac809](https://github.com/jonperron/mauve-viewer/commit/92ac8098f6694950b0ccde88a613c4b4d6e268a4))
* **export:** add export UI with config dialogs and summary wiring ([#38](https://github.com/jonperron/mauve-viewer/issues/38)) ([aa34811](https://github.com/jonperron/mauve-viewer/commit/aa348112634ddb14089d8ac5f85313f5eb805967))
* **export:** add gap export from alignment data ([#30](https://github.com/jonperron/mauve-viewer/issues/30)) ([b751e98](https://github.com/jonperron/mauve-viewer/commit/b751e98c69162fd84037b241d6d2c167e7ab0465))
* **export:** add identity matrix export ([#34](https://github.com/jonperron/mauve-viewer/issues/34)) ([5bea0ef](https://github.com/jonperron/mauve-viewer/commit/5bea0effe303ba8ea3b8222a9ee0aa9c78628232))
* **export:** add permutation export for rearrangement analysis tools ([#31](https://github.com/jonperron/mauve-viewer/issues/31)) ([5d0231c](https://github.com/jonperron/mauve-viewer/commit/5d0231cdee5b1540b7ac295ff5bbce504ff4c0d0))
* **export:** add positional homolog export ([#33](https://github.com/jonperron/mauve-viewer/issues/33)) ([b8502e8](https://github.com/jonperron/mauve-viewer/commit/b8502e83a03717b96dcd455b49b535ec0c25394c))
* **export:** add summary pipeline for batch analysis outputs ([#37](https://github.com/jonperron/mauve-viewer/issues/37)) ([7129a94](https://github.com/jonperron/mauve-viewer/commit/7129a944e6e705be5cf161eae064203b8dcd7a8d))
* **formats:** add FASTA, JSON LCB parsers and format auto-detection ([#16](https://github.com/jonperron/mauve-viewer/issues/16)) ([36f89af](https://github.com/jonperron/mauve-viewer/commit/36f89afa5770324e37ff6033477959327996dcac))
* **import:** improve max file size to 1 GB ([#70](https://github.com/jonperron/mauve-viewer/issues/70)) ([9a253f8](https://github.com/jonperron/mauve-viewer/commit/9a253f894db811a4466103e5a14c4c1a9f2bcc8d))
* **parsers:** add phase 1 format parsers and loading routes ([#22](https://github.com/jonperron/mauve-viewer/issues/22)) ([08e55e3](https://github.com/jonperron/mauve-viewer/commit/08e55e38be4e6a752b4ecfd34af31c57786caf3a))
* **release:** add release please action with basic config ([#75](https://github.com/jonperron/mauve-viewer/issues/75)) ([95b7e8d](https://github.com/jonperron/mauve-viewer/commit/95b7e8d0cc4574abb5452df5690cb38692420d76))
* **scoring:** add assembly scoring report dialog and TSV export ([#66](https://github.com/jonperron/mauve-viewer/issues/66)) ([7514574](https://github.com/jonperron/mauve-viewer/commit/7514574d59afff2473a332ea7e4dcb6a7bbfc8c7))
* **scoring:** add assembly scoring REST API and client (phase 8.1) ([#59](https://github.com/jonperron/mauve-viewer/issues/59)) ([b41073c](https://github.com/jonperron/mauve-viewer/commit/b41073c2b95d594fd9b5cb01e2d17d886680388d))
* **scoring:** add structural metrics for assembly quality scoring ([#60](https://github.com/jonperron/mauve-viewer/issues/60)) ([7d8e015](https://github.com/jonperron/mauve-viewer/commit/7d8e01532f7d756876f0b6be9a0137f6216c6c77))
* **scoring:** implement contig size statistics (N50, N90, min, max) ([#65](https://github.com/jonperron/mauve-viewer/issues/65)) ([1e7303a](https://github.com/jonperron/mauve-viewer/commit/1e7303ad3ce5b3569a0f249b767cd2a337df3feb))
* **scoring:** implement sequence-level assembly quality metrics ([#63](https://github.com/jonperron/mauve-viewer/issues/63)) ([2505247](https://github.com/jonperron/mauve-viewer/commit/250524751b9161d66d9db3e5abd15c9cf6f3fc92))
* **server:** add fastify server and production build pipeline ([#45](https://github.com/jonperron/mauve-viewer/issues/45)) ([9a9830e](https://github.com/jonperron/mauve-viewer/commit/9a9830ea63eb8eb75232e1a81d2ed5ce92e21983))
* **server:** add MCM REST API client (phase 7.1) ([#55](https://github.com/jonperron/mauve-viewer/issues/55)) ([bb3ee10](https://github.com/jonperron/mauve-viewer/commit/bb3ee10d418f78c8344c82d56de36bbb5f382d01))
* **specs:** generate migration specs using openspec ([f9e7f97](https://github.com/jonperron/mauve-viewer/commit/f9e7f97a5b401bc4e054904f41086640f7c4c1d2))
* **specs:** generate migration specs using openspec ([6971c0f](https://github.com/jonperron/mauve-viewer/commit/6971c0fa0bcd1a799c208853b0453a49c89d3ac6))
* **viewer:** add Analysis menu with Align Genomes and Order Contigs ([#64](https://github.com/jonperron/mauve-viewer/issues/64)) ([2c96615](https://github.com/jonperron/mauve-viewer/commit/2c96615613e000b273778aec38ce2a476aaf3180))
* **viewer:** add annotations display and match legacy visual layout ([#13](https://github.com/jonperron/mauve-viewer/issues/13)) ([cbb5761](https://github.com/jonperron/mauve-viewer/commit/cbb576127eaa88b6a50f661f4d0616b302fcb3de))
* **viewer:** add color scheme system with 6 HSB-based schemes ([#17](https://github.com/jonperron/mauve-viewer/issues/17)) ([92cc285](https://github.com/jonperron/mauve-viewer/commit/92cc2859c129f721725566e3f7dfed2a2bc759ae))
* **viewer:** add database cross-reference links in feature tooltip ([#67](https://github.com/jonperron/mauve-viewer/issues/67)) ([c80286c](https://github.com/jonperron/mauve-viewer/commit/c80286cbb90d8bb918aae54e22f51087279afa3c))
* **viewer:** add keyboard shortcuts help panel ([#28](https://github.com/jonperron/mauve-viewer/issues/28)) ([0265c95](https://github.com/jonperron/mauve-viewer/commit/0265c95f98a48683da7a40692150c6377ed73727))
* **viewer:** add LCB weight slider for real-time filtering (phase 6.4) ([#51](https://github.com/jonperron/mauve-viewer/issues/51)) ([42efd57](https://github.com/jonperron/mauve-viewer/commit/42efd57ab80055a42bd625b71edeeb8317bbc1cd))
* **viewer:** add navigation toolbar with zoom/pan/reset buttons ([371897b](https://github.com/jonperron/mauve-viewer/commit/371897b454b79b7d408ea9d2c02e1c15e9d4a886))
* **viewer:** add options panel with display toggles ([#15](https://github.com/jonperron/mauve-viewer/issues/15)) ([564f6a0](https://github.com/jonperron/mauve-viewer/commit/564f6a04f29fde7b2566df04c45dc9442802ddaf))
* **viewer:** add region selection, image export, print support, and sequence navigator ([#19](https://github.com/jonperron/mauve-viewer/issues/19)) ([67a2111](https://github.com/jonperron/mauve-viewer/commit/67a2111480a7ff7152e33685d5381325c5d5139d))
* **viewer:** add region zoom utility and persist selection highlight ([#39](https://github.com/jonperron/mauve-viewer/issues/39)) ([02006d8](https://github.com/jonperron/mauve-viewer/commit/02006d8cde2e4e1186741826f990eaccdaa032c7))
* **viewer:** add Score Assembly action to Analysis menu ([#73](https://github.com/jonperron/mauve-viewer/issues/73)) ([f77652c](https://github.com/jonperron/mauve-viewer/commit/f77652c5191628a6546293307fc890d60981e39a))
* **viewer:** add track management with reordering, reference change, and hide/show ([#12](https://github.com/jonperron/mauve-viewer/issues/12)) ([6306378](https://github.com/jonperron/mauve-viewer/commit/630637823df8ee9623af838338831604f48d79a6))
* **viewer:** add zoom, cursor, and click-to-align interactions ([dba0848](https://github.com/jonperron/mauve-viewer/commit/dba08482cde012768dfd0e18b4f87bfec7b7a4ed))
* **viewer:** enrich json genome labels and improve xmfa fallback ([#23](https://github.com/jonperron/mauve-viewer/issues/23)) ([d9350c4](https://github.com/jonperron/mauve-viewer/commit/d9350c47fffc060571484909986f303faae20770))
* **vite:** update vite and vitest to latest versions ([#62](https://github.com/jonperron/mauve-viewer/issues/62)) ([749c726](https://github.com/jonperron/mauve-viewer/commit/749c726915da19b4ca62b3c6e0a80dd576517048))
* **xmfa:** implement xmfa viewer with basic d3 display ([0d7c656](https://github.com/jonperron/mauve-viewer/commit/0d7c65692552466cdd1466252c96a037398daed8))


### Bug Fixes

* **annotations:** use 0-based genome index for annotation mapping ([#25](https://github.com/jonperron/mauve-viewer/issues/25)) ([304f2d1](https://github.com/jonperron/mauve-viewer/commit/304f2d136b36d4fa80e32509350566d6e1a43aaa))
* **ci:** fix ci by allowing legacy-peer-deps ([656994a](https://github.com/jonperron/mauve-viewer/commit/656994a48471b7d2dfce1ea3d58f4728aaef936b))
* **ci:** fix github ci ([6562167](https://github.com/jonperron/mauve-viewer/commit/6562167c143f170c99dc6c310b44b82e76cae54e))
* **ci:** fix github ci ([6375074](https://github.com/jonperron/mauve-viewer/commit/63750747cd165464ce42bdecdb0bb79b48572ed7))
* **dockerfile:** fix ts issues preventing Docker to be built ([#68](https://github.com/jonperron/mauve-viewer/issues/68)) ([a2efd92](https://github.com/jonperron/mauve-viewer/commit/a2efd921fef62be28d11e0b85a524a103a47cdf4))
* **security:** update fastify static ([#47](https://github.com/jonperron/mauve-viewer/issues/47)) ([c5f67c1](https://github.com/jonperron/mauve-viewer/commit/c5f67c14af570bfb2bbacd8e48ef6751d0514cab))
* **style:** fix score assembly style ([#74](https://github.com/jonperron/mauve-viewer/issues/74)) ([0fe3ab7](https://github.com/jonperron/mauve-viewer/commit/0fe3ab71c49dee83a15e0c7ebca919601fc908cf))
* **viewer:** change sequence navigator shortcut from Ctrl+I to Ctrl+G ([#43](https://github.com/jonperron/mauve-viewer/issues/43)) ([6acf324](https://github.com/jonperron/mauve-viewer/commit/6acf3242ab861fca34627990b61dbd8e9080b2e1))
* **zoom:** prevent scrolling to negative values ([#14](https://github.com/jonperron/mauve-viewer/issues/14)) ([cd2a734](https://github.com/jonperron/mauve-viewer/commit/cd2a7342e45c0fe31c7d272462d446446c24ff97))
