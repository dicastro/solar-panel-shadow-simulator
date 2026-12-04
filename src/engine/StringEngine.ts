import { MpptStrategy } from '../types/config';
import { Grid } from '../types/geometry';
import { Inverter } from '../types/installation';

/**
 * Cells protected by one bypass diode. `current` is the fraction of their rated
 * current they can deliver under the light they receive.
 */
export interface DiodeGroup {
  readonly current: number;
  /** Power (kW) at the rated current. */
  readonly ratedPower: number;
  /** Voltage (V) at the maximum power point. */
  readonly voltage: number;
}

/**
 * Light reaching a panel, as fractions of the 1000 W/m² of its rating. Shade
 * only blocks the direct part.
 */
export interface PanelIrradiance {
  readonly direct: number;
  readonly diffuse: number;
}

export interface StringPanel {
  readonly string: string;
  readonly hasOptimizer: boolean;
  readonly diodeGroups: readonly DiodeGroup[];
}

interface PanelOutput {
  readonly power: number;
  readonly voltage: number;
}

/** Power of each panel of a string when it works at a given current. */
interface OperatingPoint {
  readonly powers: readonly number[];
  readonly totalPower: number;
}

/**
 * Output of the groups when `current` flows through them. Groups unable to carry
 * it are skipped by their bypass diode.
 */
const outputAt = (groups: readonly DiodeGroup[], current: number): PanelOutput => {
  const active = groups.filter(g => g.current > 0 && g.current >= current);
  return {
    power: active.reduce((sum, g) => sum + g.ratedPower * current, 0),
    voltage: active.reduce((sum, g) => sum + g.voltage, 0),
  };
};

/**
 * Currents at which the groups can deliver the most power. Between two
 * consecutive group currents the set of active groups is constant and power
 * grows with current, so there is no need to sweep the whole range.
 */
const candidateCurrents = (groups: readonly DiodeGroup[]): number[] =>
  [...new Set(groups.map(g => g.current))];

/** Output of a panel whose optimizer keeps it at its own best current. */
const optimizedOutput = (groups: readonly DiodeGroup[]): PanelOutput =>
  candidateCurrents(groups)
    .map(current => outputAt(groups, current))
    .reduce((best, output) => (output.power > best.power ? output : best));

/**
 * Fraction of the power the inverter can use at a string voltage. Below its MPPT
 * range it cannot work. Above it, it holds the string at the top of the range.
 */
const usableFraction = (voltage: number, [min, max]: readonly [number, number]): number => {
  if (voltage < min) return 0;
  return voltage > max ? max / voltage : 1;
};

const operatingPointAt = (
  panels: readonly StringPanel[],
  current: number,
  voltageRange: readonly [number, number],
): OperatingPoint => {
  const outputs = panels.map(p =>
    p.hasOptimizer ? optimizedOutput(p.diodeGroups) : outputAt(p.diodeGroups, current),
  );
  const voltage = outputs.reduce((sum, o) => sum + o.voltage, 0);
  const usable = usableFraction(voltage, voltageRange);
  const powers = outputs.map(o => o.power * usable);
  return { powers, totalPower: powers.reduce((sum, p) => sum + p, 0) };
};

/** How each kind of MPPT chooses among the possible operating points of a string. */
const MPPT_STRATEGIES: Record<
  MpptStrategy,
  (points: readonly OperatingPoint[]) => OperatingPoint
> = {
  optimistic: points =>
    points.reduce((best, point) => (point.totalPower > best.totalPower ? point : best)),
};

const calculateStringPowers = (
  panels: readonly StringPanel[],
  inverter: Inverter,
): readonly number[] => {
  const sharedGroups = panels.filter(p => !p.hasOptimizer).flatMap(p => p.diodeGroups);
  const currents = sharedGroups.length > 0 ? candidateCurrents(sharedGroups) : [0];
  const points = currents.map(current =>
    operatingPointAt(panels, current, inverter.mpptVoltageRange),
  );
  return MPPT_STRATEGIES[inverter.mppt](points).powers;
};

export const StringEngine = {
  /**
   * Splits a panel into its diode groups, one per column of zones. The zones of
   * a column are in parallel, so their currents add up and a shaded zone lowers
   * the current of its column instead of cutting it off.
   *
   * `temperatureFactor` corrects the power and voltage of the panel, which drop
   * as the cells get hotter.
   */
  toDiodeGroups: (
    panel: { readonly peakPower: number; readonly maxPowerVoltage: number; readonly zones: Grid },
    irradiance: PanelIrradiance,
    shadedZones: readonly boolean[],
    temperatureFactor = 1,
  ): DiodeGroup[] => {
    const { columns, rows } = panel.zones;
    const share = temperatureFactor / columns;
    return Array.from({ length: columns }, (_, column) => {
      const first = column * rows;
      const litZones = shadedZones.slice(first, first + rows).filter(s => !s).length;
      return {
        current: irradiance.direct * (litZones / rows) + irradiance.diffuse,
        ratedPower: (panel.peakPower / 1000) * share,
        voltage: panel.maxPowerVoltage * share,
      };
    });
  },

  /**
   * Calculates the power (kW) of each panel, in the order received.
   *
   * Panels without an optimizer share the current of their string, which is the
   * one chosen by the inverter's MPPT. Each string is assumed to have its own
   * MPPT input. Panels with an optimizer work at their own best current.
   */
  calculatePanelPowers: (panels: readonly StringPanel[], inverter: Inverter): number[] => {
    const indicesByString = new Map<string, number[]>();
    panels.forEach((panel, idx) => {
      const indices = indicesByString.get(panel.string) ?? [];
      indices.push(idx);
      indicesByString.set(panel.string, indices);
    });

    const powers = new Array<number>(panels.length).fill(0);
    indicesByString.forEach(indices => {
      const stringPowers = calculateStringPowers(indices.map(idx => panels[idx]), inverter);
      indices.forEach((idx, i) => { powers[idx] = stringPowers[i]; });
    });
    return powers;
  },
};
