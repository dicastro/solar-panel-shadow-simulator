# Shadow Detection

## Raycasting

For each simulation time step where the sun is above the horizon, the simulator casts rays from sample points on each panel toward the sun. A panel zone is considered shaded when enough of its sample points are blocked.

The ray direction is the sun direction vector (computed by SunCalc). If any geometry (wall, railing, support post, or another panel) intersects the ray at a distance > 0.01 m from the origin, the sample point is considered shaded.

```
origin    = world-space position of the sample point (slightly above panel surface)
direction = sun direction vector
isShaded  = any hit at distance > 0.01 m
```

The 0.01 m minimum distance prevents self-intersection (the ray starting just below the panel surface would hit the panel itself).

## BVH acceleration

Without acceleration, raycasting tests every triangle in the scene for every ray — O(n) per ray, where n is the total triangle count. With a Bounding Volume Hierarchy (BVH), rays only test O(log n) triangles.

The library `three-mesh-bvh` pre-organises each mesh's geometry into a BVH at scene load time (and whenever the scene topology changes). The simulator patches `THREE.Mesh.prototype.raycast` with the accelerated version globally.

Two additional optimisations:

**`firstHitOnly = true`** — stops BVH traversal after the first intersection. Since we only need to know *whether* the path is blocked (not how many things are in the way), there is no reason to find all intersections.

**Mesh cache** — the list of shadow-casting meshes is built once by traversing the scene graph and stored. It is only rebuilt when the active setup or site changes (via `rebuildKey`).

**Scratch objects** — `Vector3`, `Matrix4`, and `Quaternion` instances are allocated once at module scope and reused for every ray, avoiding garbage collection pressure during the simulation loop.

## Sample points

Each zone has a grid of sample points in local panel space. Its columns and rows are configured separately (1–16 each), because zones are usually much longer than they are wide. Each point sits at the centre of an equal share of its zone, so all points represent the same area and none falls on the zone border:

```
localX = posX + ((col + 0.5) / columns − 0.5) × zoneWidth
localZ = posZ + ((row + 0.5) / rows − 0.5) × zoneHeight
localY = 0.02   (2 cm above panel surface)
```

Like the zones, the point grid is defined with the panel upright and rotates with it in landscape.

The default is 2 × 12, which is **one point per cell** in a panel of 144 half-cells: 6 × 24 cells divided into 3 × 2 zones. The cells of a zone are in series, so a single shaded cell limits its whole zone, and a sparser grid would miss thin shadows such as the one a row of panels casts on the bottom edge of the next.

For the annual simulation, sample points are pre-transformed to world space by `SolarPanelConverter.toWorldSpaceSamplePoints()` so the worker only needs to apply the ray-cast, not a matrix multiplication, at every time step.

## Zone threshold

The zone shadow threshold T (configurable, default 1) determines how many sample points must be shaded before the entire zone is considered shaded:

```
isZoneShaded = shadedPointCount >= T
```

With one point per cell, threshold 1 matches the electrical behaviour of the zone: one shaded cell is enough. A higher threshold ignores small shadows. The threshold is lowered automatically when the zone has fewer points than its value.

A shaded zone receives no direct light, only diffuse light. Its effect on the panel and the string is described in [Solar production model](solar-production-model.md).

## Worker serialisation

The annual simulation runs in a Web Worker. Three.js scene objects cannot be transferred directly to a worker, so the geometry is sent as plain typed arrays (positions, indices and world matrix):

1. Walls and railings come from the live scene (`MeshFactory`)
2. Panel frame meshes are built by `PanelMeshFactory` directly from `SimulationPanelData` for each setup, independently of the live scene
3. All typed array buffers are zero-copy transferred via `postMessage` with the `transfer` option

The worker joins all of them into a single mesh in world space, with one BVH (`ThreeUtils.mergeMeshes`). Each ray is tested once instead of once per object, which makes the simulation many times faster in scenes with many small objects, such as the balusters of a railing.
