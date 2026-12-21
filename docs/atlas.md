# Discipline Atlas

Open /zh/, /en/ or /ja/. The homepage and all chart pages are static Vue routes. The [migration table](atlas-migration.csv) lists the original entry points and the new destinations. The previous homepage remains at /classic and the catalogue remains at /charts.

## Reader

The catalogue joins the 20 metric IDs to the existing V2 definitions. Search and both indexes resolve to the same chart route. The archive reuses the original chart views, source data and notes. Wikipedia and earlier OpenAlex studies retain their existing routes. Names without a reviewed translation use their original OpenAlex label. Historical source notes remain in their original language.

For example, open [/en/charts/openalex/normalized?g=0&layer=c0&at=1998](/en/charts/openalex/normalized?g=0&layer=c0&at=1998). Focus the plot or a legend button and press the right arrow. Chemistry replaces Medicine in first place. The ranking compares full values before formatting. Hidden rows are recoverable at the bottom, ties share competition rank and missing values have no rank.

The URL contains the snapshot version, work group, layer, subject or target IDs, reference, global series, selected year, field, bin, visibility, pin, table mode, precision mode and layout. Read the snapshot version before comparing links. CD5 uses publication cohorts through 2020. Other series include the partial year 2026. CSV exports all selected series including hidden rows, with empty cells for missing values. Reachability and its standard error export as ratios.

## Reproduce

Use a maintained Node 22 or 24 release. Run npm ci, npm run lint, npm test and npm run build. The optional OPENALEX_V2_AUDIT directory enables the source-data test. A normal build needs no private data source. Keep the existing [static verification](openalex-v2-static.md) and [display precision rules](openalex-v2-precision.md).

The precision supplement contains only the plotted columns with nonzero rounding differences in the original display audit, including the BFS errors. It restores the original values for Hnorm, both tail exponents, reachability, mean distance and both errors. Each 16-label block is fetched on demand. Other plotted columns already retain the source values. Data are never derived from formatted strings.

To reproduce the supplement in an empty target directory, run `node scripts/openalex/precision.mjs <verified-export-root> <rc2d8-display-directory>`. The first argument is the directory containing checksums.json and web. This validates the locked source manifest and every input digest and checks every result against its displayed counterpart. The no-argument build check verifies the supplement manifest and all 300 file digests. For a new snapshot, version both roots together, rerun the source and rounding audits and review both fingerprints before switching the references. [Wikipedia hashes](atlas-wikipedia.sha256) cover the Windows checkout and its corresponding static output. A change of checkout line endings may change these text-file hashes. The Git blobs remain unchanged.

## Release checks

Build from a clean checkout. Confirm the file budget, direct refresh on a chart route, both language switches, version metadata, old chart links, CSV values, ranked legend and missing-value gaps. The branch uses the Pages skip prefix until acceptance. After approval use a release commit without the skip prefix. Confirm the production status and domain before announcing availability. For recovery use the previous successful production deployment in Pages, then revert the release in Git so the next build reproduces it.

## Browser checks

See the [desktop and mobile screenshots](screenshots/atlas) in all three languages. A clean Windows build at c00e8f3 produced 16,895 files (1,609,220,110 bytes), the largest 2,179,456 bytes. The initial ten-discipline comparison read 13 JSON files (170,754 bytes before transport compression). All 37 tests ran with the original audit directory enabled.
