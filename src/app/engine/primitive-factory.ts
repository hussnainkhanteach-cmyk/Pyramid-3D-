import * as THREE from 'three';
import { bufferGeometryToEditableMesh } from './mesh-editor';
import { EditableMeshData, PrimitiveType, SceneObjectData } from './types';

export interface PrimitiveMeta {
  type: PrimitiveType;
  label: string;
  icon: string;
  defaultColor: string;
}

export const PRIMITIVE_CATALOG: PrimitiveMeta[] = [
  { type: 'cube', label: 'Cube', icon: 'view_in_ar', defaultColor: '#8d99ae' },
  { type: 'sphere', label: 'UV Sphere', icon: 'language', defaultColor: '#7b9acc' },
  { type: 'cylinder', label: 'Cylinder', icon: 'battery_full', defaultColor: '#98a6b8' },
  { type: 'cone', label: 'Cone', icon: 'change_history', defaultColor: '#b59d7e' },
  { type: 'plane', label: 'Plane', icon: 'crop_square', defaultColor: '#76808f' },
  { type: 'torus', label: 'Torus', icon: 'donut_large', defaultColor: '#6f8fd6' },
  { type: 'circle', label: 'Circle', icon: 'radio_button_unchecked', defaultColor: '#8490a3' },
];

export function createPrimitiveMesh(type: PrimitiveType): EditableMeshData {
  let geometry: THREE.BufferGeometry;

  switch (type) {
    case 'cube':
      geometry = new THREE.BoxGeometry(1.6, 1.6, 1.6, 1, 1, 1);
      break;
    case 'sphere':
      geometry = new THREE.SphereGeometry(1.0, 20, 14);
      break;
    case 'cylinder':
      geometry = new THREE.CylinderGeometry(0.8, 0.8, 1.8, 20, 1);
      break;
    case 'cone':
      geometry = new THREE.ConeGeometry(0.95, 1.9, 20, 1);
      break;
    case 'plane':
      geometry = new THREE.PlaneGeometry(3.2, 3.2, 1, 1);
      geometry.rotateX(-Math.PI / 2);
      break;
    case 'torus':
      geometry = new THREE.TorusGeometry(0.95, 0.34, 14, 28);
      break;
    case 'circle':
      geometry = new THREE.CircleGeometry(1.15, 24);
      geometry.rotateX(-Math.PI / 2);
      break;
  }

  const editable = bufferGeometryToEditableMesh(geometry);
  geometry.dispose();
  return editable;
}

export function getDefaultRestY(type: PrimitiveType): number {
  switch (type) {
    case 'cube':
      return 0.8;
    case 'sphere':
      return 1.0;
    case 'cylinder':
      return 0.9;
    case 'cone':
      return 0.95;
    case 'torus':
      return 1.29;
    case 'plane':
    case 'circle':
      return 0.02;
  }
}

export function generateId(): string {
  return `obj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Builds the default starter scene with a balanced 3-object studio study
 * grounded cleanly on the floor grid so materials, shadows, and gizmos read immediately.
 */
export function createDefaultSceneObjects(): SceneObjectData[] {
  const cubeGeo = createPrimitiveMesh('cube');
  const cylGeo = createPrimitiveMesh('cylinder');
  const torusGeo = createPrimitiveMesh('torus');

  return [
    {
      id: 'starter_cube',
      name: 'Cube',
      primitive: 'cube',
      position: [0, 0.8, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      locked: false,
      material: {
        color: '#9aa7bc',
        roughness: 0.38,
        metalness: 0.18,
        opacity: 1,
      },
      mesh: cubeGeo,
      meshVersion: 1,
    },
    {
      id: 'starter_cylinder',
      name: 'Pedestal',
      primitive: 'cylinder',
      position: [-2.6, 0.55, -0.8],
      rotation: [0, 0, 0],
      scale: [0.85, 0.61, 0.85],
      visible: true,
      locked: false,
      material: {
        color: '#5c6b82',
        roughness: 0.62,
        metalness: 0.1,
        opacity: 1,
      },
      mesh: cylGeo,
      meshVersion: 1,
    },
    {
      id: 'starter_torus',
      name: 'Torus Ring',
      primitive: 'torus',
      position: [2.4, 0.95, 0.5],
      rotation: [0.35, -0.55, 0],
      scale: [0.72, 0.72, 0.72],
      visible: true,
      locked: false,
      material: {
        color: '#4f7cff',
        roughness: 0.24,
        metalness: 0.82,
        opacity: 1,
      },
      mesh: torusGeo,
      meshVersion: 1,
    },
  ];
}
