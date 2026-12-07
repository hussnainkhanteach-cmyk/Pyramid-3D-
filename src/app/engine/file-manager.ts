import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { bufferGeometryToEditableMesh, editableMeshToBufferGeometry } from './mesh-editor';
import { generateId } from './primitive-factory';
import {
  MaterialProps,
  ProjectFile,
  RecentProjectMeta,
  SceneObjectData,
  TimelineKeyframe,
} from './types';

const AUTOSAVE_KEY = 'miniforge3d_autosave_v1';
const RECENT_KEY = 'miniforge3d_recent_projects_v1';
const MAX_RECENT = 6;

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function sanitizeFilename(name: string): string {
  const trimmed = name.trim() || 'Untitled';
  return trimmed.replace(/[^a-zA-Z0-9_\- ]/g, '').replace(/\s+/g, '_') || 'MiniForge_Scene';
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

interface ExtractedTexture {
  url: string;
  hasAlpha: boolean;
  opaqueRatio: number;
  translucentRatio: number;
  alphaInspected: boolean;
}

/**
 * Extracts an embedded Three.js Texture's image source to a compact data URL
 * (clamped to max 2048px to keep UV seams crisp while staying light on RAM).
 * Deduplicates by underlying image reference so shared atlases and packed
 * metallicRoughness textures are only encoded once per import.
 * Optionally samples alpha channel for accurate glTF 2.0 alphaMode handling.
 */
function extractTextureData(
  texture: THREE.Texture | null | undefined,
  cache?: Map<object, ExtractedTexture>,
  inspectAlpha = false,
): ExtractedTexture | null {
  if (!texture || !texture.image) return null;
  const img = texture.image as
    | HTMLImageElement
    | HTMLCanvasElement
    | ImageBitmap
    | { width?: number; height?: number; src?: string };

  if (cache && typeof img === 'object') {
    const cached = cache.get(img);
    if (cached && (!inspectAlpha || cached.alphaInspected)) return cached;
  }

  const w = img.width ?? 0;
  const h = img.height ?? 0;
  if (w <= 0 || h <= 0) {
    if ('src' in img && typeof img.src === 'string' && img.src.startsWith('data:')) {
      const entry: ExtractedTexture = {
        url: img.src,
        hasAlpha: false,
        opaqueRatio: 1,
        translucentRatio: 0,
        alphaInspected: false,
      };
      if (cache && typeof img === 'object') cache.set(img, entry);
      return entry;
    }
    return null;
  }

  try {
    const maxDim = 2048;
    const scale = Math.max(w, h) > maxDim ? maxDim / Math.max(w, h) : 1;
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d', { willReadFrequently: inspectAlpha });
    if (!ctx) return null;
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(img as CanvasImageSource, 0, 0, cw, ch);

    let hasAlpha = false;
    let opaqueRatio = 1;
    let translucentRatio = 0;

    if (inspectAlpha) {
      // Sample on a fast grid (max ~4096 pixels) to detect real alpha vs accidental BLEND
      const stepX = Math.max(1, Math.floor(cw / 64));
      const stepY = Math.max(1, Math.floor(ch / 64));
      const data = ctx.getImageData(0, 0, cw, ch).data;
      let total = 0;
      let opaque = 0;
      let translucent = 0;
      for (let y = 0; y < ch; y += stepY) {
        const row = y * cw * 4;
        for (let x = 0; x < cw; x += stepX) {
          const a = data[row + x * 4 + 3];
          total++;
          if (a >= 250) {
            opaque++;
          } else {
            hasAlpha = true;
            if (a > 12) translucent++;
          }
        }
      }
      if (total > 0) {
        opaqueRatio = opaque / total;
        translucentRatio = translucent / total;
      }
    }

    const url =
      'src' in img && typeof img.src === 'string' && img.src.startsWith('data:') && scale === 1
        ? img.src
        : canvas.toDataURL('image/png');
    const entry: ExtractedTexture = {
      url,
      hasAlpha,
      opaqueRatio,
      translucentRatio,
      alphaInspected: inspectAlpha,
    };
    if (cache && typeof img === 'object') cache.set(img, entry);
    return entry;
  } catch {
    return null;
  }
}

function textureToDataUrl(
  texture: THREE.Texture | null | undefined,
  cache?: Map<object, ExtractedTexture>,
): string | null {
  return extractTextureData(texture, cache, false)?.url ?? null;
}

/**
 * Splits a multi-material BufferGeometry using `geometry.groups` into
 * individual single-material sub-geometries so no material/texture is lost.
 */
function splitGeometryByMaterial(
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
): { geometry: THREE.BufferGeometry; material: THREE.Material; ownsGeo: boolean }[] {
  if (!Array.isArray(material) || material.length <= 1 || geometry.groups.length <= 1) {
    const single = Array.isArray(material) ? material[0] : material;
    return [{ geometry, material: single, ownsGeo: false }];
  }

  const posAttr = geometry.getAttribute('position');
  const uvAttr = geometry.getAttribute('uv');
  const indexAttr = geometry.getIndex();
  if (!posAttr) return [];

  // Group slices by materialIndex so we emit one mesh per unique material
  const buckets = new Map<number, number[]>();
  for (const grp of geometry.groups) {
    const matIdx = grp.materialIndex ?? 0;
    let list = buckets.get(matIdx);
    if (!list) {
      list = [];
      buckets.set(matIdx, list);
    }
    const end = grp.count === Infinity
      ? (indexAttr ? indexAttr.count : posAttr.count)
      : grp.start + grp.count;
    for (let i = grp.start; i < end; i++) {
      list.push(indexAttr ? indexAttr.getX(i) : i);
    }
  }

  const results: { geometry: THREE.BufferGeometry; material: THREE.Material; ownsGeo: boolean }[] = [];
  for (const [matIdx, indices] of buckets.entries()) {
    if (indices.length < 3) continue;
    const subGeo = new THREE.BufferGeometry();
    subGeo.setAttribute('position', posAttr);
    if (uvAttr) subGeo.setAttribute('uv', uvAttr);
    subGeo.setIndex(indices);
    results.push({
      geometry: subGeo,
      material: material[matIdx] ?? material[0],
      ownsGeo: true,
    });
  }

  return results.length > 0
    ? results
    : [{ geometry, material: material[0], ownsGeo: false }];
}

function loadTextureSyncFromUrl(url: string, isColor: boolean): THREE.Texture {
  const tex = new THREE.TextureLoader().load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  return tex;
}

export function buildExportGroup(objects: SceneObjectData[], scale = 1): THREE.Group {
  const group = new THREE.Group();
  group.name = 'MiniForgeScene';
  const safeScale = scale > 0 && Number.isFinite(scale) ? scale : 1;
  const usedNames = new Map<string, number>();

  for (const obj of objects) {
    if (!obj.visible) continue;
    const geo = editableMeshToBufferGeometry(obj.mesh, obj.material.flatShading === false);
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(obj.material.color),
      roughness: obj.material.roughness,
      metalness: obj.material.metalness,
      clearcoat: obj.material.clearcoat ?? 0,
      clearcoatRoughness: obj.material.clearcoatRoughness ?? 0.1,
      opacity: obj.material.opacity,
      transparent: Boolean(obj.material.transparent) || obj.material.opacity < 0.999,
      alphaTest: obj.material.alphaTest ?? 0,
      emissive: new THREE.Color(obj.material.emissive ?? '#000000'),
      emissiveIntensity: obj.material.emissiveIntensity ?? 0,
      side: obj.material.doubleSided === false ? THREE.FrontSide : THREE.DoubleSide,
    });
    if (obj.material.mapUrl) {
      mat.map = loadTextureSyncFromUrl(obj.material.mapUrl, true);
    }
    if (obj.material.normalMapUrl) {
      mat.normalMap = loadTextureSyncFromUrl(obj.material.normalMapUrl, false);
    }
    if (obj.material.roughnessMapUrl) {
      mat.roughnessMap = loadTextureSyncFromUrl(obj.material.roughnessMapUrl, false);
    }
    if (obj.material.metalnessMapUrl) {
      mat.metalnessMap =
        obj.material.metalnessMapUrl === obj.material.roughnessMapUrl && mat.roughnessMap
          ? mat.roughnessMap
          : loadTextureSyncFromUrl(obj.material.metalnessMapUrl, false);
    }
    if (obj.material.emissiveMapUrl) {
      mat.emissiveMap = loadTextureSyncFromUrl(obj.material.emissiveMapUrl, true);
    }
    if (obj.material.aoMapUrl) {
      mat.aoMap = loadTextureSyncFromUrl(obj.material.aoMapUrl, false);
    }
    const baseName = obj.name.trim() || 'Mesh';
    const seen = usedNames.get(baseName) ?? 0;
    usedNames.set(baseName, seen + 1);
    const uniqueName = seen === 0 ? baseName : `${baseName}_${seen + 1}`;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = uniqueName;
    mesh.userData['sourceId'] = obj.id;
    mesh.position.set(
      obj.position[0] * safeScale,
      obj.position[1] * safeScale,
      obj.position[2] * safeScale,
    );
    mesh.rotation.set(...obj.rotation);
    mesh.scale.set(
      obj.scale[0] * safeScale,
      obj.scale[1] * safeScale,
      obj.scale[2] * safeScale,
    );
    group.add(mesh);
  }
  return group;
}

/**
 * Converts MiniForge timeline keyframes into a standard glTF 2.0 THREE.AnimationClip
 * so exported .glb/.gltf files play their animations inside Blender, Unity, and Unreal.
 */
function buildGltfAnimationClips(
  group: THREE.Group,
  keyframes: TimelineKeyframe[],
  fps = 24,
  scale = 1,
): THREE.AnimationClip[] {
  if (keyframes.length === 0) return [];
  const safeFps = Math.max(1, fps);
  const safeScale = scale > 0 && Number.isFinite(scale) ? scale : 1;

  const idToNodeName = new Map<string, string>();
  for (const child of group.children) {
    const srcId = child.userData['sourceId'];
    if (typeof srcId === 'string') {
      idToNodeName.set(srcId, child.name);
    }
  }

  const byObj = new Map<string, TimelineKeyframe[]>();
  for (const kf of keyframes) {
    if (!idToNodeName.has(kf.objectId)) continue;
    const list = byObj.get(kf.objectId) ?? [];
    list.push(kf);
    byObj.set(kf.objectId, list);
  }

  const tracks: THREE.KeyframeTrack[] = [];
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();

  for (const [objId, list] of byObj.entries()) {
    const nodeName = idToNodeName.get(objId);
    if (!nodeName || list.length === 0) continue;
    const sorted = [...list].sort((a, b) => a.frame - b.frame);
    const times = sorted.map((k) => Math.max(0, (k.frame - 1) / safeFps));
    const posVals: number[] = [];
    const rotVals: number[] = [];
    const sclVals: number[] = [];

    for (const k of sorted) {
      posVals.push(k.position[0] * safeScale, k.position[1] * safeScale, k.position[2] * safeScale);
      euler.set(k.rotation[0], k.rotation[1], k.rotation[2]);
      quat.setFromEuler(euler);
      rotVals.push(quat.x, quat.y, quat.z, quat.w);
      sclVals.push(k.scale[0] * safeScale, k.scale[1] * safeScale, k.scale[2] * safeScale);
    }

    const interp =
      sorted[0]?.interpolation === 'constant'
        ? THREE.InterpolateDiscrete
        : THREE.InterpolateLinear;

    tracks.push(
      new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, posVals, interp),
      new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, rotVals, interp),
      new THREE.VectorKeyframeTrack(`${nodeName}.scale`, times, sclVals, interp),
    );
  }

  if (tracks.length === 0) return [];
  return [new THREE.AnimationClip('MiniForgeAction', -1, tracks)];
}

function disposeGroup(group: THREE.Group): void {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.map?.dispose();
          m.normalMap?.dispose();
          m.roughnessMap?.dispose();
          m.metalnessMap?.dispose();
          m.emissiveMap?.dispose();
          m.aoMap?.dispose();
        }
        m.dispose();
      }
    }
  });
}

export function exportAsOBJ(objects: SceneObjectData[], projectName: string, scale = 1): void {
  const safeBase = sanitizeFilename(projectName);
  const group = buildExportGroup(objects, scale);
  const exporter = new OBJExporter();
  const text = exporter.parse(group);
  disposeGroup(group);

  // Also emit a clean Wavefront .mtl companion header comment
  triggerDownload(
    new Blob([`# Exported from MiniForge 3D\n${text}`], { type: 'text/plain;charset=utf-8' }),
    `${safeBase}.obj`,
  );
}

export function exportAsSTL(objects: SceneObjectData[], projectName: string, scale = 1): void {
  const group = buildExportGroup(objects, scale);
  const exporter = new STLExporter();
  const result = exporter.parse(group, { binary: true });
  disposeGroup(group);
  const view =
    result instanceof DataView
      ? new Uint8Array(result.buffer as ArrayBuffer, result.byteOffset, result.byteLength)
      : new TextEncoder().encode(String(result));
  triggerDownload(
    new Blob([view], { type: 'application/octet-stream' }),
    `${sanitizeFilename(projectName)}.stl`,
  );
}

export async function exportAsPLY(
  objects: SceneObjectData[],
  projectName: string,
  scale = 1,
): Promise<void> {
  const { PLYExporter } = await import('three/examples/jsm/exporters/PLYExporter.js');
  const group = buildExportGroup(objects, scale);
  const exporter = new PLYExporter();
  try {
    const result = await new Promise<ArrayBuffer | string>((resolve) => {
      exporter.parse(group, (res) => resolve(res), { binary: true });
    });
    const blob =
      result instanceof ArrayBuffer
        ? new Blob([result], { type: 'application/octet-stream' })
        : new Blob([result], { type: 'text/plain;charset=utf-8' });
    triggerDownload(blob, `${sanitizeFilename(projectName)}.ply`);
  } finally {
    disposeGroup(group);
  }
}

export async function exportAsGLTF(
  objects: SceneObjectData[],
  projectName: string,
  binary: boolean,
  options?: { keyframes?: TimelineKeyframe[]; fps?: number; scale?: number; includeAnimations?: boolean },
): Promise<void> {
  const scale = options?.scale ?? 1;
  const group = buildExportGroup(objects, scale);
  const animations =
    options?.includeAnimations !== false && options?.keyframes?.length
      ? buildGltfAnimationClips(group, options.keyframes, options.fps ?? 24, scale)
      : [];
  const exporter = new GLTFExporter();
  try {
    const result = await new Promise<ArrayBuffer | Record<string, unknown>>((resolve, reject) => {
      exporter.parse(
        group,
        (res) => resolve(res as ArrayBuffer | Record<string, unknown>),
        (err) => reject(err),
        { binary, animations },
      );
    });

    if (binary && result instanceof ArrayBuffer) {
      triggerDownload(
        new Blob([result], { type: 'model/gltf-binary' }),
        `${sanitizeFilename(projectName)}.glb`,
      );
    } else {
      const json = JSON.stringify(result, null, 2);
      triggerDownload(
        new Blob([json], { type: 'model/gltf+json' }),
        `${sanitizeFilename(projectName)}.gltf`,
      );
    }
  } finally {
    disposeGroup(group);
  }
}

function extractMaterialProps(
  mat: THREE.Material | THREE.Material[],
  fallbackTexture?: { url: string; name: string } | null,
  texCache?: Map<object, ExtractedTexture>,
  isGltf = false,
): MaterialProps {
  const single = Array.isArray(mat) ? mat[0] : mat;
  if (single instanceof THREE.MeshStandardMaterial) {
    const embeddedMapData = extractTextureData(
      single.map,
      texCache,
      Boolean(single.transparent) && single.opacity >= 0.995,
    );
    const embeddedMap = embeddedMapData?.url ?? null;
    const mapUrl = embeddedMap ?? fallbackTexture?.url ?? null;
    const normalMapUrl = textureToDataUrl(single.normalMap, texCache);
    const roughnessMapUrl = textureToDataUrl(single.roughnessMap, texCache);
    const metalnessMapUrl = textureToDataUrl(single.metalnessMap, texCache);
    const emissiveMapUrl = textureToDataUrl(single.emissiveMap, texCache);
    const aoMapUrl = textureToDataUrl(single.aoMap, texCache);

    // Smart glTF 2.0 alphaMode handling:
    // Prevent opaque car bodies mistakenly exported with alphaMode "BLEND" from losing depth write!
    let alphaTest = single.alphaTest ?? 0;
    let transparent = single.opacity < 0.995;
    if (!transparent && single.transparent && embeddedMapData?.hasAlpha) {
      if (embeddedMapData.translucentRatio < 0.04) {
        // Binary cutout (decals, grilles, badges) -> use alphaTest for crisp depth buffer
        alphaTest = Math.max(alphaTest, 0.5);
        transparent = false;
      } else {
        transparent = true;
      }
    }

    // Extract optional KHR_materials_clearcoat (MeshPhysicalMaterial)
    const isPhysical = single instanceof THREE.MeshPhysicalMaterial;
    const clearcoat = isPhysical ? (single.clearcoat ?? 0) : 0;
    const clearcoatRoughness = isPhysical ? (single.clearcoatRoughness ?? 0.1) : 0.1;

    // Extract optional KHR_texture_transform (repeat / offset / rotation)
    const refTex = single.map ?? single.normalMap ?? single.roughnessMap ?? null;
    const repX = refTex ? refTex.repeat.x : 1;
    const repY = refTex ? refTex.repeat.y : 1;
    const offX = refTex ? refTex.offset.x : 0;
    const offY = refTex
      ? (isGltf && !refTex.flipY ? 1 - refTex.offset.y - repY : refTex.offset.y)
      : 0;
    const rotDeg = refTex
      ? THREE.MathUtils.radToDeg(isGltf && !refTex.flipY ? -refTex.rotation : refTex.rotation)
      : 0;

    return {
      // Preserve intentional baseColorFactor tint on embedded maps; only force white for external fallback
      color: !embeddedMap && fallbackTexture ? '#ffffff' : `#${single.color.getHexString()}`,
      roughness: single.roughness,
      metalness: single.metalness,
      clearcoat,
      clearcoatRoughness,
      opacity: single.opacity,
      transparent,
      alphaTest,
      emissive: single.emissive ? `#${single.emissive.getHexString()}` : '#000000',
      emissiveIntensity: single.emissiveIntensity ?? 0,
      flatShading: Boolean(single.flatShading),
      // Default Double-Sided ON (matches Blender viewport so mirrored/flipped outer body panels are never culled!)
      doubleSided: true,
      mapUrl,
      mapName: single.map?.name || fallbackTexture?.name || (mapUrl ? 'Embedded Albedo' : null),
      normalMapUrl,
      normalMapName: single.normalMap?.name || (normalMapUrl ? 'Embedded Normal' : null),
      normalScale: single.normalScale?.x ?? 1,
      roughnessMapUrl,
      roughnessMapName:
        single.roughnessMap?.name || (roughnessMapUrl ? 'Embedded Roughness' : null),
      metalnessMapUrl,
      metalnessMapName:
        single.metalnessMap?.name || (metalnessMapUrl ? 'Embedded Metalness' : null),
      emissiveMapUrl,
      emissiveMapName: single.emissiveMap?.name || (emissiveMapUrl ? 'Embedded Emissive' : null),
      aoMapUrl,
      aoMapName: single.aoMap?.name || (aoMapUrl ? 'Embedded AO' : null),
      uvScale: [repX, repY],
      uvOffset: [offX, offY],
      uvRotation: rotDeg,
      showUvChecker: false,
    };
  }
  if (single instanceof THREE.MeshPhongMaterial || single instanceof THREE.MeshLambertMaterial) {
    const embeddedMap = textureToDataUrl(single.map, texCache);
    const mapUrl = embeddedMap ?? fallbackTexture?.url ?? null;
    const normalMapUrl =
      single instanceof THREE.MeshPhongMaterial
        ? textureToDataUrl(single.normalMap, texCache)
        : null;
    return {
      color: !embeddedMap && fallbackTexture ? '#ffffff' : `#${single.color.getHexString()}`,
      roughness: 0.48,
      metalness: 0.1,
      opacity: single.opacity,
      transparent: single.transparent || single.opacity < 0.995,
      alphaTest: single.alphaTest ?? 0,
      flatShading: false,
      doubleSided: true,
      mapUrl,
      mapName: single.map?.name || fallbackTexture?.name || (mapUrl ? 'Imported Texture' : null),
      normalMapUrl,
      normalMapName: normalMapUrl ? 'Imported Normal' : null,
      normalScale: 1,
      uvScale: [1, 1],
      uvOffset: [0, 0],
      uvRotation: 0,
      showUvChecker: false,
    };
  }
  if (single && 'color' in single && single.color instanceof THREE.Color) {
    const basicMap =
      'map' in single && single.map instanceof THREE.Texture
        ? textureToDataUrl(single.map, texCache)
        : null;
    const mapUrl = basicMap ?? fallbackTexture?.url ?? null;
    const op = 'opacity' in single && typeof single.opacity === 'number' ? single.opacity : 1;
    return {
      color: !basicMap && fallbackTexture ? '#ffffff' : `#${single.color.getHexString()}`,
      roughness: 0.45,
      metalness: 0.08,
      opacity: op,
      transparent: Boolean(single.transparent) || op < 0.995,
      alphaTest: single.alphaTest ?? 0,
      flatShading: false,
      doubleSided: isGltf ? single.side === THREE.DoubleSide : true,
      mapUrl,
      mapName: fallbackTexture?.name ?? (basicMap ? 'Embedded Texture' : null),
      uvScale: [1, 1],
      uvOffset: [0, 0],
      uvRotation: 0,
      showUvChecker: false,
    };
  }
  return {
    color: fallbackTexture ? '#ffffff' : '#9aa7bc',
    roughness: 0.45,
    metalness: 0.15,
    opacity: 1,
    flatShading: false,
    doubleSided: true,
    mapUrl: fallbackTexture?.url ?? null,
    mapName: fallbackTexture?.name ?? null,
    uvScale: [1, 1],
    uvOffset: [0, 0],
    uvRotation: 0,
    showUvChecker: false,
  };
}

function normalizeImportedObjects(meshes: SceneObjectData[]): SceneObjectData[] {
  if (meshes.length === 0) return [];
  const box = new THREE.Box3();
  const temp = new THREE.Vector3();

  for (const obj of meshes) {
    const mat = new THREE.Matrix4().compose(
      new THREE.Vector3(...obj.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...obj.rotation)),
      new THREE.Vector3(...obj.scale),
    );
    for (let i = 0; i < obj.mesh.vertices.length; i += 3) {
      temp
        .set(obj.mesh.vertices[i], obj.mesh.vertices[i + 1], obj.mesh.vertices[i + 2])
        .applyMatrix4(mat);
      box.expandByPoint(temp);
    }
  }

  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z);
  const scaleFactor = maxDim > 8 || (maxDim > 0 && maxDim < 0.25) ? 4 / maxDim : 1;

  for (const obj of meshes) {
    obj.position = [
      (obj.position[0] - center.x) * scaleFactor,
      (obj.position[1] - box.min.y) * scaleFactor,
      (obj.position[2] - center.z) * scaleFactor,
    ];
    obj.scale = [
      obj.scale[0] * scaleFactor,
      obj.scale[1] * scaleFactor,
      obj.scale[2] * scaleFactor,
    ];
  }
  return meshes;
}

/**
 * Imports one or more selected files together:
 * - `.glb` / `.gltf` (extracting embedded or sibling `.bin`/texture images!)
 * - `.obj` (automatically pairing sibling `.mtl` and `.png/.jpg/.webp` textures!)
 * - `.stl` (optionally pairing a selected image texture!)
 */
export async function importModelFiles(fileList: File[]): Promise<SceneObjectData[]> {
  if (fileList.length === 0) return [];

  const lowerName = (f: File) => f.name.toLowerCase();
  const isImage = (f: File) => /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name);

  const imageFiles = fileList.filter(isImage);
  const imageDataMap = new Map<string, { url: string; name: string }>();
  for (const imgFile of imageFiles) {
    const dataUrl = await readFileAsDataUrl(imgFile);
    imageDataMap.set(imgFile.name.toLowerCase(), { url: dataUrl, name: imgFile.name });
  }
  const firstImage = imageFiles.length > 0 ? imageDataMap.get(imageFiles[0].name.toLowerCase()) ?? null : null;

  const glbFile = fileList.find((f) => lowerName(f).endsWith('.glb') || lowerName(f).endsWith('.gltf'));
  const objFile = fileList.find((f) => lowerName(f).endsWith('.obj'));
  const stlFile = fileList.find((f) => lowerName(f).endsWith('.stl'));

  // GLTF / GLB with embedded or sibling external assets
  if (glbFile) {
    const baseName = glbFile.name.replace(/\.[^.]+$/, '') || 'Imported';
    const blobUrls: string[] = [];
    const assetMap = new Map<string, string>();
    for (const f of fileList) {
      const u = URL.createObjectURL(f);
      blobUrls.push(u);
      assetMap.set(f.name.toLowerCase(), u);
    }

    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      const clean = decodeURIComponent(url.split('/').pop() ?? url).toLowerCase();
      return assetMap.get(clean) ?? url;
    });

    try {
      const loader = new GLTFLoader(manager);
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        const mainUrl = assetMap.get(glbFile.name.toLowerCase())!;
        loader.load(mainUrl, (res) => resolve(res), undefined, (err) => reject(err));
      });

      const imported: SceneObjectData[] = [];
      const texCache = new Map<object, ExtractedTexture>();
      gltf.scene.updateMatrixWorld(true);
      let idx = 1;
      gltf.scene.traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry instanceof THREE.BufferGeometry) {
          const parts = splitGeometryByMaterial(child.geometry, child.material);
          const pos = new THREE.Vector3();
          const quat = new THREE.Quaternion();
          const scl = new THREE.Vector3();
          child.matrixWorld.decompose(pos, quat, scl);
          const euler = new THREE.Euler().setFromQuaternion(quat);

          for (let p = 0; p < parts.length; p++) {
            const part = parts[p];
            // glTF 2.0 spec uses top-left UV origin (texture.flipY = false).
            // Flip V (1 - v) on import so all UVs use standard bottom-left UV space.
            const editable = bufferGeometryToEditableMesh(part.geometry, true);
            if (part.ownsGeo) part.geometry.dispose();
            if (editable.faces.length === 0) continue;

            const partSuffix =
              parts.length > 1
                ? `_${part.material.name || p + 1}`
                : idx > 1 && !child.name
                  ? `_${idx}`
                  : '';
            imported.push({
              id: generateId(),
              name: `${child.name || baseName}${partSuffix}`,
              primitive: 'imported',
              position: [pos.x, pos.y, pos.z],
              rotation: [euler.x, euler.y, euler.z],
              scale: [scl.x, scl.y, scl.z],
              visible: true,
              locked: false,
              material: extractMaterialProps(part.material, firstImage, texCache, true),
              mesh: editable,
              meshVersion: 1,
            });
            idx++;
          }
          child.geometry.dispose();
        }
      });
      return normalizeImportedObjects(imported);
    } finally {
      blobUrls.forEach((u) => URL.revokeObjectURL(u));
    }
  }

  // OBJ + optional MTL + sibling texture images
  if (objFile) {
    const baseName = objFile.name.replace(/\.[^.]+$/, '') || 'Imported';
    const mtlFile = fileList.find((f) => lowerName(f).endsWith('.mtl'));
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      const clean = decodeURIComponent(url.split(/[\\/]/).pop() ?? url).toLowerCase();
      return imageDataMap.get(clean)?.url ?? url;
    });

    const objLoader = new OBJLoader(manager);
    const mtlTexLookup = new Map<string, { url: string; name: string }>();

    if (mtlFile) {
      const mtlText = await mtlFile.text();
      // Parse map_Kd references manually so texture data URLs attach synchronously & reliably
      let currentMat = '';
      for (const rawLine of mtlText.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line.toLowerCase().startsWith('newmtl ')) {
          currentMat = line.slice(7).trim();
        } else if (line.toLowerCase().startsWith('map_kd ') && currentMat) {
          const texToken = line.slice(7).trim().split(/[\\/]/).pop()?.toLowerCase() ?? '';
          const match = imageDataMap.get(texToken);
          if (match) mtlTexLookup.set(currentMat, match);
        }
      }
      const mtlLoader = new MTLLoader(manager);
      const materials = mtlLoader.parse(mtlText, '');
      materials.preload();
      objLoader.setMaterials(materials);
    }

    const text = await objFile.text();
    const group = objLoader.parse(text);
    const imported: SceneObjectData[] = [];
    const texCache = new Map<object, ExtractedTexture>();
    group.updateMatrixWorld(true);
    let idx = 1;
    group.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry instanceof THREE.BufferGeometry) {
        const parts = splitGeometryByMaterial(child.geometry, child.material);
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scl = new THREE.Vector3();
        child.matrixWorld.decompose(pos, quat, scl);
        const euler = new THREE.Euler().setFromQuaternion(quat);

        for (let p = 0; p < parts.length; p++) {
          const part = parts[p];
          const editable = bufferGeometryToEditableMesh(part.geometry, false);
          if (part.ownsGeo) part.geometry.dispose();
          if (editable.faces.length === 0) continue;

          const matName = part.material?.name ?? '';
          const matchedTex = mtlTexLookup.get(matName) ?? firstImage;
          const partSuffix =
            parts.length > 1
              ? `_${matName || p + 1}`
              : idx > 1 && !child.name
                ? `_${idx}`
                : '';
          imported.push({
            id: generateId(),
            name: `${child.name || baseName}${partSuffix}`,
            primitive: 'imported',
            position: [pos.x, pos.y, pos.z],
            rotation: [euler.x, euler.y, euler.z],
            scale: [scl.x, scl.y, scl.z],
            visible: true,
            locked: false,
            material: extractMaterialProps(part.material, matchedTex, texCache, false),
            mesh: editable,
            meshVersion: 1,
          });
          idx++;
        }
        child.geometry.dispose();
      }
    });
    return normalizeImportedObjects(imported);
  }

  // STL + optional paired texture
  if (stlFile) {
    const baseName = stlFile.name.replace(/\.[^.]+$/, '') || 'Imported';
    const buffer = await stlFile.arrayBuffer();
    const loader = new STLLoader();
    const geometry = loader.parse(buffer);
    const editable = bufferGeometryToEditableMesh(geometry);
    geometry.dispose();
    if (editable.faces.length === 0) return [];
    return normalizeImportedObjects([
      {
        id: generateId(),
        name: baseName,
        primitive: 'imported',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        visible: true,
        locked: false,
        material: {
          color: firstImage ? '#ffffff' : '#9aa7bc',
          roughness: 0.42,
          metalness: 0.2,
          opacity: 1,
          flatShading: false,
          doubleSided: true,
          mapUrl: firstImage?.url ?? null,
          mapName: firstImage?.name ?? null,
          uvScale: [1, 1],
          uvOffset: [0, 0],
          uvRotation: 0,
          showUvChecker: false,
        },
        mesh: editable,
        meshVersion: 1,
      },
    ]);
  }

  // PLY (Stanford Polygon Format — Blender sculpts / 3D scans)
  const plyFile = fileList.find((f) => lowerName(f).endsWith('.ply'));
  if (plyFile) {
    const { PLYLoader } = await import('three/examples/jsm/loaders/PLYLoader.js');
    const baseName = plyFile.name.replace(/\.[^.]+$/, '') || 'Imported';
    const buffer = await plyFile.arrayBuffer();
    const loader = new PLYLoader();
    const geometry = loader.parse(buffer);
    const editable = bufferGeometryToEditableMesh(geometry, false);
    geometry.dispose();
    if (editable.faces.length === 0) return [];
    return normalizeImportedObjects([
      {
        id: generateId(),
        name: baseName,
        primitive: 'imported',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        visible: true,
        locked: false,
        material: {
          color: firstImage ? '#ffffff' : '#9aa7bc',
          roughness: 0.45,
          metalness: 0.12,
          opacity: 1,
          flatShading: false,
          doubleSided: true,
          mapUrl: firstImage?.url ?? null,
          mapName: firstImage?.name ?? null,
          uvScale: [1, 1],
          uvOffset: [0, 0],
          uvRotation: 0,
          showUvChecker: false,
        },
        mesh: editable,
        meshVersion: 1,
      },
    ]);
  }

  // FBX (Autodesk / Blender / Game engines) with embedded or sibling textures
  const fbxFile = fileList.find((f) => lowerName(f).endsWith('.fbx'));
  if (fbxFile) {
    const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
    const baseName = fbxFile.name.replace(/\.[^.]+$/, '') || 'Imported';
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => {
      const clean = decodeURIComponent(url.split(/[\\/]/).pop() ?? url).toLowerCase();
      return imageDataMap.get(clean)?.url ?? url;
    });
    const buffer = await fbxFile.arrayBuffer();
    const loader = new FBXLoader(manager);
    const group = loader.parse(buffer, '');
    const imported: SceneObjectData[] = [];
    const texCache = new Map<object, ExtractedTexture>();
    group.updateMatrixWorld(true);
    let idx = 1;
    group.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry instanceof THREE.BufferGeometry) {
        const parts = splitGeometryByMaterial(child.geometry, child.material);
        const pos = new THREE.Vector3();
        const quat = new THREE.Quaternion();
        const scl = new THREE.Vector3();
        child.matrixWorld.decompose(pos, quat, scl);
        const euler = new THREE.Euler().setFromQuaternion(quat);
        for (let p = 0; p < parts.length; p++) {
          const part = parts[p];
          const editable = bufferGeometryToEditableMesh(part.geometry, false);
          if (part.ownsGeo) part.geometry.dispose();
          if (editable.faces.length === 0) continue;
          const partSuffix =
            parts.length > 1
              ? `_${part.material.name || p + 1}`
              : idx > 1 && !child.name
                ? `_${idx}`
                : '';
          imported.push({
            id: generateId(),
            name: `${child.name || baseName}${partSuffix}`,
            primitive: 'imported',
            position: [pos.x, pos.y, pos.z],
            rotation: [euler.x, euler.y, euler.z],
            scale: [scl.x, scl.y, scl.z],
            visible: true,
            locked: false,
            material: extractMaterialProps(part.material, firstImage, texCache, false),
            mesh: editable,
            meshVersion: 1,
          });
          idx++;
        }
        child.geometry.dispose();
      }
    });
    return normalizeImportedObjects(imported);
  }

  throw new Error('Select a .glb, .gltf, .fbx, .obj (+ .mtl/textures), .stl, or .ply file.');
}

export function exportProjectJson(project: ProjectFile): void {
  const json = JSON.stringify(project, null, 2);
  triggerDownload(
    new Blob([json], { type: 'application/json' }),
    `${sanitizeFilename(project.name)}.mf3d.json`,
  );
}

export async function importProjectJson(file: File): Promise<ProjectFile> {
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<ProjectFile>;
  if (parsed.format !== 'miniforge3d' || !Array.isArray(parsed.objects)) {
    throw new Error('Invalid MiniForge 3D project file (.mf3d.json).');
  }
  return {
    format: 'miniforge3d',
    version: 1,
    name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Opened Scene',
    savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    totalFrames: typeof parsed.totalFrames === 'number' ? parsed.totalFrames : 120,
    objects: parsed.objects,
    keyframes: Array.isArray(parsed.keyframes) ? parsed.keyframes : [],
  };
}

export function saveAutosave(project: ProjectFile): void {
  try {
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(project));
  } catch {
    // Ignore quota errors on large textured meshes
  }
}

export function loadAutosave(): ProjectFile | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ProjectFile>;
    if (parsed.format === 'miniforge3d' && Array.isArray(parsed.objects)) {
      return parsed as ProjectFile;
    }
    return null;
  } catch {
    return null;
  }
}

export function listRecentProjects(): RecentProjectMeta[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as RecentProjectMeta[]) : [];
  } catch {
    return [];
  }
}

export function pushRecentProject(project: ProjectFile): RecentProjectMeta[] {
  const current = listRecentProjects().filter((p) => p.name !== project.name);
  const entry: RecentProjectMeta = {
    id: generateId(),
    name: project.name,
    savedAt: project.savedAt,
    objectCount: project.objects.length,
    data: project,
  };
  const next = [entry, ...current].slice(0, MAX_RECENT);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next.slice(0, 2)));
    } catch {
      // Ignore if storage quota exceeded
    }
  }
  return next;
}

export function removeRecentProject(id: string): RecentProjectMeta[] {
  const next = listRecentProjects().filter((p) => p.id !== id);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}
