import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SerializedMesh } from '../types/simulation';

/**
 * One serialised mesh together with the ArrayBuffers that must be included
 * in the postMessage transfer list for zero-copy transfer to a worker.
 *
 * After transfer, the ArrayBuffers inside `mesh` are detached on the sending
 * side. Always produce a fresh `SerializedMeshWithTransferables` per worker
 * via `MeshFactory.build()`.
 */
export interface SerializedMeshWithTransferables {
  readonly mesh: SerializedMesh;
  readonly transferables: ArrayBuffer[];
}

const toWorldGeometry = (sm: SerializedMesh): THREE.BufferGeometry => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(sm.positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(sm.indices, 1));
  return geometry.applyMatrix4(new THREE.Matrix4().fromArray(sm.worldMatrix));
};

export const ThreeUtils = {
  /**
   * Serialises a single shadow-casting Three.js mesh into plain typed arrays
   * that can be transferred to a worker.
   *
   * Each call produces independent copies of the geometry data (positions,
   * indices, world matrix). This is intentional: typed array buffers are
   * detached after a zero-copy `postMessage` transfer, so every worker must
   * receive its own copy.
   */
  serializeMesh: (obj: THREE.Mesh): SerializedMeshWithTransferables => {
    const geo = obj.geometry as THREE.BufferGeometry;

    const positions = (geo.attributes.position.array as Float32Array).slice();
    const rawIndex = geo.index?.array;
    const indices = rawIndex
      ? new Uint32Array(rawIndex)
      : Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);

    obj.updateWorldMatrix(true, false);
    const worldMatrix = new Float32Array(obj.matrixWorld.elements);

    return {
      mesh: { positions, indices, worldMatrix },
      transferables: [
        positions.buffer,
        indices.buffer,
        worldMatrix.buffer,
      ],
    };
  },

  /**
   * Joins serialised meshes into a single mesh in world space, with one BVH for
   * all of them. A ray is then tested once instead of once per mesh, which is
   * many times faster in scenes with many small objects such as balusters.
   */
  mergeMeshes: (serializedMeshes: SerializedMesh[]): THREE.Mesh => {
    const geometry = mergeGeometries(serializedMeshes.map(toWorldGeometry));
    geometry.boundsTree = new MeshBVH(geometry);
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  },
};
