import { Euler3, PointXZ, Vector3 } from './geometry';
import {
  LocationConfiguration,
  MpptStrategy,
  PanelOrientation,
  RailingShape,
} from './config';
import { Grid } from './geometry';

export interface WallIntersectionRenderData {
  readonly boxArgs: [number, number, number];
  readonly color: string;
}

export interface WallRenderData {
  readonly meshLocalPosition: [number, number, number];
  readonly boxArgs: [number, number, number];
  readonly color: string;
}

export type RailingRailRenderDataSquare = {
  readonly kind: 'square';
  readonly localPosition: [number, number, number];
  readonly localRotation: [number, number, number];
  readonly args: [number, number, number];
  readonly color: string;
};

export type RailingRailRenderDataCylinder = {
  readonly kind: 'cylinder';
  readonly localPosition: [number, number, number];
  readonly localRotation: [number, number, number];
  readonly args: [number, number, number, number];
  readonly color: string;
};

export type RailingRailRenderDataHalfCylinder = {
  readonly kind: 'half-cylinder';
  readonly localPosition: [number, number, number];
  readonly localRotation: [number, number, number];
  // CylinderGeometry: [radiusTop, radiusBottom, height, radialSegments, heightSegments, openEnded, thetaStart, thetaLength]
  readonly args: [number, number, number, number, number, boolean, number, number];
  readonly color: string;
};

export type RailingRailRenderData =
  | RailingRailRenderDataSquare
  | RailingRailRenderDataCylinder
  | RailingRailRenderDataHalfCylinder;

export type RailingSupportRenderDataSquare = {
  readonly kind: 'square';
  readonly localPosition: [number, number, number];
  readonly args: [number, number, number];
  readonly color: string;
};

export type RailingSupportRenderDataCylinder = {
  readonly kind: 'cylinder';
  readonly localPosition: [number, number, number];
  readonly args: [number, number, number, number];
  readonly color: string;
};

export type RailingSupportRenderData =
  | RailingSupportRenderDataSquare
  | RailingSupportRenderDataCylinder;

export interface ZoneRenderData {
  readonly zoneIndex: number;
  readonly label: string;
  readonly posX: number;
  readonly posZ: number;
  readonly width: number;
  readonly height: number;
}

export interface PanelRenderData {
  readonly actualWidth: number;
  readonly actualHeight: number;
  readonly frameColor: string;
  readonly emissiveColor: string;
  readonly zones: readonly ZoneRenderData[];
  readonly stringColorIndex: number;
}

export interface WallRailing {
  readonly shape: RailingShape;
  readonly rail: RailingRailRenderData;
  readonly supports: readonly RailingSupportRenderData[];
}

export interface WallIntersection {
  readonly index: number;
  readonly position: PointXZ;
  readonly height: number;
  readonly thickness: number;
  readonly worldPosition: Vector3;
  readonly renderData: WallIntersectionRenderData;
}

export interface Wall {
  readonly index: number;
  readonly p1: PointXZ;
  readonly p2: PointXZ;
  readonly height: number;
  readonly thickness: number;
  /**
   * Longitudinal adjustment applied at the p1 end (metres).
   * Positive = shorten. Applied only at concave vertices to prevent the
   * wall body from overlapping the intersection post volume.
   */
  readonly adjustStart: number;
  /**
   * Longitudinal adjustment applied at the p2 end (metres).
   * Positive = shorten. Applied only at concave vertices to prevent the
   * wall body from overlapping the intersection post volume.
   */
  readonly adjustEnd: number;
  readonly worldPosition: Vector3;
  readonly worldRotation: Euler3;
  readonly railing: WallRailing | null;
  readonly renderData: WallRenderData;
}

export interface SamplePoint {
  readonly id: string;
  readonly zoneIndex: number;
  readonly localPosition: Vector3;
}

export interface SolarPanel {
  readonly id: string;
  readonly arrayIndex: number;
  readonly row: number;
  readonly col: number;
  readonly hasOptimizer: boolean;
  readonly string: string;
  readonly peakPower: number;
  readonly zones: Grid;
  readonly maxPowerVoltage: number;
  readonly orientation: PanelOrientation;
  readonly worldPosition: Vector3;
  readonly worldRotation: Euler3;
  readonly samplePoints: readonly SamplePoint[];
  readonly renderData: PanelRenderData;
  /**
   * Temperature coefficient of maximum power (per °C, typically negative).
   * Undefined means the simulation will use the default value of −0.004 /°C.
   */
  readonly temperatureCoefficient?: number;
  /**
   * Nominal Operating Cell Temperature (°C).
   * Undefined means the simulation will use the default value of 45°C.
   */
  readonly noct?: number;
  /**
   * Position of this panel's array in site-local config space (metres from SW
   * corner). Taken directly from PanelArrayConfiguration.position and carried
   * through to simulation results so the results panel and PDF can reconstruct
   * the relative spatial layout of arrays without access to the original config.
   */
  readonly arrayConfigPosition: [number, number];
}

export interface SolarPanelArray {
  readonly index: number;
  readonly panels: readonly SolarPanel[];
}

/**
 * Site geometry. Timezone is intentionally absent — it lives in the store
 * as UI state and never affects geometric calculations.
 */
export interface Site {
  readonly location: LocationConfiguration;
  /**
   * Site azimuth pre-negated for direct use as a Three.js rotation-y value.
   * Stored negated so Scene.tsx can use it directly without knowledge of the
   * sign convention difference between config space and Three.js.
   */
  readonly azimuthRad: number;
  readonly centerX: number;
  readonly centerZ: number;
  /**
   * South-West corner of the terrace in config space (metres).
   * Used as the origin reference for panel array positions: an array's
   * configured position [x, z] places its SW corner at
   * (swCornerX + x) East and (swCornerZ + z) North.
   */
  readonly swCornerX: number;
  readonly swCornerZ: number;
  readonly boundingRadius: number;
  readonly walls: readonly Wall[];
  readonly wallIntersections: readonly WallIntersection[];
  /** Ground albedo (0–1). Fraction of GHI reflected toward the panels. */
  readonly groundAlbedo: number;
  readonly inverter: Inverter;
  /** Wiring loss fraction (0–1). Applied as an additional loss after inverter efficiency. */
  readonly wiringLoss: number;
  /** CSS hex colour of the terrace floor surface. */
  readonly floorColor: string;
}

export interface Inverter {
  /** DC/AC efficiency (0–1). */
  readonly efficiency: number;
  readonly mppt: MpptStrategy;
  /** Minimum and maximum string voltage (V) the MPPT can work with. */
  readonly mpptVoltageRange: readonly [number, number];
}

export interface PanelSetup {
  readonly id: string;
  readonly label: string;
  readonly inverter: Inverter;
  readonly panelArrays: readonly SolarPanelArray[];
}
