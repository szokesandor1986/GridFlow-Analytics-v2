# GridFlow v3 – parallel development handoff

Branch: `development/gridflow-parallel`, based on `3e26e9fd1c4c935281d1879dd9372cf7eac51b65` of `development/gridflow-visual`.

## Completed (committed, integration not yet verified)
- `4d433bd`: GFDay.energySummary integrates unique valid hourly MW values into MWh, separates positive and negative hourly net exchange, counts negative hourly average prices. Missing data remains null; no extrapolation.
- `b9abf1f`: bilingual daily energy KPI cards in gfnow.js with per-metric coverage and partial-day labels.
- Added six regression assertions to tests/test_gfday.js for missing, zero, duplicates, imports, exports and negative prices.

## Next
1. Save Codex local changes on its original branch before integration. Do not overwrite them.
2. Review/cherry-pick the parallel commits in order, resolve any conflicts in gfnow.js and tests without losing either feature set.
3. Run `node tests/test_gfday.js`, syntax checks, and existing browser integration on merged development state. Verify HU/EN, partial days, DEMO labels, 23/25-hour days and mobile layout. No test run claimed yet.
4. Continue remaining approved v3 requirements in AGENTS.md; retain detailed existing SVG scenes and data pipelines. No repeat full audit, no deployment or main merge without permission.

No database changes, data recollection, or production publication performed.

## Validation follow-up
- `846aed1`: isolated push-triggered CI workflow, read-only permissions, no deployment; checks gfday/gfnow syntax and runs test_gfday.js.
- `7d0d71c`: solar generation share observations require all eight generation groups.
- `1d2f6c1`: regression assertion for incomplete generation mix.
- Check latest parallel-validation workflow result before integration; browser tests remain outstanding.

## Daily generation mix
- Previous CI runs 49033101444, 49033115681, 49033118889, 49033131918 verified successful.
- `3e567f8`: generationSummary integrates technology-specific MWh, calculates shares on identical complete nonnegative eight-group hours, excludes duplicate timestamps, reports observed hourly load extrema and coverage.
- `b2fcf2d`: bilingual responsive mix strip, eight technology rows and UTC/local load extrema. Shares and individual energy sums intentionally have separate coverage bases.
- Added nine regression assertions. Latest CI and browser layout still require verification. No deploy.

## Visual refinement – substation
- Latest daily generation package CI runs 49033243801, 49033279896, 49033307774, 49033313026 all verified successful (unit/syntax only).
- `1089259`: editable axonometric substation SVG with six selectable equipment groups, HU/EN detail text and keyboard support. Conceptual layout only, not a real station, live values or switching instructions.
- `1645363`: index loads the standalone scene script; `28d2114`: integrated before the existing single-line view in GFEngineering's substation mode. Both remain available. When merging Codex local scene changes, preserve its richer scene selector and add GFIsoSubstation.mount at the substation view, rather than overwriting either implementation.
- Next: visual verification, then improve existing CCGT/nuclear/solar/wind/storage scenes; do not expand unrelated KPI sections. User wants substantial changes disclosed before implementation, routine fixes autonomous. No deploy/main merge.
