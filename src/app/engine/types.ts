export type PrimitiveType =
  | 'cube'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'plane'
  | 'torus'
  | 'circle';

export type ShadingMode = 'wireframe' | 'solid' | 'material';
export type EditorMode = 'object' | 'edit';
export type EditSelectionMode = 'vertex' | 'edge' | 'face';
export type TransformMode = 'select' | 'translate' | 'rotate' | 'scale';
export type TransformSpace = 'world' | 'local';
export type ViewportQuality = 'low' | 'medium' | 'high';
export type CameraPreset = 'front' | 'back' | 'right' | 'left' | 'top' | 'bottom' | 'perspective';
export type InspectorTab = 'transform' | 'material' | 'uv' | 'scene';
export type UvProjectionType = 'box' | 'planar-y' | 'planar-z' | 'spherical' | 'cylindrical';
export type KeyframeInterpolation = 'bezier' | 'linear' | 'constant';
export type ExportFormat = 'glb' | 'gltf' | 'obj' | 'stl' | 'ply';

export interface ExportOptions {
  format: ExportFormat;
  selectedOnly: boolean;
  includeAnimations: boolean;
  scale: number;
}

export type ActiveDialog =
  | null
  | 'command-palette'
  | 'add-menu'
  | 'recent-projects'
  | 'save-as'
  | 'export-model'
  | 'wpf-export'
  | 'shortcuts';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface MaterialProps {
  color: string;
  roughness: number;
  metalness: number;
  opacity: number;
  emissive?: string;
  emissiveIntensity?: number;
  flatShading?: boolean;
  doubleSided?: boolean;
  /** Texture data URL or object URL for Base Color / Albedo map */
  mapUrl?: string | null;
  mapName?: string | null;
  /** Texture data URL or object URL for Normal map */
  normalMapUrl?: string | null;
  normalMapName?: string | null;
  normalScale?: number;
  /** Texture data URL or object URL for Roughness map (or packed metallicRoughness in GLB) */
  roughnessMapUrl?: string | null;
  roughnessMapName?: string | null;
  /** Texture data URL or object URL for Metalness map (B channel in GLB metallicRoughness) */
  metalnessMapUrl?: string | null;
  metalnessMapName?: string | null;
  /** Texture data URL or object URL for Emissive map */
  emissiveMapUrl?: string | null;
  emissiveMapName?: string | null;
  /** Texture data URL or object URL for Ambient Occlusion map (glTF 2.0 occlusionTexture) */
  aoMapUrl?: string | null;
  aoMapName?: string | null;
  /** glTF 2.0 KHR_materials_clearcoat support (car paint, lacquer, glass) */
  clearcoat?: number;
  clearcoatRoughness?: number;
  /** Explicit alpha blending flag (e.g. GLB alphaMode BLEND with real alpha pixels) */
  transparent?: boolean;
  /** Alpha cutout threshold (0 = disabled, e.g. 0.5 for GLB alphaMode MASK) */
  alphaTest?: number;
  /** UV mapping transform */
  uvScale?: [number, number];
  uvOffset?: [number, number];
  uvRotation?: number;
  /** Preview procedural UV checker grid on this object */
  showUvChecker?: boolean;
}

export interface EditableMeshData {
  /** Flat array of unique welded vertex positions [x0, y0, z0, x1, y1, z1, ...] */
  vertices: number[];
  /** Array of triangle face vertex indices [a, b, c] */
  faces: [number, number, number][];
  /**
   * Per-face-corner UV coordinates aligned with `faces`:
   * length = faces.length * 6 ([uA, vA, uB, vB, uC, vC, ...]).
   * Keeps UV seams intact even when 3D vertices are welded.
   */
  uvs?: number[];
}

export interface SceneObjectData {
  id: string;
  name: string;
  primitive: PrimitiveType | 'imported' | 'joined';
  position: [number, number, number];
  /** Euler angles in radians [x, y, z] */
  rotation: [number, number, number];
  scale: [number, number, number];
  visible: boolean;
  locked: boolean;
  material: MaterialProps;
  mesh: EditableMeshData;
  /** Monotonically increasing version counter when mesh topology changes */
  meshVersion: number;
}

export interface TimelineKeyframe {
  frame: number;
  objectId: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  interpolation?: KeyframeInterpolation;
}

export interface ProjectFile {
  format: 'miniforge3d';
  version: 1;
  name: string;
  savedAt: string;
  startFrame?: number;
  totalFrames: number;
  fps?: number;
  objects: SceneObjectData[];
  keyframes: TimelineKeyframe[];
}

export interface RecentProjectMeta {
  id: string;
  name: string;
  savedAt: string;
  objectCount: number;
  data: ProjectFile;
}

export interface UndoSnapshot {
  label: string;
  objects: SceneObjectData[];
  selectedIds: string[];
  activeId: string | null;
  keyframes: TimelineKeyframe[];
}

export interface MeshStats {
  vertices: number;
  edges: number;
  faces: number;
  hasUvs: boolean;
}

export interface EdgePair {
  a: number;
  b: number;
  key: string;
}

export interface CommandItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  icon: string;
  action: () => void;
}
