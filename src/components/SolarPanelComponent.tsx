import * as THREE from 'three';
import { Text } from '@react-three/drei';
import { PanelRenderData, SamplePoint } from '../types/installation';
import { ShadowMap } from '../hooks/useShadowSampler';
import { StringColoursUtils } from '../utils/StringColourUtils';

const ZONE_COLOUR = { lit: '#1a3a6d', shaded: '#9ea6b3' };
const POINT_COLOUR = { lit: '#ffe600', shaded: '#ff5ce1' };

interface SolarPanelComponentProps {
  panelId: string;
  hasOptimizer: boolean;
  showPoints: boolean;
  renderData: PanelRenderData;
  samplePoints: readonly SamplePoint[];
  shadowMap: ShadowMap;
  shadedZones: readonly boolean[];
}

/**
 * Renders a single solar panel: the aluminium frame, the glass planes
 * of its zones, the panel and zone labels, the string colour border, and (optionally) the
 * sample points used for shadow detection.
 *
 * The string colour border is a rectangle rendered as edges on the front
 * face of the panel, rotated to match the zone planes (rotation X = -π/2).
 * It sits at Y = 0.018, just above the zone planes at Y = 0.016, to avoid
 * z-fighting.
 *
 * The frame mesh carries `userData={{ isPanelFrame: true }}` so that
 * MeshFactory can exclude it from the static scene geometry batch sent to
 * simulation workers.
 */
export function SolarPanelComponent({
  panelId,
  hasOptimizer,
  showPoints,
  renderData,
  samplePoints,
  shadowMap,
  shadedZones,
}: SolarPanelComponentProps) {
  const { actualWidth, actualHeight, frameColor, emissiveColor, stringColorIndex } = renderData;
  const stringColour = StringColoursUtils.getStringColour(stringColorIndex);

  return (
    <group>
      {/* Frame + glass body */}
      <mesh castShadow receiveShadow userData={{ isPanelFrame: true }}>
        <boxGeometry args={[actualWidth, 0.03, actualHeight]} />
        <meshStandardMaterial
          color={frameColor}
          metalness={hasOptimizer ? 0.4 : 0.7}
          roughness={0.2}
          emissive={emissiveColor}
        />
      </mesh>

      {/* String colour border */}
      <lineSegments position={[0, 0.018, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <edgesGeometry args={[new THREE.PlaneGeometry(actualWidth - 0.01, actualHeight - 0.01)]} />
        <lineBasicMaterial color={stringColour} />
      </lineSegments>

      <Text
        position={[0, 0.035, -actualHeight / 2 + 0.08]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={0.08}
        color="#ffffff"
        anchorX="center"
        anchorY="middle"
        depthOffset={-1}
      >
        {panelId}
      </Text>

      {/* Zones */}
      {renderData.zones.map((zone) => {
        const isZoneShaded = shadedZones[zone.zoneIndex];
        const zonePoints = showPoints
          ? samplePoints.filter(sp => sp.zoneIndex === zone.zoneIndex)
          : [];

        return (
          <group key={zone.zoneIndex}>
            <mesh position={[zone.posX, 0.016, zone.posZ]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[zone.width, zone.height]} />
              <meshStandardMaterial
                color={isZoneShaded ? ZONE_COLOUR.shaded : ZONE_COLOUR.lit}
                transparent
                opacity={isZoneShaded ? 0.75 : 0.4}
                side={THREE.DoubleSide}
              />
            </mesh>

            <Text
              position={[zone.posX, 0.035, zone.posZ]}
              rotation={[-Math.PI / 2, 0, 0]}
              fontSize={Math.min(zone.width, zone.height) * 0.3}
              color="#ffffff"
              anchorX="center"
              anchorY="middle"
              depthOffset={-1}
            >
              {zone.label}
            </Text>

            {zonePoints.map((sp) => {
              const isShaded = shadowMap.get(sp.id) ?? false;
              return (
                <mesh
                  key={sp.id}
                  position={[sp.localPosition.x, sp.localPosition.y, sp.localPosition.z]}
                >
                  <sphereGeometry args={[0.01, 8, 8]} />
                  <meshBasicMaterial color={isShaded ? POINT_COLOUR.shaded : POINT_COLOUR.lit} />
                </mesh>
              );
            })}
          </group>
        );
      })}
    </group>
  );
}
