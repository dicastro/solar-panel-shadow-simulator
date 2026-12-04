import SunCalc from 'suncalc';
import * as THREE from 'three';
import { InstantProductionResult, SunState } from '../types/simulation';
import { Grid, Vector3 } from '../types/geometry';
import { Inverter, SamplePoint, SolarPanel } from '../types/installation';
import { ShadowMap } from '../hooks/useShadowSampler';
import { SolarPanelConverter } from '../converter/SolarPanelConverter';
import { StringEngine } from './StringEngine';
import { PanelZoneUtils } from '../utils/PanelZoneUtils';

export const SolarEngine = {
  calculateSunState: (date: Date, lat: number, lon: number): SunState => {
    const sunPos = SunCalc.getPosition(date, lat, lon);
    const isDaylight = sunPos.altitude > 0;

    const threeDirection = new THREE.Vector3(
      Math.cos(sunPos.altitude) * Math.sin(-sunPos.azimuth),
      Math.sin(sunPos.altitude),
      Math.cos(sunPos.altitude) * Math.cos(sunPos.azimuth)
    ).normalize();

    const direction: Vector3 = { x: threeDirection.x, y: threeDirection.y, z: threeDirection.z };

    return { altitude: sunPos.altitude, azimuth: sunPos.azimuth, isDaylight, direction };
  },

  /**
   * Calculates the cosine of the angle between the sun direction and the panel normal
   * (Lambert's cosine law). Returns 0 when the sun is behind the panel.
   */
  calculateIncidenceFactor: (sunDir: Vector3, panelNormal: Vector3): number => {
    const dot = sunDir.x * panelNormal.x + sunDir.y * panelNormal.y + sunDir.z * panelNormal.z;
    return Math.max(0, dot);
  },

  /**
   * Determines which zones of a panel are shaded. A zone is shaded when at least
   * `threshold` of its sample points are.
   */
  computeShadedZones: (
    zones: Grid,
    samplePoints: readonly SamplePoint[],
    shadowMap: ShadowMap,
    threshold: number,
  ): boolean[] => {
    const shadedCounts = new Array<number>(PanelZoneUtils.count(zones)).fill(0);
    samplePoints.forEach(sp => {
      if (shadowMap.get(sp.id)) shadedCounts[sp.zoneIndex]++;
    });
    return shadedCounts.map(count => count >= threshold);
  },

  /**
   * Calculates instantaneous production across all panels for a given sun state
   * and shadow map.
   *
   * The panel normal is derived via SolarPanelConverter.toWorldNormal, which is
   * the single canonical source for that transformation.
   */
  calculateInstantProduction: (
    panels: readonly SolarPanel[],
    inverter: Inverter,
    sun: SunState,
    shadowMap: ShadowMap,
    threshold: number,
  ): InstantProductionResult => {
    if (!sun.isDaylight) {
      return { power: 0 };
    }

    const stringPanels = panels.map(panel => {
      const normal = SolarPanelConverter.toWorldNormal(panel);
      const incidenceFactor = SolarEngine.calculateIncidenceFactor(sun.direction, normal);

      const shadedZones = SolarEngine.computeShadedZones(
        panel.zones, panel.samplePoints, shadowMap, threshold,
      );

      return {
        string: panel.string,
        hasOptimizer: panel.hasOptimizer,
        diodeGroups: StringEngine.toDiodeGroups(
          panel, { direct: incidenceFactor, diffuse: 0 }, shadedZones,
        ),
      };
    });

    const totalPower = StringEngine.calculatePanelPowers(stringPanels, inverter)
      .reduce((sum, power) => sum + power, 0);

    return { power: totalPower };
  },
};
