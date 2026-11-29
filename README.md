# CheckDown

A small web app for checking a test pack circuit on site (walkdown).

Upload an ISO, get a checklist per spool, fitting, valve, support and weld, mark each item as matching or not matching the ISO, and collect the mismatches as punch items in a report.

## Status

Early structure only. The page in `docs/` is a placeholder with three sections: upload ISO, checklist, punch report.

## Plan

1. Pilot with one ISO.
2. Mockup for approval before building the real checklist.
3. Checklist per item type, match / not match marking, punch report export.

## Data

Users upload their own ISOs in the browser. No ISO or project data is stored in this repo. `.gitignore` blocks ISO files and spreadsheets.

## Run

Static site. Open `docs/index.html`, or serve the `docs/` folder with GitHub Pages.
