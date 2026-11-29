# CheckDown

Walkdown punch-checklist app for piping ISOs. Upload ISO PDFs (one ISO, a group of ISOs, or a full test-pack file), walk the line sheet by sheet, mark each spool, fitting, valve, support and weld as matching the ISO or not, and collect the mismatches as a punch report.

## Stack

- Static site, no build step, no framework: vanilla ES modules + CSS variables.
- PDF reading with PDF.js v3 (vendored, `docs/pdf.min.js` + worker). Everything runs client-side; parsed data and review marks stay in the browser (IndexedDB). No ISO or project data ever goes into this repo.
- English + Arabic (RTL), light/dark themes, palettes via `data-theme` / `data-palette`.

## Layout

- `docs/index.html` — shell
- `docs/css/app.css` — tokens (Instinct + blue palettes, light/dark) and components
- `docs/js/i18n.js` — EN/AR strings
- `docs/js/store.js` — IndexedDB + settings
- `docs/js/parser.js` — ISO PDF parser (pure functions, testable in Node)
- `docs/js/views.js` — screens: packs, sub-areas, ISOs, sheet checklist, punch report
- `docs/js/main.js` — boot, hash router, import flow

## Run

GitHub Pages serves `docs/`. Any static server works too.

## Data

Users upload their own ISOs in the browser. `.gitignore` blocks ISO files and spreadsheets.
