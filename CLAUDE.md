# CLAUDE.md — Solar Panel Shadow Simulator

Browser-only React + TypeScript + Vite app that estimates the production of a rooftop solar installation, shadows included. Deployed to GitHub Pages on every push to `main`. There is no backend.

## Commands

- `npm run dev`: run the app locally
- `npm run build`: type-check and build
- `npm run lint`: lint

There are no automated tests. Check changes with the build and by using the app.

## How to work

- Git is read-only: the user reviews, commits and pushes. End every completed change with a concise commit message in the style of the recent ones (`git log --oneline -10`).
- Ask before starting a refactor that the task doesn't need.
- Update the documentation once the user has confirmed the code changes.

## Code standards

- All decisions must be defensible to an expert in the tech stack.
- Code, comments and technical documentation in English. Guides and interface texts in English and Spanish.
- Comments explain why, not what, and never mention past states or refactors. Avoid section-marker comments.
- Follow the existing patterns instead of introducing new conventions.
- Place fields where they belong conceptually, not in catch-all objects.
- One responsibility per module and function. Split a large one before adding to it.

## Architecture

- **Factories** (`src/factory/`) turn the configuration into plain immutable objects. React components only draw the `renderData` they receive.
- **Panel attributes** are resolved once, in `PanelOverrideResolver`: panel override > array > setup defaults.
- **Panel zones** are a grid: columns are bypass diodes in series, rows are the parts of a column in parallel. `PanelZoneUtils` is the only place that lays them out, for the 3D view, the heat maps and the PDF.
- **Production**: `SolarEngine` (sun and zones in shade) and `StringEngine` (diodes, strings, MPPT and optimizers) are shared by the instant readout and the annual simulation.
- **Annual simulation** runs in one Web Worker per setup (`src/workers/`), started from `useAnnualSimulation`. `simulationStopFlag` discards worker messages as soon as the user stops it.
- **Configuration** is validated with ajv (`ConfigValidator`, kept in sync by hand with `src/types/config.ts`) and stored in the Origin Private File System.
- **Functional validations** live in `src/validation/`: add a file and register it in `index.ts`.
- **Results and weather data** are stored in IndexedDB (`src/db/`). Change the database version when the shape of the results changes.
- **Rendering and simulation have separate** point density and threshold settings.
- **Store**: zustand slices in `src/store/slices/`, combined in `useAppStore`.
- **PDF reports** are drawn with jsPDF and ECharts in `src/pdf/`, without html2canvas.

## Documentation

Update every place a change affects, merging with what is there:

- `README.md`: public overview. Only implemented features
- `doc/technical/`: coordinate system, production model, shadow detection, annual simulation
- `doc/functional/`: configuration reference
- `public/docs/`: concepts, configuration, 3D view and simulation guides for users, in English and Spanish
