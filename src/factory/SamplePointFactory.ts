import { SamplePoint, ZoneRenderData } from '../types/installation';
import { Grid } from '../types/geometry';
import { PanelOrientation } from '../types/config';
import { PanelZoneUtils } from '../utils/PanelZoneUtils';

const ZONE_GAP = 0.01;
const POINT_HEIGHT = 0.02;

/**
 * Pre-computes the render geometry for every zone of a panel, relative to the
 * centre of the panel. The top of the panel is its highest edge (negative Z).
 */
export const computeZoneLayouts = (
  actualW: number,
  actualH: number,
  zones: Grid,
  orientation: PanelOrientation,
): ZoneRenderData[] =>
  PanelZoneUtils.layout(zones, orientation).map(cell => ({
    zoneIndex: cell.index,
    label: cell.label,
    posX: (cell.left + cell.width / 2 - 0.5) * actualW,
    posZ: (cell.top + cell.height / 2 - 0.5) * actualH,
    width: cell.width * actualW - ZONE_GAP,
    height: cell.height * actualH - ZONE_GAP,
  }));

export const SamplePointFactory = {
  /**
   * Creates all sample points for a single panel.
   * Positions are local to the panel (relative to its centre).
   *
   * Each point sits at the centre of an equal share of its zone, so all points
   * represent the same area and none falls on the zone border. Like the zones,
   * the point grid is defined with the panel upright.
   */
  createForPanel: (
    panelId: string,
    zoneLayouts: readonly ZoneRenderData[],
    orientation: PanelOrientation,
    density: Grid,
  ): SamplePoint[] => {
    const [cols, rows] = orientation === 'portrait'
      ? [density.columns, density.rows]
      : [density.rows, density.columns];
    const points: SamplePoint[] = [];

    for (const zone of zoneLayouts) {
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          points.push({
            id: `${panelId}-${zone.label}-r${row}-c${col}`,
            zoneIndex: zone.zoneIndex,
            localPosition: {
              x: zone.posX + ((col + 0.5) / cols - 0.5) * zone.width,
              y: POINT_HEIGHT,
              z: zone.posZ + ((row + 0.5) / rows - 0.5) * zone.height,
            },
          });
        }
      }
    }

    return points;
  },
};
