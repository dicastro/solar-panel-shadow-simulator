# Solar Production Model

## Overview

Each simulation step goes through the same stages:

1. Sun position
2. Light reaching each panel, split into direct and diffuse
3. Zones in shade (see [Shadow detection](shadow-detection.md))
4. Current that each bypass-diode column can deliver
5. Operating point of each string, chosen by the inverter's MPPT
6. System losses

The [concepts guide](../../public/docs/concepts-guide.en.html) explains the electrical concepts behind this model (zones, bypass diodes, strings, MPPT and optimizers) without assuming prior knowledge.

The annual simulation offers two sources for the light:

| Model | Requires network | Interval options | Year support |
|---|---|---|---|
| Geometric (clear-sky) | No | 15, 30, 60 min | Current + past 5 years |
| Open-Meteo (real weather) | Yes | 60 min only | Past 5 years |

`SolarEngine` and `StringEngine` (`src/engine/`) are shared by the annual simulation and the instant production readout of the 3D view. The readout always uses the geometric model and leaves out temperature and system losses.

## 1. Sun position

Sun altitude and azimuth are computed using [SunCalc](https://github.com/mourner/suncalc) from the installation's GPS coordinates and a UTC timestamp. The annual simulation uses the **midpoint** of each interval, which represents the whole interval better than its start. Steps where `altitude ≤ 0` (sun below the horizon) produce zero power and skip raycasting entirely.

The sun direction vector in Three.js space:

```
x =  cos(altitude) × sin(−azimuth)
y =  sin(altitude)
z =  cos(altitude) × cos(azimuth)
```

The angle at which the sun hits a panel is captured by Lambert's cosine law:

```
incidenceFactor = max(0, dot(sunDirection, panelNormal))
```

It equals 1 when the sun is perpendicular to the panel and 0 when the sun is parallel to or behind it.

## 2. Light reaching the panel

Light is expressed as a fraction of 1000 W/m², the irradiance at which panels are rated (Standard Test Conditions, STC). Direct and diffuse light are kept separate because **shade only blocks the direct part**.

### Geometric model (clear-sky)

```
direct  = incidenceFactor
diffuse = 0
```

This model assumes a constant direct irradiance of 1000 W/m² whenever the sun is up. It overestimates annual production considerably, so it is useful to compare layouts, not to predict energy.

### Open-Meteo model

Real hourly data is converted to plane-of-array (POA) irradiance, the light that reaches the tilted surface of the panel:

```
GHI     = DNI × sin(altitude) + DHI
direct  = DNI × incidenceFactor / 1000
diffuse = (DHI × skyViewFactor + GHI × groundAlbedo × groundViewFactor) / 1000
```

| Term | Meaning |
|---|---|
| DNI | Direct Normal Irradiance: beam radiation on a surface perpendicular to the sun |
| DHI | Diffuse Horizontal Irradiance: scattered sky radiation on a horizontal surface |
| GHI | Global Horizontal Irradiance: all the light reaching a horizontal surface |
| `skyViewFactor` | `(1 + cos(tilt)) / 2`: fraction of the sky seen by the panel. 1 when flat, 0.5 when vertical |
| `groundViewFactor` | `(1 − cos(tilt)) / 2`: fraction of its view occupied by the ground. 0 when flat, 0.5 when vertical |
| `groundAlbedo` | Fraction of the light reflected by the ground. Configurable in `site`, 0.20 by default |

Open-Meteo labels each hourly average with the **end** of its hour, so the step that covers 10:00–11:00 reads the value labelled 11:00.

### Simplifications

- The sky is assumed to be equally bright in all directions (isotropic model). This slightly underestimates diffuse light on clear days.
- Walls and other panels do not reduce the diffuse light.

## 3. Temperature correction

Silicon cells lose voltage, and therefore power, as they get hotter. Cell temperature is estimated with the NOCT model:

```
T_cell            = T_ambient + (NOCT − 20) / 800 × POA
temperatureFactor = max(0, 1 + γ × (T_cell − 25))
```

Where:
- `T_ambient` is the hourly ambient temperature from Open-Meteo (°C)
- `NOCT` is the Nominal Operating Cell Temperature from the panel datasheet (typically 44–48°C). 20°C and 800 W/m² are its reference conditions
- `POA` is the total light on the unshaded panel (W/m²)
- `γ` is the temperature coefficient (typically −0.004 /°C for monocrystalline silicon)

At 25°C the factor is 1 (no correction). At 50°C with γ = −0.004 it is 0.90 (10% reduction). It is applied to both the power and the voltage of the panel. The geometric model has no temperature data and applies no correction.

## 4. Panel: zones and bypass diodes

The zones of a panel are a grid, defined with the panel upright:

- **Columns** are wired in series. Each one has its own bypass diode.
- **Rows** are the parts of a column, wired in parallel: 1 in a full-cell panel, 2 in a half-cut panel.

In series the current is shared and the voltages add up. In parallel it is the opposite. A shaded zone therefore lowers the current of its column instead of cutting it off. `StringEngine.toDiodeGroups` describes each column with three values:

```
current    = direct × (litZones / rows) + diffuse       fraction of the rated current
ratedPower = peakPower / columns × temperatureFactor
voltage    = maxPowerVoltage / columns × temperatureFactor
```

For example, with only direct light at full intensity, a column of a half-cut panel with one of its two zones in shade delivers half of its rated current.

## 5. String: one current for all

All panels of a string without an optimizer carry the same current. The columns unable to deliver it are skipped by their bypass diode, and contribute neither power nor voltage:

```
activeColumns = columns where column.current ≥ current
power         = Σ ratedPower × current
voltage       = Σ voltage
```

### Maximum power point

The inverter's MPPT looks for the current that gives the most power. Between two consecutive column currents, the set of active columns does not change and power grows with current. So the maximum is always at one of the columns' own currents, and only those need to be checked. There is no sweep and no step size to tune.

Example: nine half-cut panels of 40 V and 10 A, one of them with its lower half in shade.

| Current | Active panels | Voltage | Power |
|---|---|---|---|
| 5 A | 9 | 360 V | 1800 W |
| 10 A | 8 | 320 V | **3200 W** |

The inverter works at 10 A and the diodes of the shaded panel skip it. One shaded panel does not drag the rest of the string down.

`inverter.mppt` selects how the point is chosen. The strategies are in `MPPT_STRATEGIES`:

| Value | Behaviour |
|---|---|
| `optimistic` | Always finds the best point. A real inverter may settle on a worse one when a string is partially shaded |

### Voltage range

`inverter.mpptVoltageRange` limits the points the inverter can use:

```
voltage < min   →  power = 0
voltage > max   →  power × max / voltage
```

Above the range, the inverter holds the string at the top of the range, away from its best point.

### Optimizers

A panel with an optimizer works at its own best current, whatever the rest of the string does. It is still connected to its string, so its voltage counts for the voltage range. In a string where only some panels have an optimizer, the others still share their current.

### Simplifications

- Each string is assumed to have its own MPPT input.
- The voltage of a column does not depend on its current, and diodes have no voltage drop of their own.

## 6. System losses

Applied to the power of every panel in the annual simulation:

```
effectivePower = panelPower × inverter.efficiency × (1 − wiringLoss)
```

`inverter.efficiency` (default 0.97) and `wiringLoss` (default 0.02) are configurable.

## 7. Energy accumulation

Each simulation time step produces a power value (kW) per panel. It is integrated to energy:

```
energyKwh = powerKw × (intervalMinutes / 60)
```

Results are accumulated per panel in a `[month][dayOfMonth][hourOfDay]` bucket indexed by the UTC time at which the interval starts. The results panel converts UTC hours to local time for display.
