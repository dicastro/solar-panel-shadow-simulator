import { Grid } from '../types/geometry';
import { PanelOrientation } from '../types/config';

/**
 * Position of a zone on the panel face. Distances are fractions (0–1) of the
 * panel's actual width and height, measured from its top-left corner.
 */
export interface ZoneCell {
  readonly index: number;
  /** Letter for the bypass diode and number for the part, e.g. "B2". */
  readonly label: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export const PanelZoneUtils = {
  count: (zones: Grid): number => zones.columns * zones.rows,

  /**
   * Lays out the zones of a panel, ordered by zone index. Zones of the same
   * column, which share a bypass diode, are consecutive.
   *
   * Columns and rows are defined with the panel upright, so a landscape panel
   * has its columns lying on their side.
   */
  layout: (zones: Grid, orientation: PanelOrientation): ZoneCell[] =>
    Array.from({ length: PanelZoneUtils.count(zones) }, (_, index) => {
      const column = Math.floor(index / zones.rows);
      const row = index % zones.rows;
      const across = { start: column / zones.columns, size: 1 / zones.columns };
      const along = { start: row / zones.rows, size: 1 / zones.rows };
      const [x, y] = orientation === 'portrait' ? [across, along] : [along, across];
      return {
        index,
        label: `${String.fromCharCode(65 + column)}${row + 1}`,
        left: x.start,
        top: y.start,
        width: x.size,
        height: y.size,
      };
    }),
};
