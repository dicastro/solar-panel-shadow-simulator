# Documentation

This folder contains technical and functional documentation for the Solar Panel Shadow Simulator.

## Technical documentation

- [Coordinate system](technical/coordinate-system.md) — 3D scene coordinates, azimuth convention, SW corner reference point, rotation order
- [Solar production model](technical/solar-production-model.md) — light reaching the panels, temperature correction, bypass diodes, strings, MPPT, optimizers, system losses
- [Shadow detection](technical/shadow-detection.md) — raycasting technique, BVH acceleration, sample points, zone threshold
- [Annual simulation](technical/annual-simulation.md) — web worker architecture, irradiance providers, cache strategy, output data model

## Functional documentation

- [Configuration reference](functional/configuration-reference.md) — complete field-by-field reference for `config.json`

## User guides

Guides with diagrams and examples, served by the application itself:

- Concepts ([English](../public/docs/concepts-guide.en.html), [Spanish](../public/docs/concepts-guide.es.html)) — how a solar installation produces and how shade affects it
- Configuration ([English](../public/docs/configuration-guide.en.html), [Spanish](../public/docs/configuration-guide.es.html))
- 3D view ([English](../public/docs/render-guide.en.html), [Spanish](../public/docs/render-guide.es.html))
- Annual simulation ([English](../public/docs/simulation-guide.en.html), [Spanish](../public/docs/simulation-guide.es.html))
