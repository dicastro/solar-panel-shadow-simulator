# Annual Simulation

## Overview

The annual simulation steps through every N-minute interval of a full year, casts shadow rays at the midpoint of each one for all panels in a setup, and accumulates energy (kWh) and shadow fraction data. Results are stored in IndexedDB and displayed in the results panel.

## Web Worker architecture

The simulation runs in a dedicated Web Worker (`src/workers/AnnualSimulation.worker.ts`) to avoid blocking the main thread. Three.js math classes, SunCalc, and the BVH raycaster all work correctly in a worker context — they have no DOM or WebGL dependencies.

**Lifecycle of a run:**

1. Main thread checks IndexedDB for a valid stored result (see [Cache strategy](#cache-strategy))
2. If there is one: it is shown immediately, no worker spawned
3. If not: a worker is spawned per setup and receives a `run` message with the serialised payload
4. Each worker emits `progress` messages every 100 steps
5. Each worker emits a `result` message when complete and is terminated
6. When all setups are complete, the main thread persists them together to IndexedDB

**Worker count:**

```
workerCount = max(1, hardwareConcurrency − 1)
```

One core is always kept free for the main thread. If there are more setups than workers, the remainder are queued and dispatched as workers become free.

## Irradiance providers

The `IrradianceProvider` interface abstracts the irradiance data source:

```typescript
interface IrradianceProvider {
  getHourlyWeatherData(lat, lon, year): Promise<HourlyWeatherData | null>
}
```

| Provider | Class | Behaviour |
|---|---|---|
| `geometric` | `GeometricIrradianceProvider` | Returns `null` → worker uses clear-sky model |
| `open-meteo` | `OpenMeteoIrradianceProvider` | Fetches hourly DNI, DHI, temperature from Open-Meteo API |

Weather data is fetched on the main thread before workers are spawned, so all workers for the same run receive the same data. Each worker receives its own copy of the typed arrays (transferred zero-copy).

**Open-Meteo API:**

```
GET https://archive-api.open-meteo.com/v1/archive
?latitude=40.42&longitude=-3.70
&start_date=2024-01-01&end_date=2024-12-31
&hourly=direct_normal_irradiance,diffuse_radiation,temperature_2m
&timezone=UTC
```

Returns 8760 (or 8784 on leap years) hourly values. Each irradiance value is the average of the hour that **ends** at its label, so the step that starts at hour `h` reads the value `h + 1`. Available only for completed past years.

## Cache strategy

Each stored result holds all the setups of a run. Its key captures the parameters chosen in the interface:

```typescript
interface SimulationCacheKey {
  year: number;
  intervalMinutes: number;
  irradianceSource: IrradianceSource;
  density: Grid;        // sample points per zone
  threshold: number;
}
```

The final cache key is `FNV-1a(JSON.stringify(cacheKey))` — an 8-character hex string used as the IndexedDB record key.

**FNV-1a** (Fowler–Noll–Vo) was chosen because it fits in ~10 lines with no dependencies, is public domain, and 32-bit output produces compact 8-character hex strings.

The configuration is not part of the key. Each result stores a `simulationInputHash` instead, a hash of every configuration field that affects the calculation:

- **Same key and same hash**: the stored result is reused.
- **Same key and different hash**: the result is marked as outdated in the results panel, and running the simulation again overwrites it.

## Output data model

Results are stored per-panel, per-bucket:

```
energyKwh         [month 0-11][dayOfMonth 0-30][hourOfDay 0-23]   kWh
shadeFraction     [month][dayOfMonth][hourOfDay]                   0–1
zoneShadeFraction [zone][month][dayOfMonth][hourOfDay]             0–1
```

Zones are ordered by column and then by row, as laid out by `PanelZoneUtils` (A1, A2, B1...). All buckets use UTC time. Days beyond the actual month length (e.g. index 30 in February) are always 0.

Monthly totals (`monthlyTotalKwh[0..11]`) and the annual total are pre-computed and stored alongside the per-bucket data to avoid recomputing them every time a chart renders.

## IndexedDB storage

| Database | Version | Store | Key |
|---|---|---|---|
| `solar-simulator` | 2 | `simulation-results` | `cacheKey` hash |
| `solar-simulator-irradiance` | 2 | `irradiance-cache` | `{source}:{lat4dp}:{lon4dp}:{year}` |

When the shape of the stored data changes, the database version is increased. The store is then dropped and recreated on first access, in the `onupgradeneeded` handler.

Open-Meteo irradiance data covers completed past years with immutable reanalysis data, so cached entries never expire.

## Progress reporting

Each worker reports progress every 100 time steps. The main thread applies an exponential moving average (EMA, α = 0.2) to smooth the remaining-time estimate:

```
smoothedRemaining = 0.2 × rawRemaining + 0.8 × previousSmoothed
```

The ETA is displayed only after 5% completion to avoid wildly inaccurate early estimates.
