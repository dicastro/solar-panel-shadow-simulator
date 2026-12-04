/**
 * Annual simulation worker.
 *
 * Receives a 'run' message with serialised geometry, panel data, and an
 * optional weather data payload. Steps through every N-minute interval of a
 * full year, casts shadow rays at each step, and returns a SimulationSetupResult
 * for one setup. Progress updates are emitted every PROGRESS_INTERVAL steps.
 *
 * The worker is unaware of caching, configuration hashes, or run grouping —
 * those concerns are handled entirely on the main thread.
 */

import * as THREE from 'three';
import SunCalc from 'suncalc';
import { acceleratedRaycast } from 'three-mesh-bvh';
import {
  WorkerIncomingMessage,
  WorkerOutgoingMessage,
  WorkerSimulationPayload,
  SimulationPanelData,
  WorkerDiagnostics,
} from '../types/simulation';
import { SolarEngine } from '../engine/SolarEngine';
import { PanelIrradiance, StringEngine, StringPanel } from '../engine/StringEngine';
import { ThreeUtils } from '../utils/ThreeUtils';
import { TimeUtils } from '../utils/TimeUtils';
import { AnnualSimulationEngine } from '../engine/AnnualSimulationEngine';
import { PanelZoneUtils } from '../utils/PanelZoneUtils';

THREE.Mesh.prototype.raycast = acceleratedRaycast;

const PROGRESS_INTERVAL = 100;
const STC_IRRADIANCE = 1000;
const STC_TEMPERATURE = 25;
/** Hits closer than this (m) belong to the panel the ray starts from. */
const MIN_HIT_DISTANCE = 0.01;

const _sunDir = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();

const computeShadedZones = (
  panel: SimulationPanelData,
  obstacles: THREE.Mesh,
  raycaster: THREE.Raycaster,
  threshold: number,
): boolean[] => {
  const shadedCountByZone = new Array<number>(PanelZoneUtils.count(panel.zones)).fill(0);
  for (const sp of panel.samplePoints) {
    _rayOrigin.set(sp.x, sp.y, sp.z);
    raycaster.ray.origin.copy(_rayOrigin);
    if (raycaster.intersectObject(obstacles, false).length > 0) {
      shadedCountByZone[sp.zoneIndex]++;
    }
  }
  return shadedCountByZone.map(count => count >= threshold);
};

const utcHourOfYear = (date: Date, year: number): number => {
  const yearStart = Date.UTC(year, 0, 1, 0, 0, 0);
  return Math.floor((date.getTime() - yearStart) / 3_600_000);
};

const skyViewFactor = (cosTilt: number): number => (1 + cosTilt) / 2;
const groundViewFactor = (cosTilt: number): number => (1 - cosTilt) / 2;

/**
 * Light reaching the panel plane. Without weather data the sky is assumed to be
 * clear, with a constant direct irradiance and no diffuse light.
 */
const computeIrradiance = (
  incidenceFactor: number,
  hourIdx: number,
  cosTilt: number,
  sunAltitude: number,
  weatherData: WorkerSimulationPayload['weatherData'],
  groundAlbedo: number,
): PanelIrradiance => {
  if (!weatherData) return { direct: incidenceFactor, diffuse: 0 };

  const dni = hourIdx >= 0 && hourIdx < weatherData.dni.length ? weatherData.dni[hourIdx] : 0;
  const dhi = hourIdx >= 0 && hourIdx < weatherData.dhi.length ? weatherData.dhi[hourIdx] : 0;
  const cosZenith = Math.sin(sunAltitude);
  const ghi = dni * Math.max(0, cosZenith) + dhi;

  const diffuse =
    dhi * skyViewFactor(cosTilt) +
    ghi * groundAlbedo * groundViewFactor(cosTilt);

  return {
    direct: (dni * incidenceFactor) / STC_IRRADIANCE,
    diffuse: diffuse / STC_IRRADIANCE,
  };
};

const computeTemperatureFactor = (
  poa: number,
  hourIdx: number,
  temperatureCoefficient: number,
  noct: number,
  weatherData: WorkerSimulationPayload['weatherData'],
): number => {
  if (!weatherData?.temperature) return 1.0;
  const tAmbient = hourIdx >= 0 && hourIdx < weatherData.temperature.length
    ? weatherData.temperature[hourIdx]
    : STC_TEMPERATURE;
  const tCell = tAmbient + ((noct - 20) / 800) * poa;
  return Math.max(0, 1 + temperatureCoefficient * (tCell - STC_TEMPERATURE));
};

const runSimulation = (payload: WorkerSimulationPayload) => {
  const {
    setupId, setupLabel, year, intervalMinutes,
    latitude, longitude, threshold,
    meshes: serializedMeshes, panels,
    systemLoss, inverter, weatherData,
  } = payload;

  const obstacles = ThreeUtils.mergeMeshes(serializedMeshes);
  const raycaster = new THREE.Raycaster();
  raycaster.near = MIN_HIT_DISTANCE;
  raycaster.firstHitOnly = true;

  const accumulators = AnnualSimulationEngine.initAccumulators(panels);
  const hoursPerStep = intervalMinutes / 60;
  const stepTotal = TimeUtils.totalTimeSteps(year, intervalMinutes);
  let completedSteps = 0;

  const systemLossFactor = inverter.efficiency * (1 - systemLoss.wiringLoss);

  for (const { date, month, day, hour } of TimeUtils.timeSteps(year, intervalMinutes)) {
    const sun = SolarEngine.calculateSunState(date, latitude, longitude);

    if (sun.isDaylight) {
      _sunDir.set(sun.direction.x, sun.direction.y, sun.direction.z);
      raycaster.ray.direction.copy(_sunDir);

      // Open-Meteo labels each hourly average with the end of its hour.
      const hourIdx = utcHourOfYear(date, year) + 1;
      const stringPanels: StringPanel[] = [];
      const shadedZonesByPanel: boolean[][] = [];

      panels.forEach((panel, idx) => {
        const incidenceFactor = SolarEngine.calculateIncidenceFactor(sun.direction, panel.worldNormal);
        const irradiance = computeIrradiance(
          incidenceFactor, hourIdx, panel.worldNormal.y,
          sun.altitude, weatherData, systemLoss.groundAlbedo,
        );
        const poa = (irradiance.direct + irradiance.diffuse) * STC_IRRADIANCE;
        const temperatureFactor = computeTemperatureFactor(
          poa, hourIdx, panel.temperatureCoefficient, panel.noct, weatherData,
        );
        const shadedZones = computeShadedZones(panel, obstacles, raycaster, threshold);

        stringPanels.push({
          string: panel.string,
          hasOptimizer: panel.hasOptimizer,
          diodeGroups: StringEngine.toDiodeGroups(
            panel, irradiance, shadedZones, temperatureFactor,
          ),
        });
        shadedZonesByPanel[idx] = shadedZones;
      });

      const stepPowers = StringEngine.calculatePanelPowers(stringPanels, inverter);

      panels.forEach((_, idx) => {
        const effectivePower = stepPowers[idx] * systemLossFactor;
        AnnualSimulationEngine.accumulateStep(
          accumulators[idx], month, day, hour,
          effectivePower, shadedZonesByPanel[idx], hoursPerStep,
        );
      });
    }

    completedSteps++;
    if (completedSteps % PROGRESS_INTERVAL === 0 || completedSteps === stepTotal) {
      const msg: WorkerOutgoingMessage = {
        type: 'progress',
        setupId,
        completed: completedSteps,
        total: stepTotal,
      };
      self.postMessage(msg);
    }
  }

  const finalPanels = panels.map((panel, idx) =>
    AnnualSimulationEngine.finalizePanel(panel, accumulators[idx]),
  );

  obstacles.geometry.dispose();

  return AnnualSimulationEngine.buildSetupResult(setupId, setupLabel, finalPanels);
};

self.onmessage = (event: MessageEvent<WorkerIncomingMessage>) => {
  const { type } = event.data;

  if (type === 'ping') {
    const hardwareConcurrency = navigator.hardwareConcurrency ?? 1;
    const getRecommendation = (n: number) =>
      Math.max(1, Math.min(hardwareConcurrency - 1, n));

    const diagnostics: WorkerDiagnostics = {
      threeVersion: THREE.REVISION,
      sunCalcAvailable: typeof SunCalc.getPosition === 'function',
      hardwareConcurrency,
      testRecommendations: {
        for1: getRecommendation(1),
        for3: getRecommendation(3),
        for8: getRecommendation(8),
      },
    };
    self.postMessage({ type: 'pong', diagnostics } as WorkerOutgoingMessage);
    return;
  }

  if (type === 'run') {
    try {
      const result = runSimulation(event.data.payload);
      self.postMessage({ type: 'result', result } as WorkerOutgoingMessage);
    } catch (err) {
      self.postMessage({
        type: 'error',
        setupId: event.data.payload.setupId,
        message: err instanceof Error ? err.message : String(err),
      } as WorkerOutgoingMessage);
    }
  }
};
