import * as THREE from 'three';
import {
  EditableMeshData,
  EdgePair,
  EditSelectionMode,
  MeshStats,
  UvProjectionType,
} from './types';

function vertexHash(x: number, y: number, z: number, precision = 10000): string {
  const rx = Math.round(x * precision);
  const ry = Math.round(y * precision);
  const rz = Math.round(z * precision);
  return `${rx},${ry},${rz}`;
}

export function edgeKey(a: number, b: number): string {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

function getFaceUvTuple(
  uvs: number[] | undefined,
  faceIndex: number,
): [number, number, number, number, number, number] {
  const base = faceIndex * 6;
  if (uvs && base + 5 < uvs.length) {
    return [
      uvs[base],
      uvs[base + 1],
      uvs[base + 2],
      uvs[base + 3],
      uvs[base + 4],
      uvs[base + 5],
    ];
  }
  return [0, 0, 1, 0, 0.5, 1];
}

function computeBoxUvForVertex(
  x: number,
  y: number,
  z: number,
  nx: number,
  ny: number,
  nz: number,
  scale = 0.5,
): [number, number] {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ax >= ay && ax >= az) {
    return [z * scale + 0.5, y * scale + 0.5];
  }
  if (ay >= ax && ay >= az) {
    return [x * scale + 0.5, z * scale + 0.5];
  }
  return [x * scale + 0.5, y * scale + 0.5];
}

function appendBoxUvFace(
  uvs: number[],
  verts: number[],
  a: number,
  b: number,
  c: number,
): void {
  const ax = verts[a * 3] ?? 0;
  const ay = verts[a * 3 + 1] ?? 0;
  const az = verts[a * 3 + 2] ?? 0;
  const bx = verts[b * 3] ?? 0;
  const by = verts[b * 3 + 1] ?? 0;
  const bz = verts[b * 3 + 2] ?? 0;
  const cx = verts[c * 3] ?? 0;
  const cy = verts[c * 3 + 1] ?? 0;
  const cz = verts[c * 3 + 2] ?? 0;

  const ux = bx - ax;
  const uy = by - ay;
  const uz = bz - az;
  const vx = cx - ax;
  const vy = cy - ay;
  const vz = cz - az;
  const nx = uy * vz - uz * vy;
  const ny = uz * vx - ux * vz;
  const nz = ux * vy - uy * vx;

  const [ua, va] = computeBoxUvForVertex(ax, ay, az, nx, ny, nz);
  const [ub, vb] = computeBoxUvForVertex(bx, by, bz, nx, ny, nz);
  const [uc, vc] = computeBoxUvForVertex(cx, cy, cz, nx, ny, nz);
  uvs.push(ua, va, ub, vb, uc, vc);
}

/**
 * Converts a Three.js BufferGeometry into a welded EditableMeshData while
 * preserving exact per-face-corner UV coordinates (so texture seams never break).
 * Pass `flipUvY = true` for glTF/GLB assets (whose spec uses top-left UV origin,
 * `texture.flipY = false`) so UVs normalize to standard bottom-left UV space.
 */
export function bufferGeometryToEditableMesh(
  geometry: THREE.BufferGeometry,
  flipUvY = false,
): EditableMeshData {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count === 0) {
    return { vertices: [], faces: [], uvs: [] };
  }

  // Adaptive weld precision so tiny GLB models (e.g. 0.01m pre-scale) don't collapse faces
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
  }
  const extent = Math.max(maxX - minX, maxY - minY, maxZ - minZ);
  const weldPrecision =
    extent > 0 ? Math.max(500, Math.min(1_000_000, 100_000 / extent)) : 10000;

  const uvAttr = geometry.getAttribute('uv');
  const indexAttr = geometry.getIndex();
  const vertexMap = new Map<string, number>();
  const vertices: number[] = [];
  const remap: number[] = new Array<number>(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const hash = vertexHash(x, y, z, weldPrecision);
    let idx = vertexMap.get(hash);
    if (idx === undefined) {
      idx = vertices.length / 3;
      vertices.push(x, y, z);
      vertexMap.set(hash, idx);
    }
    remap[i] = idx;
  }

  const faces: [number, number, number][] = [];
  const uvs: number[] = [];
  const mapV = (vVal: number) => (flipUvY ? 1 - vVal : vVal);

  if (indexAttr) {
    for (let i = 0; i + 2 < indexAttr.count; i += 3) {
      const ia = indexAttr.getX(i);
      const ib = indexAttr.getX(i + 1);
      const ic = indexAttr.getX(i + 2);
      const a = remap[ia];
      const b = remap[ib];
      const c = remap[ic];
      if (a !== b && b !== c && c !== a) {
        faces.push([a, b, c]);
        if (uvAttr) {
          uvs.push(
            uvAttr.getX(ia),
            mapV(uvAttr.getY(ia)),
            uvAttr.getX(ib),
            mapV(uvAttr.getY(ib)),
            uvAttr.getX(ic),
            mapV(uvAttr.getY(ic)),
          );
        }
      }
    }
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) {
      const a = remap[i];
      const b = remap[i + 1];
      const c = remap[i + 2];
      if (a !== b && b !== c && c !== a) {
        faces.push([a, b, c]);
        if (uvAttr) {
          uvs.push(
            uvAttr.getX(i),
            mapV(uvAttr.getY(i)),
            uvAttr.getX(i + 1),
            mapV(uvAttr.getY(i + 1)),
            uvAttr.getX(i + 2),
            mapV(uvAttr.getY(i + 2)),
          );
        }
      }
    }
  }

  const mesh: EditableMeshData = { vertices, faces };
  if (uvAttr && uvs.length === faces.length * 6) {
    mesh.uvs = uvs;
  } else {
    mesh.uvs = generateBoxUvs(vertices, faces);
  }
  return mesh;
}

/**
 * Flips all U or V coordinates on a mesh (1 - coord). Useful for fixing non-standard textures.
 */
export function flipMeshUvs(mesh: EditableMeshData, axis: 'u' | 'v'): EditableMeshData {
  const src =
    mesh.uvs && mesh.uvs.length === mesh.faces.length * 6
      ? mesh.uvs
      : generateBoxUvs(mesh.vertices, mesh.faces);
  const next = new Array<number>(src.length);
  for (let i = 0; i < src.length; i += 2) {
    next[i] = axis === 'u' ? 1 - src[i] : src[i];
    next[i + 1] = axis === 'v' ? 1 - src[i + 1] : src[i + 1];
  }
  return {
    vertices: [...mesh.vertices],
    faces: mesh.faces.map((f) => [f[0], f[1], f[2]] as [number, number, number]),
    uvs: next,
  };
}

function generateBoxUvs(vertices: number[], faces: [number, number, number][]): number[] {
  const uvs: number[] = [];
  for (const [a, b, c] of faces) {
    appendBoxUvFace(uvs, vertices, a, b, c);
  }
  return uvs;
}

/**
 * Generates a Three.js BufferGeometry with positions, UVs, and either flat or
 * smooth vertex normals depending on `smoothNormals`.
 */
export function editableMeshToBufferGeometry(
  mesh: EditableMeshData,
  smoothNormals = false,
): THREE.BufferGeometry {
  const faceCount = mesh.faces.length;
  const positions = new Float32Array(faceCount * 9);
  const uvArray = new Float32Array(faceCount * 6);
  const v = mesh.vertices;
  const srcUvs = mesh.uvs && mesh.uvs.length === faceCount * 6 ? mesh.uvs : null;

  for (let f = 0; f < faceCount; f++) {
    const [a, b, c] = mesh.faces[f];
    const pBase = f * 9;
    positions[pBase] = v[a * 3] ?? 0;
    positions[pBase + 1] = v[a * 3 + 1] ?? 0;
    positions[pBase + 2] = v[a * 3 + 2] ?? 0;

    positions[pBase + 3] = v[b * 3] ?? 0;
    positions[pBase + 4] = v[b * 3 + 1] ?? 0;
    positions[pBase + 5] = v[b * 3 + 2] ?? 0;

    positions[pBase + 6] = v[c * 3] ?? 0;
    positions[pBase + 7] = v[c * 3 + 1] ?? 0;
    positions[pBase + 8] = v[c * 3 + 2] ?? 0;

    const uBase = f * 6;
    if (srcUvs) {
      uvArray[uBase] = srcUvs[uBase];
      uvArray[uBase + 1] = srcUvs[uBase + 1];
      uvArray[uBase + 2] = srcUvs[uBase + 2];
      uvArray[uBase + 3] = srcUvs[uBase + 3];
      uvArray[uBase + 4] = srcUvs[uBase + 4];
      uvArray[uBase + 5] = srcUvs[uBase + 5];
    } else {
      const tmp: number[] = [];
      appendBoxUvFace(tmp, v, a, b, c);
      uvArray[uBase] = tmp[0];
      uvArray[uBase + 1] = tmp[1];
      uvArray[uBase + 2] = tmp[2];
      uvArray[uBase + 3] = tmp[3];
      uvArray[uBase + 4] = tmp[4];
      uvArray[uBase + 5] = tmp[5];
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));

  if (smoothNormals && faceCount > 0) {
    // Compute area-weighted smooth normals across welded vertex indices
    const vertCount = Math.floor(v.length / 3);
    const accum = new Float32Array(vertCount * 3);
    for (let f = 0; f < faceCount; f++) {
      const [a, b, c] = mesh.faces[f];
      const ax = v[a * 3];
      const ay = v[a * 3 + 1];
      const az = v[a * 3 + 2];
      const ux = v[b * 3] - ax;
      const uy = v[b * 3 + 1] - ay;
      const uz = v[b * 3 + 2] - az;
      const wx = v[c * 3] - ax;
      const wy = v[c * 3 + 1] - ay;
      const wz = v[c * 3 + 2] - az;
      const nx = uy * wz - uz * wy;
      const ny = uz * wx - ux * wz;
      const nz = ux * wy - uy * wx;
      accum[a * 3] += nx;
      accum[a * 3 + 1] += ny;
      accum[a * 3 + 2] += nz;
      accum[b * 3] += nx;
      accum[b * 3 + 1] += ny;
      accum[b * 3 + 2] += nz;
      accum[c * 3] += nx;
      accum[c * 3 + 1] += ny;
      accum[c * 3 + 2] += nz;
    }
    for (let i = 0; i < vertCount; i++) {
      const nx = accum[i * 3];
      const ny = accum[i * 3 + 1];
      const nz = accum[i * 3 + 2];
      const len = Math.hypot(nx, ny, nz) || 1;
      accum[i * 3] = nx / len;
      accum[i * 3 + 1] = ny / len;
      accum[i * 3 + 2] = nz / len;
    }
    const normals = new Float32Array(faceCount * 9);
    for (let f = 0; f < faceCount; f++) {
      const [a, b, c] = mesh.faces[f];
      const pBase = f * 9;
      normals[pBase] = accum[a * 3];
      normals[pBase + 1] = accum[a * 3 + 1];
      normals[pBase + 2] = accum[a * 3 + 2];
      normals[pBase + 3] = accum[b * 3];
      normals[pBase + 4] = accum[b * 3 + 1];
      normals[pBase + 5] = accum[b * 3 + 2];
      normals[pBase + 6] = accum[c * 3];
      normals[pBase + 7] = accum[c * 3 + 1];
      normals[pBase + 8] = accum[c * 3 + 2];
    }
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  } else {
    geometry.computeVertexNormals();
  }

  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function cloneEditableMesh(mesh: EditableMeshData): EditableMeshData {
  return {
    vertices: mesh.vertices.slice(),
    faces: mesh.faces.map((f) => [f[0], f[1], f[2]] as [number, number, number]),
    uvs: mesh.uvs ? mesh.uvs.slice() : undefined,
  };
}

export function extractUniqueEdges(mesh: EditableMeshData): EdgePair[] {
  const seen = new Set<string>();
  const edges: EdgePair[] = [];

  for (const [a, b, c] of mesh.faces) {
    const pairs: [number, number][] = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [p, q] of pairs) {
      const key = edgeKey(p, q);
      if (!seen.has(key)) {
        seen.add(key);
        edges.push({ a: Math.min(p, q), b: Math.max(p, q), key });
      }
    }
  }
  return edges;
}

export function computeMeshStats(mesh: EditableMeshData): MeshStats {
  return {
    vertices: Math.floor(mesh.vertices.length / 3),
    edges: extractUniqueEdges(mesh).length,
    faces: mesh.faces.length,
    hasUvs: Boolean(mesh.uvs && mesh.uvs.length === mesh.faces.length * 6),
  };
}

export function computeFaceNormal(mesh: EditableMeshData, faceIndex: number): THREE.Vector3 {
  const face = mesh.faces[faceIndex];
  if (!face) return new THREE.Vector3(0, 1, 0);
  const v = mesh.vertices;
  const [a, b, c] = face;
  const va = new THREE.Vector3(v[a * 3], v[a * 3 + 1], v[a * 3 + 2]);
  const vb = new THREE.Vector3(v[b * 3], v[b * 3 + 1], v[b * 3 + 2]);
  const vc = new THREE.Vector3(v[c * 3], v[c * 3 + 1], v[c * 3 + 2]);
  const normal = vb.sub(va).cross(vc.sub(va));
  if (normal.lengthSq() < 1e-10) return new THREE.Vector3(0, 1, 0);
  return normal.normalize();
}

export function getSelectedVertexIndices(
  mesh: EditableMeshData,
  mode: EditSelectionMode,
  selectedIndices: number[],
): number[] {
  const set = new Set<number>();
  const vertCount = Math.floor(mesh.vertices.length / 3);

  if (mode === 'vertex') {
    for (const idx of selectedIndices) {
      if (idx >= 0 && idx < vertCount) set.add(idx);
    }
  } else if (mode === 'edge') {
    const edges = extractUniqueEdges(mesh);
    for (const idx of selectedIndices) {
      const e = edges[idx];
      if (e) {
        set.add(e.a);
        set.add(e.b);
      }
    }
  } else {
    for (const idx of selectedIndices) {
      const f = mesh.faces[idx];
      if (f) {
        set.add(f[0]);
        set.add(f[1]);
        set.add(f[2]);
      }
    }
  }
  return Array.from(set);
}

export function computeSelectionCentroid(
  mesh: EditableMeshData,
  mode: EditSelectionMode,
  selectedIndices: number[],
): THREE.Vector3 | null {
  const vIndices = getSelectedVertexIndices(mesh, mode, selectedIndices);
  if (vIndices.length === 0) return null;
  const sum = new THREE.Vector3();
  for (const vi of vIndices) {
    sum.x += mesh.vertices[vi * 3];
    sum.y += mesh.vertices[vi * 3 + 1];
    sum.z += mesh.vertices[vi * 3 + 2];
  }
  return sum.divideScalar(vIndices.length);
}

export function compactEditableMesh(mesh: EditableMeshData): EditableMeshData {
  const used = new Set<number>();
  for (const [a, b, c] of mesh.faces) {
    used.add(a);
    used.add(b);
    used.add(c);
  }
  const remap = new Map<number, number>();
  const newVerts: number[] = [];
  const oldCount = Math.floor(mesh.vertices.length / 3);
  for (let i = 0; i < oldCount; i++) {
    if (used.has(i)) {
      remap.set(i, newVerts.length / 3);
      newVerts.push(mesh.vertices[i * 3], mesh.vertices[i * 3 + 1], mesh.vertices[i * 3 + 2]);
    }
  }
  const newFaces: [number, number, number][] = [];
  const hasUvs = Boolean(mesh.uvs && mesh.uvs.length === mesh.faces.length * 6);
  const newUvs: number[] = [];

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const [a, b, c] = mesh.faces[fi];
    const na = remap.get(a);
    const nb = remap.get(b);
    const nc = remap.get(c);
    if (
      na !== undefined &&
      nb !== undefined &&
      nc !== undefined &&
      na !== nb &&
      nb !== nc &&
      nc !== na
    ) {
      newFaces.push([na, nb, nc]);
      if (hasUvs && mesh.uvs) {
        const uBase = fi * 6;
        newUvs.push(
          mesh.uvs[uBase],
          mesh.uvs[uBase + 1],
          mesh.uvs[uBase + 2],
          mesh.uvs[uBase + 3],
          mesh.uvs[uBase + 4],
          mesh.uvs[uBase + 5],
        );
      }
    }
  }
  return {
    vertices: newVerts,
    faces: newFaces,
    uvs: hasUvs ? newUvs : generateBoxUvs(newVerts, newFaces),
  };
}

/**
 * Extrudes selected faces, edges, or vertices along their averaged outward normal.
 */
export function extrudeSelection(
  source: EditableMeshData,
  mode: EditSelectionMode,
  selectedIndices: number[],
  distance = 0.45,
): { mesh: EditableMeshData; newSelection: number[] } {
  if (selectedIndices.length === 0) {
    return { mesh: cloneEditableMesh(source), newSelection: [] };
  }

  const mesh = cloneEditableMesh(source);
  const srcUvs = mesh.uvs && mesh.uvs.length === mesh.faces.length * 6 ? mesh.uvs : generateBoxUvs(mesh.vertices, mesh.faces);

  if (mode === 'face') {
    const validFaces = selectedIndices.filter((i) => i >= 0 && i < mesh.faces.length);
    if (validFaces.length === 0) return { mesh, newSelection: [] };

    const faceSet = new Set(validFaces);
    const avgNormal = new THREE.Vector3();
    for (const fi of validFaces) avgNormal.add(computeFaceNormal(mesh, fi));
    if (avgNormal.lengthSq() < 1e-8) avgNormal.set(0, 1, 0);
    else avgNormal.normalize();

    const edgeCount = new Map<string, { a: number; b: number; count: number }>();
    for (const fi of validFaces) {
      const [a, b, c] = mesh.faces[fi];
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ] as [number, number][]) {
        const key = edgeKey(u, v);
        const existing = edgeCount.get(key);
        if (existing) existing.count += 1;
        else edgeCount.set(key, { a: u, b: v, count: 1 });
      }
    }

    const dupMap = new Map<number, number>();
    for (const fi of validFaces) {
      for (const vi of mesh.faces[fi]) {
        if (!dupMap.has(vi)) {
          const newIdx = mesh.vertices.length / 3;
          mesh.vertices.push(
            mesh.vertices[vi * 3] + avgNormal.x * distance,
            mesh.vertices[vi * 3 + 1] + avgNormal.y * distance,
            mesh.vertices[vi * 3 + 2] + avgNormal.z * distance,
          );
          dupMap.set(vi, newIdx);
        }
      }
    }

    const newFaces: [number, number, number][] = [];
    const newUvs: number[] = [];
    for (let i = 0; i < mesh.faces.length; i++) {
      if (!faceSet.has(i)) {
        newFaces.push(mesh.faces[i]);
        newUvs.push(...getFaceUvTuple(srcUvs, i));
      }
    }

    for (const entry of edgeCount.values()) {
      if (entry.count === 1) {
        const u = entry.a;
        const v = entry.b;
        const u2 = dupMap.get(u)!;
        const v2 = dupMap.get(v)!;
        newFaces.push([u, v, v2]);
        appendBoxUvFace(newUvs, mesh.vertices, u, v, v2);
        newFaces.push([u, v2, u2]);
        appendBoxUvFace(newUvs, mesh.vertices, u, v2, u2);
      }
    }

    const newSelection: number[] = [];
    for (const fi of validFaces) {
      const [a, b, c] = mesh.faces[fi];
      newSelection.push(newFaces.length);
      newFaces.push([dupMap.get(a)!, dupMap.get(b)!, dupMap.get(c)!]);
      newUvs.push(...getFaceUvTuple(srcUvs, fi));
    }

    mesh.faces = newFaces;
    mesh.uvs = newUvs;
    return { mesh, newSelection };
  }

  if (mode === 'edge') {
    const edges = extractUniqueEdges(mesh);
    const validEdges = selectedIndices.map((i) => edges[i]).filter((e): e is EdgePair => Boolean(e));
    if (validEdges.length === 0) return { mesh, newSelection: [] };

    const avgNormal = new THREE.Vector3();
    for (const e of validEdges) {
      for (let fi = 0; fi < mesh.faces.length; fi++) {
        const f = mesh.faces[fi];
        if (f.includes(e.a) && f.includes(e.b)) {
          avgNormal.add(computeFaceNormal(mesh, fi));
        }
      }
    }
    if (avgNormal.lengthSq() < 1e-8) avgNormal.set(0, 1, 0);
    else avgNormal.normalize();

    const newUvs = srcUvs.slice();
    const dupMap = new Map<number, number>();
    for (const e of validEdges) {
      for (const vi of [e.a, e.b]) {
        if (!dupMap.has(vi)) {
          const newIdx = mesh.vertices.length / 3;
          mesh.vertices.push(
            mesh.vertices[vi * 3] + avgNormal.x * distance,
            mesh.vertices[vi * 3 + 1] + avgNormal.y * distance,
            mesh.vertices[vi * 3 + 2] + avgNormal.z * distance,
          );
          dupMap.set(vi, newIdx);
        }
      }
      const a2 = dupMap.get(e.a)!;
      const b2 = dupMap.get(e.b)!;
      mesh.faces.push([e.a, e.b, b2]);
      appendBoxUvFace(newUvs, mesh.vertices, e.a, e.b, b2);
      mesh.faces.push([e.a, b2, a2]);
      appendBoxUvFace(newUvs, mesh.vertices, e.a, b2, a2);
    }
    mesh.uvs = newUvs;

    const updatedEdges = extractUniqueEdges(mesh);
    const targetKeys = new Set(validEdges.map((e) => edgeKey(dupMap.get(e.a)!, dupMap.get(e.b)!)));
    const newSelection: number[] = [];
    updatedEdges.forEach((ue, idx) => {
      if (targetKeys.has(ue.key)) newSelection.push(idx);
    });
    return { mesh, newSelection };
  }

  // Vertex mode: push vertices along averaged adjacent normals
  return {
    mesh: shrinkFattenVertices(mesh, mode, selectedIndices, distance),
    newSelection: selectedIndices.slice(),
  };
}

/**
 * Insets selected faces toward their centroid, optionally lifting along the average normal (Bevel!).
 */
export function insetFaces(
  source: EditableMeshData,
  selectedFaceIndices: number[],
  amount = 0.28,
  depthOffset = 0,
): { mesh: EditableMeshData; newSelection: number[] } {
  const clamped = THREE.MathUtils.clamp(amount, 0.05, 0.85);
  const mesh = cloneEditableMesh(source);
  const srcUvs = mesh.uvs && mesh.uvs.length === mesh.faces.length * 6 ? mesh.uvs : generateBoxUvs(mesh.vertices, mesh.faces);
  const validFaces = selectedFaceIndices.filter((i) => i >= 0 && i < mesh.faces.length);
  if (validFaces.length === 0) return { mesh, newSelection: [] };

  const faceSet = new Set(validFaces);
  const newFaces: [number, number, number][] = [];
  const newUvs: number[] = [];
  for (let i = 0; i < mesh.faces.length; i++) {
    if (!faceSet.has(i)) {
      newFaces.push(mesh.faces[i]);
      newUvs.push(...getFaceUvTuple(srcUvs, i));
    }
  }

  const regionVerts = new Set<number>();
  const avgNormal = new THREE.Vector3();
  for (const fi of validFaces) {
    for (const vi of mesh.faces[fi]) regionVerts.add(vi);
    avgNormal.add(computeFaceNormal(mesh, fi));
  }
  if (avgNormal.lengthSq() < 1e-8) avgNormal.set(0, 1, 0);
  else avgNormal.normalize();

  const centroid = new THREE.Vector3();
  for (const vi of regionVerts) {
    centroid.x += mesh.vertices[vi * 3];
    centroid.y += mesh.vertices[vi * 3 + 1];
    centroid.z += mesh.vertices[vi * 3 + 2];
  }
  centroid.divideScalar(Math.max(1, regionVerts.size));

  const edgeCount = new Map<string, { a: number; b: number; count: number }>();
  for (const fi of validFaces) {
    const [a, b, c] = mesh.faces[fi];
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ] as [number, number][]) {
      const key = edgeKey(u, v);
      const ex = edgeCount.get(key);
      if (ex) ex.count += 1;
      else edgeCount.set(key, { a: u, b: v, count: 1 });
    }
  }

  const innerMap = new Map<number, number>();
  for (const vi of regionVerts) {
    const vx = mesh.vertices[vi * 3];
    const vy = mesh.vertices[vi * 3 + 1];
    const vz = mesh.vertices[vi * 3 + 2];
    const newIdx = mesh.vertices.length / 3;
    mesh.vertices.push(
      THREE.MathUtils.lerp(vx, centroid.x, clamped) + avgNormal.x * depthOffset,
      THREE.MathUtils.lerp(vy, centroid.y, clamped) + avgNormal.y * depthOffset,
      THREE.MathUtils.lerp(vz, centroid.z, clamped) + avgNormal.z * depthOffset,
    );
    innerMap.set(vi, newIdx);
  }

  for (const entry of edgeCount.values()) {
    if (entry.count === 1) {
      const u = entry.a;
      const v = entry.b;
      const u2 = innerMap.get(u)!;
      const v2 = innerMap.get(v)!;
      newFaces.push([u, v, v2]);
      appendBoxUvFace(newUvs, mesh.vertices, u, v, v2);
      newFaces.push([u, v2, u2]);
      appendBoxUvFace(newUvs, mesh.vertices, u, v2, u2);
    }
  }

  const newSelection: number[] = [];
  for (const fi of validFaces) {
    const [a, b, c] = mesh.faces[fi];
    newSelection.push(newFaces.length);
    newFaces.push([innerMap.get(a)!, innerMap.get(b)!, innerMap.get(c)!]);
    newUvs.push(...getFaceUvTuple(srcUvs, fi));
  }

  mesh.faces = newFaces;
  mesh.uvs = newUvs;
  return { mesh, newSelection };
}

/**
 * Subdivides selected faces (or the whole mesh if none selected) into 4 triangles per triangle,
 * sharing edge midpoint vertices cleanly and interpolating per-loop UVs.
 */
export function subdivideMesh(
  source: EditableMeshData,
  selectedFaceIndices: number[],
): { mesh: EditableMeshData; newSelection: number[] } {
  const mesh = cloneEditableMesh(source);
  const srcUvs = mesh.uvs && mesh.uvs.length === mesh.faces.length * 6 ? mesh.uvs : generateBoxUvs(mesh.vertices, mesh.faces);
  const targetSet =
    selectedFaceIndices.length > 0
      ? new Set(selectedFaceIndices.filter((i) => i >= 0 && i < mesh.faces.length))
      : new Set(mesh.faces.map((_, i) => i));

  const midCache = new Map<string, number>();
  const getMidpoint = (u: number, v: number): number => {
    const key = edgeKey(u, v);
    const cached = midCache.get(key);
    if (cached !== undefined) return cached;
    const idx = mesh.vertices.length / 3;
    mesh.vertices.push(
      (mesh.vertices[u * 3] + mesh.vertices[v * 3]) * 0.5,
      (mesh.vertices[u * 3 + 1] + mesh.vertices[v * 3 + 1]) * 0.5,
      (mesh.vertices[u * 3 + 2] + mesh.vertices[v * 3 + 2]) * 0.5,
    );
    midCache.set(key, idx);
    return idx;
  };

  const newFaces: [number, number, number][] = [];
  const newUvs: number[] = [];
  const newSelection: number[] = [];

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const [a, b, c] = mesh.faces[fi];
    const [ua, va, ub, vb, uc, vc] = getFaceUvTuple(srcUvs, fi);
    if (!targetSet.has(fi)) {
      newFaces.push([a, b, c]);
      newUvs.push(ua, va, ub, vb, uc, vc);
      continue;
    }
    const ab = getMidpoint(a, b);
    const bc = getMidpoint(b, c);
    const ca = getMidpoint(c, a);
    const uab = (ua + ub) * 0.5;
    const vab = (va + vb) * 0.5;
    const ubc = (ub + uc) * 0.5;
    const vbc = (vb + vc) * 0.5;
    const uca = (uc + ua) * 0.5;
    const vca = (vc + va) * 0.5;

    const startIdx = newFaces.length;
    newFaces.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
    newUvs.push(
      ua, va, uab, vab, uca, vca,
      uab, vab, ub, vb, ubc, vbc,
      uca, vca, ubc, vbc, uc, vc,
      uab, vab, ubc, vbc, uca, vca,
    );
    if (selectedFaceIndices.length > 0) {
      newSelection.push(startIdx, startIdx + 1, startIdx + 2, startIdx + 3);
    }
  }

  mesh.faces = newFaces;
  mesh.uvs = newUvs;
  return { mesh, newSelection };
}

/**
 * Pokes selected faces by inserting a center vertex and splitting each triangle into 3.
 */
export function pokeFaces(
  source: EditableMeshData,
  selectedFaceIndices: number[],
  offset = 0,
): { mesh: EditableMeshData; newSelection: number[] } {
  const mesh = cloneEditableMesh(source);
  const srcUvs = mesh.uvs && mesh.uvs.length === mesh.faces.length * 6 ? mesh.uvs : generateBoxUvs(mesh.vertices, mesh.faces);
  const targetSet = new Set(selectedFaceIndices.filter((i) => i >= 0 && i < mesh.faces.length));
  if (targetSet.size === 0) return { mesh, newSelection: [] };

  const newFaces: [number, number, number][] = [];
  const newUvs: number[] = [];
  const newSelection: number[] = [];

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const [a, b, c] = mesh.faces[fi];
    const [ua, va, ub, vb, uc, vc] = getFaceUvTuple(srcUvs, fi);
    if (!targetSet.has(fi)) {
      newFaces.push([a, b, c]);
      newUvs.push(ua, va, ub, vb, uc, vc);
      continue;
    }
    const n = computeFaceNormal(mesh, fi);
    const centerIdx = mesh.vertices.length / 3;
    mesh.vertices.push(
      (mesh.vertices[a * 3] + mesh.vertices[b * 3] + mesh.vertices[c * 3]) / 3 + n.x * offset,
      (mesh.vertices[a * 3 + 1] + mesh.vertices[b * 3 + 1] + mesh.vertices[c * 3 + 1]) / 3 + n.y * offset,
      (mesh.vertices[a * 3 + 2] + mesh.vertices[b * 3 + 2] + mesh.vertices[c * 3 + 2]) / 3 + n.z * offset,
    );
    const um = (ua + ub + uc) / 3;
    const vm = (va + vb + vc) / 3;
    const base = newFaces.length;
    newFaces.push([a, b, centerIdx], [b, c, centerIdx], [c, a, centerIdx]);
    newUvs.push(
      ua, va, ub, vb, um, vm,
      ub, vb, uc, vc, um, vm,
      uc, vc, ua, va, um, vm,
    );
    newSelection.push(base, base + 1, base + 2);
  }

  mesh.faces = newFaces;
  mesh.uvs = newUvs;
  return { mesh, newSelection };
}

/**
 * Laplacian vertex smoothing on selected vertices (or entire mesh if none selected).
 */
export function smoothVertices(
  source: EditableMeshData,
  mode: EditSelectionMode,
  selectedIndices: number[],
  factor = 0.45,
): EditableMeshData {
  const mesh = cloneEditableMesh(source);
  const vertCount = Math.floor(mesh.vertices.length / 3);
  const neighbors: Set<number>[] = Array.from({ length: vertCount }, () => new Set<number>());
  for (const [a, b, c] of mesh.faces) {
    neighbors[a].add(b);
    neighbors[a].add(c);
    neighbors[b].add(a);
    neighbors[b].add(c);
    neighbors[c].add(a);
    neighbors[c].add(b);
  }

  const targetVerts =
    selectedIndices.length > 0
      ? getSelectedVertexIndices(mesh, mode, selectedIndices)
      : Array.from({ length: vertCount }, (_, i) => i);

  const orig = mesh.vertices.slice();
  const clamped = THREE.MathUtils.clamp(factor, 0.05, 1);

  for (const vi of targetVerts) {
    const nb = neighbors[vi];
    if (!nb || nb.size === 0) continue;
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const ni of nb) {
      sx += orig[ni * 3];
      sy += orig[ni * 3 + 1];
      sz += orig[ni * 3 + 2];
    }
    const inv = 1 / nb.size;
    mesh.vertices[vi * 3] = THREE.MathUtils.lerp(orig[vi * 3], sx * inv, clamped);
    mesh.vertices[vi * 3 + 1] = THREE.MathUtils.lerp(orig[vi * 3 + 1], sy * inv, clamped);
    mesh.vertices[vi * 3 + 2] = THREE.MathUtils.lerp(orig[vi * 3 + 2], sz * inv, clamped);
  }
  return mesh;
}

/**
 * Moves selected vertices along their averaged vertex normals (Shrink / Fatten).
 */
export function shrinkFattenVertices(
  source: EditableMeshData,
  mode: EditSelectionMode,
  selectedIndices: number[],
  distance = 0.15,
): EditableMeshData {
  const mesh = cloneEditableMesh(source);
  const vertCount = Math.floor(mesh.vertices.length / 3);
  const targetVerts =
    selectedIndices.length > 0
      ? getSelectedVertexIndices(mesh, mode, selectedIndices)
      : Array.from({ length: vertCount }, (_, i) => i);
  const accum = new Float32Array(vertCount * 3);
  const v = mesh.vertices;
  for (const [a, b, c] of mesh.faces) {
    const ux = v[b * 3] - v[a * 3];
    const uy = v[b * 3 + 1] - v[a * 3 + 1];
    const uz = v[b * 3 + 2] - v[a * 3 + 2];
    const wx = v[c * 3] - v[a * 3];
    const wy = v[c * 3 + 1] - v[a * 3 + 1];
    const wz = v[c * 3 + 2] - v[a * 3 + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    accum[a * 3] += nx;
    accum[a * 3 + 1] += ny;
    accum[a * 3 + 2] += nz;
    accum[b * 3] += nx;
    accum[b * 3 + 1] += ny;
    accum[b * 3 + 2] += nz;
    accum[c * 3] += nx;
    accum[c * 3 + 1] += ny;
    accum[c * 3 + 2] += nz;
  }

  for (const vi of targetVerts) {
    const nx = accum[vi * 3];
    const ny = accum[vi * 3 + 1];
    const nz = accum[vi * 3 + 2];
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-8) {
      mesh.vertices[vi * 3] += (nx / len) * distance;
      mesh.vertices[vi * 3 + 1] += (ny / len) * distance;
      mesh.vertices[vi * 3 + 2] += (nz / len) * distance;
    }
  }
  return mesh;
}

/**
 * Merges all selected vertices to their shared center point and removes collapsed faces.
 */
export function mergeSelectionToCenter(
  source: EditableMeshData,
  mode: EditSelectionMode,
  selectedIndices: number[],
): EditableMeshData {
  const vIndices = getSelectedVertexIndices(source, mode, selectedIndices);
  if (vIndices.length < 2) return cloneEditableMesh(source);

  const mesh = cloneEditableMesh(source);
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const vi of vIndices) {
    cx += mesh.vertices[vi * 3];
    cy += mesh.vertices[vi * 3 + 1];
    cz += mesh.vertices[vi * 3 + 2];
  }
  cx /= vIndices.length;
  cy /= vIndices.length;
  cz /= vIndices.length;

  const keep = vIndices[0];
  mesh.vertices[keep * 3] = cx;
  mesh.vertices[keep * 3 + 1] = cy;
  mesh.vertices[keep * 3 + 2] = cz;
  const collapseSet = new Set(vIndices.slice(1));

  mesh.faces = mesh.faces.map(([a, b, c]) => [
    collapseSet.has(a) ? keep : a,
    collapseSet.has(b) ? keep : b,
    collapseSet.has(c) ? keep : c,
  ] as [number, number, number]);

  return compactEditableMesh(mesh);
}

/**
 * Flips triangle winding (normals) on selected faces (or whole mesh if none selected).
 */
export function flipFaceNormals(
  source: EditableMeshData,
  selectedFaceIndices: number[],
): EditableMeshData {
  const mesh = cloneEditableMesh(source);
  const targets =
    selectedFaceIndices.length > 0
      ? new Set(selectedFaceIndices)
      : new Set(mesh.faces.map((_, i) => i));
  const hasUvs = Boolean(mesh.uvs && mesh.uvs.length === mesh.faces.length * 6);

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    if (!targets.has(fi)) continue;
    const [a, b, c] = mesh.faces[fi];
    mesh.faces[fi] = [a, c, b];
    if (hasUvs && mesh.uvs) {
      const base = fi * 6;
      const ub = mesh.uvs[base + 2];
      const vb = mesh.uvs[base + 3];
      mesh.uvs[base + 2] = mesh.uvs[base + 4];
      mesh.uvs[base + 3] = mesh.uvs[base + 5];
      mesh.uvs[base + 4] = ub;
      mesh.uvs[base + 5] = vb;
    }
  }
  return mesh;
}

/**
 * Mirrors geometry across the specified local axis (flips winding to preserve outward normals).
 */
export function mirrorMeshAxis(source: EditableMeshData, axis: 'x' | 'y' | 'z'): EditableMeshData {
  const mesh = cloneEditableMesh(source);
  const offset = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  for (let i = offset; i < mesh.vertices.length; i += 3) {
    mesh.vertices[i] = -mesh.vertices[i];
  }
  return flipFaceNormals(mesh, []);
}

/**
 * Expands current Edit Mode selection by one topological ring.
 */
export function growSubSelection(
  mesh: EditableMeshData,
  mode: EditSelectionMode,
  selectedIndices: number[],
): number[] {
  if (selectedIndices.length === 0) return [];
  const seedVerts = new Set(getSelectedVertexIndices(mesh, mode, selectedIndices));

  if (mode === 'vertex') {
    const out = new Set(seedVerts);
    for (const [a, b, c] of mesh.faces) {
      if (seedVerts.has(a) || seedVerts.has(b) || seedVerts.has(c)) {
        out.add(a);
        out.add(b);
        out.add(c);
      }
    }
    return Array.from(out);
  }

  if (mode === 'edge') {
    const edges = extractUniqueEdges(mesh);
    const out: number[] = [];
    edges.forEach((e, idx) => {
      if (seedVerts.has(e.a) || seedVerts.has(e.b)) out.push(idx);
    });
    return out;
  }

  const out: number[] = [];
  mesh.faces.forEach(([a, b, c], idx) => {
    if (seedVerts.has(a) || seedVerts.has(b) || seedVerts.has(c)) out.push(idx);
  });
  return out;
}

/**
 * Projects fresh UV coordinates onto an EditableMeshData using standard CAD projections.
 */
export function projectMeshUvs(
  source: EditableMeshData,
  projection: UvProjectionType,
): EditableMeshData {
  const mesh = cloneEditableMesh(source);
  const v = mesh.vertices;
  const count = Math.floor(v.length / 3);
  if (count === 0 || mesh.faces.length === 0) return mesh;

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = v[i * 3];
    const y = v[i * 3 + 1];
    const z = v[i * 3 + 2];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const sizeX = Math.max(1e-4, maxX - minX);
  const sizeY = Math.max(1e-4, maxY - minY);
  const sizeZ = Math.max(1e-4, maxZ - minZ);
  const maxSpan = Math.max(sizeX, sizeY, sizeZ);
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;

  const uvs: number[] = [];
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const [a, b, c] = mesh.faces[fi];
    const n = projection === 'box' ? computeFaceNormal(mesh, fi) : null;
    for (const vi of [a, b, c]) {
      const x = v[vi * 3];
      const y = v[vi * 3 + 1];
      const z = v[vi * 3 + 2];

      if (projection === 'box' && n) {
        const [u, vv] = computeBoxUvForVertex(x - cx, y - cy, z - cz, n.x, n.y, n.z, 1 / maxSpan);
        uvs.push(u, vv);
      } else if (projection === 'planar-y') {
        uvs.push((x - minX) / sizeX, 1 - (z - minZ) / sizeZ);
      } else if (projection === 'planar-z') {
        uvs.push((x - minX) / sizeX, (y - minY) / sizeY);
      } else if (projection === 'spherical') {
        const dx = x - cx;
        const dy = y - cy;
        const dz = z - cz;
        const r = Math.hypot(dx, dy, dz) || 1;
        const u = 0.5 + Math.atan2(dz, dx) / (2 * Math.PI);
        const vv = 0.5 + Math.asin(THREE.MathUtils.clamp(dy / r, -1, 1)) / Math.PI;
        uvs.push(u, vv);
      } else {
        // cylindrical around Y
        const u = 0.5 + Math.atan2(z - cz, x - cx) / (2 * Math.PI);
        const vv = (y - minY) / sizeY;
        uvs.push(u, vv);
      }
    }
  }

  mesh.uvs = uvs;
  return mesh;
}

/**
 * Deletes selected vertices, edges, or faces safely while keeping UVs aligned.
 */
export function deleteSubElements(
  source: EditableMeshData,
  mode: EditSelectionMode,
  selectedIndices: number[],
): EditableMeshData {
  if (selectedIndices.length === 0) return cloneEditableMesh(source);

  const mesh = cloneEditableMesh(source);
  const hasUvs = Boolean(mesh.uvs && mesh.uvs.length === mesh.faces.length * 6);
  const keepFaces: [number, number, number][] = [];
  const keepUvs: number[] = [];

  if (mode === 'face') {
    const removeSet = new Set(selectedIndices);
    for (let i = 0; i < mesh.faces.length; i++) {
      if (!removeSet.has(i)) {
        keepFaces.push(mesh.faces[i]);
        if (hasUvs && mesh.uvs) keepUvs.push(...getFaceUvTuple(mesh.uvs, i));
      }
    }
  } else if (mode === 'edge') {
    const edges = extractUniqueEdges(mesh);
    const removeKeys = new Set<string>();
    for (const idx of selectedIndices) {
      const e = edges[idx];
      if (e) removeKeys.add(e.key);
    }
    for (let i = 0; i < mesh.faces.length; i++) {
      const [a, b, c] = mesh.faces[i];
      if (
        !removeKeys.has(edgeKey(a, b)) &&
        !removeKeys.has(edgeKey(b, c)) &&
        !removeKeys.has(edgeKey(c, a))
      ) {
        keepFaces.push([a, b, c]);
        if (hasUvs && mesh.uvs) keepUvs.push(...getFaceUvTuple(mesh.uvs, i));
      }
    }
  } else {
    const removeVerts = new Set(selectedIndices);
    for (let i = 0; i < mesh.faces.length; i++) {
      const [a, b, c] = mesh.faces[i];
      if (!removeVerts.has(a) && !removeVerts.has(b) && !removeVerts.has(c)) {
        keepFaces.push([a, b, c]);
        if (hasUvs && mesh.uvs) keepUvs.push(...getFaceUvTuple(mesh.uvs, i));
      }
    }
  }

  mesh.faces = keepFaces;
  mesh.uvs = hasUvs ? keepUvs : undefined;
  return compactEditableMesh(mesh);
}

/**
 * Joins multiple meshes with their world transforms baked into the first object's local space,
 * preserving each mesh's per-face-corner UVs.
 */
export function joinEditableMeshes(
  items: {
    mesh: EditableMeshData;
    position: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number, number];
  }[],
): EditableMeshData {
  if (items.length === 0) return { vertices: [], faces: [], uvs: [] };

  const primary = items[0];
  const primaryMat = new THREE.Matrix4().compose(
    new THREE.Vector3(...primary.position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...primary.rotation)),
    new THREE.Vector3(...primary.scale),
  );
  const invPrimary = primaryMat.clone().invert();

  const vertices: number[] = [];
  const faces: [number, number, number][] = [];
  const uvs: number[] = [];
  const temp = new THREE.Vector3();

  for (const item of items) {
    const offset = vertices.length / 3;
    const itemMat = new THREE.Matrix4().compose(
      new THREE.Vector3(...item.position),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...item.rotation)),
      new THREE.Vector3(...item.scale),
    );
    const relMat = invPrimary.clone().multiply(itemMat);
    const count = Math.floor(item.mesh.vertices.length / 3);
    for (let i = 0; i < count; i++) {
      temp
        .set(
          item.mesh.vertices[i * 3],
          item.mesh.vertices[i * 3 + 1],
          item.mesh.vertices[i * 3 + 2],
        )
        .applyMatrix4(relMat);
      vertices.push(temp.x, temp.y, temp.z);
    }
    const itemUvs =
      item.mesh.uvs && item.mesh.uvs.length === item.mesh.faces.length * 6
        ? item.mesh.uvs
        : generateBoxUvs(item.mesh.vertices, item.mesh.faces);
    for (let fi = 0; fi < item.mesh.faces.length; fi++) {
      const [a, b, c] = item.mesh.faces[fi];
      faces.push([a + offset, b + offset, c + offset]);
      uvs.push(...getFaceUvTuple(itemUvs, fi));
    }
  }

  return { vertices, faces, uvs };
}

/**
 * Blender Ctrl+- : Shrink current vertex/edge/face selection by removing boundary elements.
 */
export function shrinkSubSelection(
  mesh: EditableMeshData,
  mode: EditSelectionMode,
  selected: number[],
): number[] {
  if (selected.length === 0) return [];
  const selSet = new Set(selected);

  if (mode === 'vertex') {
    const keep: number[] = [];
    const vertAdj = new Map<number, Set<number>>();
    for (const [a, b, c] of mesh.faces) {
      for (const [u, w] of [[a, b], [b, c], [c, a]]) {
        let s = vertAdj.get(u);
        if (!s) {
          s = new Set();
          vertAdj.set(u, s);
        }
        s.add(w);
      }
    }
    for (const vi of selected) {
      const neighbors = vertAdj.get(vi);
      if (neighbors && neighbors.size > 0) {
        let allSelected = true;
        for (const n of neighbors) {
          if (!selSet.has(n)) {
            allSelected = false;
            break;
          }
        }
        if (allSelected) keep.push(vi);
      }
    }
    return keep;
  }

  if (mode === 'edge') {
    const edges = extractUniqueEdges(mesh);
    const vertEdgeCount = new Map<number, number>();
    const vertSelEdgeCount = new Map<number, number>();
    edges.forEach((e, idx) => {
      vertEdgeCount.set(e.a, (vertEdgeCount.get(e.a) ?? 0) + 1);
      vertEdgeCount.set(e.b, (vertEdgeCount.get(e.b) ?? 0) + 1);
      if (selSet.has(idx)) {
        vertSelEdgeCount.set(e.a, (vertSelEdgeCount.get(e.a) ?? 0) + 1);
        vertSelEdgeCount.set(e.b, (vertSelEdgeCount.get(e.b) ?? 0) + 1);
      }
    });
    return selected.filter((idx) => {
      const e = edges[idx];
      if (!e) return false;
      return (
        vertSelEdgeCount.get(e.a) === vertEdgeCount.get(e.a) &&
        vertSelEdgeCount.get(e.b) === vertEdgeCount.get(e.b)
      );
    });
  }

  // Face mode: keep only faces whose vertex neighbors are all selected
  const vertFaces = new Map<number, number[]>();
  mesh.faces.forEach((f, fi) => {
    for (const vi of f) {
      let arr = vertFaces.get(vi);
      if (!arr) {
        arr = [];
        vertFaces.set(vi, arr);
      }
      arr.push(fi);
    }
  });
  return selected.filter((fi) => {
    const f = mesh.faces[fi];
    if (!f) return false;
    for (const vi of f) {
      const adj = vertFaces.get(vi) ?? [];
      for (const nfi of adj) {
        if (!selSet.has(nfi)) return false;
      }
    }
    return true;
  });
}

/**
 * Blender L : Flood-fill all connected geometry islands touching the current selection.
 */
export function selectLinkedSubElements(
  mesh: EditableMeshData,
  mode: EditSelectionMode,
  selected: number[],
): number[] {
  if (selected.length === 0) return [];
  const seedVerts = getSelectedVertexIndices(mesh, mode, selected);
  if (seedVerts.length === 0) return [];

  const vertAdj = new Map<number, number[]>();
  for (const [a, b, c] of mesh.faces) {
    for (const [u, w] of [[a, b], [b, a], [b, c], [c, b], [c, a], [a, c]]) {
      let arr = vertAdj.get(u);
      if (!arr) {
        arr = [];
        vertAdj.set(u, arr);
      }
      arr.push(w);
    }
  }

  const visited = new Set<number>(seedVerts);
  const queue = [...seedVerts];
  while (queue.length > 0) {
    const cur = queue.pop()!;
    const neighbors = vertAdj.get(cur);
    if (!neighbors) continue;
    for (const n of neighbors) {
      if (!visited.has(n)) {
        visited.add(n);
        queue.push(n);
      }
    }
  }

  if (mode === 'vertex') {
    return Array.from(visited).sort((a, b) => a - b);
  }
  if (mode === 'edge') {
    const edges = extractUniqueEdges(mesh);
    const out: number[] = [];
    edges.forEach((e, idx) => {
      if (visited.has(e.a) && visited.has(e.b)) out.push(idx);
    });
    return out;
  }
  const out: number[] = [];
  mesh.faces.forEach((f, fi) => {
    if (visited.has(f[0]) || visited.has(f[1]) || visited.has(f[2])) out.push(fi);
  });
  return out;
}

function computeTriNormal(v: number[], f: [number, number, number]): [number, number, number] {
  const [a, b, c] = f;
  const ux = v[b * 3] - v[a * 3];
  const uy = v[b * 3 + 1] - v[a * 3 + 1];
  const uz = v[b * 3 + 2] - v[a * 3 + 2];
  const wx = v[c * 3] - v[a * 3];
  const wy = v[c * 3 + 1] - v[a * 3 + 1];
  const wz = v[c * 3 + 2] - v[a * 3 + 2];
  const nx = uy * wz - uz * wy;
  const ny = uz * wx - ux * wz;
  const nz = ux * wy - uy * wx;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

/**
 * Blender Shift+G (Coplanar) : Flood-fill connected faces whose normals stay within `maxAngleDeg`.
 */
export function selectCoplanarFaces(
  mesh: EditableMeshData,
  selectedFaces: number[],
  maxAngleDeg = 22,
): number[] {
  if (selectedFaces.length === 0) return [];
  const cosThresh = Math.cos((maxAngleDeg * Math.PI) / 180);

  const edgeToFaces = new Map<string, number[]>();
  mesh.faces.forEach(([a, b, c], fi) => {
    for (const k of [edgeKey(a, b), edgeKey(b, c), edgeKey(c, a)]) {
      let arr = edgeToFaces.get(k);
      if (!arr) {
        arr = [];
        edgeToFaces.set(k, arr);
      }
      arr.push(fi);
    }
  });

  const normals = mesh.faces.map((f) => computeTriNormal(mesh.vertices, f));
  const visited = new Set<number>(selectedFaces.filter((fi) => fi >= 0 && fi < mesh.faces.length));
  const queue = Array.from(visited);

  while (queue.length > 0) {
    const fi = queue.pop()!;
    const f = mesh.faces[fi];
    const [nx, ny, nz] = normals[fi];
    for (const k of [edgeKey(f[0], f[1]), edgeKey(f[1], f[2]), edgeKey(f[2], f[0])]) {
      const adj = edgeToFaces.get(k);
      if (!adj) continue;
      for (const nfi of adj) {
        if (visited.has(nfi)) continue;
        const [mnx, mny, mnz] = normals[nfi];
        if (nx * mnx + ny * mny + nz * mnz >= cosThresh) {
          visited.add(nfi);
          queue.push(nfi);
        }
      }
    }
  }
  return Array.from(visited).sort((a, b) => a - b);
}

/**
 * Blender Ctrl+R (Loop Cut / Bisect Plane) : Cleanly slices target faces along the X, Y, or Z plane
 * passing through their centroid, interpolating both 3D vertex positions and exact per-corner UVs.
 */
export function loopCutBisectMesh(
  mesh: EditableMeshData,
  axis: 'x' | 'y' | 'z',
  selectedFaces?: number[],
): { mesh: EditableMeshData; cuts: number } {
  const axisIdx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const targetSet =
    selectedFaces && selectedFaces.length > 0 ? new Set(selectedFaces) : null;

  // Compute plane coordinate at target centroid
  let sum = 0;
  let count = 0;
  const seenVerts = new Set<number>();
  mesh.faces.forEach((f, fi) => {
    if (targetSet && !targetSet.has(fi)) return;
    for (const vi of f) {
      if (seenVerts.has(vi)) continue;
      seenVerts.add(vi);
      sum += mesh.vertices[vi * 3 + axisIdx] ?? 0;
      count++;
    }
  });
  if (count === 0) return { mesh, cuts: 0 };
  const planeVal = sum / count;

  const verts = [...mesh.vertices];
  const srcUvs =
    mesh.uvs && mesh.uvs.length === mesh.faces.length * 6
      ? mesh.uvs
      : generateBoxUvs(mesh.vertices, mesh.faces);
  const nextFaces: [number, number, number][] = [];
  const nextUvs: number[] = [];
  const edgeSplitCache = new Map<string, number>();
  let cuts = 0;

  const getSplitVertex = (i0: number, i1: number, t: number): number => {
    const k = edgeKey(i0, i1);
    const existing = edgeSplitCache.get(k);
    if (existing !== undefined) return existing;
    const idx = verts.length / 3;
    verts.push(
      verts[i0 * 3] + (verts[i1 * 3] - verts[i0 * 3]) * t,
      verts[i0 * 3 + 1] + (verts[i1 * 3 + 1] - verts[i0 * 3 + 1]) * t,
      verts[i0 * 3 + 2] + (verts[i1 * 3 + 2] - verts[i0 * 3 + 2]) * t,
    );
    edgeSplitCache.set(k, idx);
    return idx;
  };

  const eps = 1e-6;
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const f = mesh.faces[fi];
    const uv = getFaceUvTuple(srcUvs, fi);
    if (targetSet && !targetSet.has(fi)) {
      nextFaces.push([f[0], f[1], f[2]]);
      nextUvs.push(...uv);
      continue;
    }

    const d = [
      verts[f[0] * 3 + axisIdx] - planeVal,
      verts[f[1] * 3 + axisIdx] - planeVal,
      verts[f[2] * 3 + axisIdx] - planeVal,
    ];
    const side = d.map((val) => (val > eps ? 1 : val < -eps ? -1 : 0));
    const posCount = side.filter((s) => s > 0).length;
    const negCount = side.filter((s) => s < 0).length;

    if (posCount === 0 || negCount === 0) {
      nextFaces.push([f[0], f[1], f[2]]);
      nextUvs.push(...uv);
      continue;
    }

    cuts++;
    // Case 1: One vertex strictly on plane, two on opposite sides -> 2 triangles
    const zeroIdx = side.indexOf(0);
    if (zeroIdx !== -1) {
      const i0 = zeroIdx;
      const i1 = (zeroIdx + 1) % 3;
      const i2 = (zeroIdx + 2) % 3;
      const t = d[i1] / (d[i1] - d[i2]);
      const vm = getSplitVertex(f[i1], f[i2], t);
      const um = uv[i1 * 2] + (uv[i2 * 2] - uv[i1 * 2]) * t;
      const vmv = uv[i1 * 2 + 1] + (uv[i2 * 2 + 1] - uv[i1 * 2 + 1]) * t;
      nextFaces.push([f[i0], f[i1], vm]);
      nextUvs.push(uv[i0 * 2], uv[i0 * 2 + 1], uv[i1 * 2], uv[i1 * 2 + 1], um, vmv);
      nextFaces.push([f[i0], vm, f[i2]]);
      nextUvs.push(uv[i0 * 2], uv[i0 * 2 + 1], um, vmv, uv[i2 * 2], uv[i2 * 2 + 1]);
      continue;
    }

    // Case 2: Lone vertex on one side, pair on the other -> 3 triangles
    const loneSide = posCount === 1 ? 1 : -1;
    const lone = side.indexOf(loneSide);
    const bIdx = (lone + 1) % 3;
    const cIdx = (lone + 2) % 3;
    const tAB = d[lone] / (d[lone] - d[bIdx]);
    const tAC = d[lone] / (d[lone] - d[cIdx]);
    const vAB = getSplitVertex(f[lone], f[bIdx], tAB);
    const vAC = getSplitVertex(f[lone], f[cIdx], tAC);
    const uAB = uv[lone * 2] + (uv[bIdx * 2] - uv[lone * 2]) * tAB;
    const vABv = uv[lone * 2 + 1] + (uv[bIdx * 2 + 1] - uv[lone * 2 + 1]) * tAB;
    const uAC = uv[lone * 2] + (uv[cIdx * 2] - uv[lone * 2]) * tAC;
    const vACv = uv[lone * 2 + 1] + (uv[cIdx * 2 + 1] - uv[lone * 2 + 1]) * tAC;

    nextFaces.push([f[lone], vAB, vAC]);
    nextUvs.push(uv[lone * 2], uv[lone * 2 + 1], uAB, vABv, uAC, vACv);
    nextFaces.push([vAB, f[bIdx], f[cIdx]]);
    nextUvs.push(uAB, vABv, uv[bIdx * 2], uv[bIdx * 2 + 1], uv[cIdx * 2], uv[cIdx * 2 + 1]);
    nextFaces.push([vAB, f[cIdx], vAC]);
    nextUvs.push(uAB, vABv, uv[cIdx * 2], uv[cIdx * 2 + 1], uAC, vACv);
  }

  return { mesh: { vertices: verts, faces: nextFaces, uvs: nextUvs }, cuts };
}

/**
 * Blender F (Fill Face) : Creates a triangle fan across 3+ selected vertices or edges.
 */
export function fillSelectedHole(
  mesh: EditableMeshData,
  mode: EditSelectionMode,
  selected: number[],
): { mesh: EditableMeshData; added: number } {
  const vIndices = getSelectedVertexIndices(mesh, mode, selected);
  if (vIndices.length < 3) return { mesh, added: 0 };

  const v = mesh.vertices;
  // Compute centroid & average plane for cyclic ordering
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const vi of vIndices) {
    cx += v[vi * 3];
    cy += v[vi * 3 + 1];
    cz += v[vi * 3 + 2];
  }
  cx /= vIndices.length;
  cy /= vIndices.length;
  cz /= vIndices.length;

  // Estimate dominant normal via first two non-collinear offsets
  const p0 = new THREE.Vector3(v[vIndices[0] * 3] - cx, v[vIndices[0] * 3 + 1] - cy, v[vIndices[0] * 3 + 2] - cz);
  const refN = new THREE.Vector3(0, 1, 0);
  for (let i = 1; i < vIndices.length; i++) {
    const pi = new THREE.Vector3(v[vIndices[i] * 3] - cx, v[vIndices[i] * 3 + 1] - cy, v[vIndices[i] * 3 + 2] - cz);
    const cross = new THREE.Vector3().crossVectors(p0, pi);
    if (cross.lengthSq() > 1e-8) {
      refN.copy(cross).normalize();
      break;
    }
  }
  const tangentU = new THREE.Vector3()
    .crossVectors(Math.abs(refN.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), refN)
    .normalize();
  const tangentV = new THREE.Vector3().crossVectors(refN, tangentU).normalize();

  const ordered = [...vIndices].sort((ia, ib) => {
    const ax = v[ia * 3] - cx;
    const ay = v[ia * 3 + 1] - cy;
    const az = v[ia * 3 + 2] - cz;
    const bx = v[ib * 3] - cx;
    const by = v[ib * 3 + 1] - cy;
    const bz = v[ib * 3 + 2] - cz;
    const angA = Math.atan2(
      ax * tangentV.x + ay * tangentV.y + az * tangentV.z,
      ax * tangentU.x + ay * tangentU.y + az * tangentU.z,
    );
    const angB = Math.atan2(
      bx * tangentV.x + by * tangentV.y + bz * tangentV.z,
      bx * tangentU.x + by * tangentU.y + bz * tangentU.z,
    );
    return angA - angB;
  });

  const nextFaces = mesh.faces.map((f) => [f[0], f[1], f[2]] as [number, number, number]);
  const nextUvs =
    mesh.uvs && mesh.uvs.length === mesh.faces.length * 6
      ? [...mesh.uvs]
      : generateBoxUvs(mesh.vertices, mesh.faces);

  const existingTris = new Set(
    nextFaces.map((f) => [...f].sort((a, b) => a - b).join('_')),
  );

  let added = 0;
  const anchor = ordered[0];
  for (let i = 1; i + 1 < ordered.length; i++) {
    const tri: [number, number, number] = [anchor, ordered[i], ordered[i + 1]];
    const key = [...tri].sort((a, b) => a - b).join('_');
    if (existingTris.has(key)) continue;
    existingTris.add(key);
    nextFaces.push(tri);
    appendBoxUvFace(nextUvs, v, tri[0], tri[1], tri[2]);
    added++;
  }

  return {
    mesh: { vertices: [...v], faces: nextFaces, uvs: nextUvs },
    added,
  };
}

/**
 * Blender Solidify : Gives shell thickness to selected faces (or entire mesh) by duplicating an
 * inverted offset shell along vertex normals and stitching all open boundary edges into a solid rim.
 */
export function solidifyMesh(
  mesh: EditableMeshData,
  thickness: number,
  selectedFaces?: number[],
): EditableMeshData {
  const faceIndices =
    selectedFaces && selectedFaces.length > 0
      ? selectedFaces.filter((fi) => fi >= 0 && fi < mesh.faces.length)
      : mesh.faces.map((_, fi) => fi);
  if (faceIndices.length === 0 || Math.abs(thickness) < 1e-5) return mesh;

  const verts = [...mesh.vertices];
  const vertCount = Math.floor(verts.length / 3);
  const srcUvs =
    mesh.uvs && mesh.uvs.length === mesh.faces.length * 6
      ? mesh.uvs
      : generateBoxUvs(mesh.vertices, mesh.faces);
  const nextFaces = mesh.faces.map((f) => [f[0], f[1], f[2]] as [number, number, number]);
  const nextUvs = [...srcUvs];

  // Accumulate area-weighted vertex normals for target faces
  const accum = new Float32Array(vertCount * 3);
  const usedVerts = new Set<number>();
  const directedEdges = new Map<string, { a: number; b: number; count: number }>();

  for (const fi of faceIndices) {
    const [a, b, c] = mesh.faces[fi];
    usedVerts.add(a);
    usedVerts.add(b);
    usedVerts.add(c);
    const ux = verts[b * 3] - verts[a * 3];
    const uy = verts[b * 3 + 1] - verts[a * 3 + 1];
    const uz = verts[b * 3 + 2] - verts[a * 3 + 2];
    const wx = verts[c * 3] - verts[a * 3];
    const wy = verts[c * 3 + 1] - verts[a * 3 + 1];
    const wz = verts[c * 3 + 2] - verts[a * 3 + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    for (const vi of [a, b, c]) {
      accum[vi * 3] += nx;
      accum[vi * 3 + 1] += ny;
      accum[vi * 3 + 2] += nz;
    }
    for (const [ea, eb] of [[a, b], [b, c], [c, a]]) {
      const k = edgeKey(ea, eb);
      const entry = directedEdges.get(k);
      if (entry) {
        entry.count++;
      } else {
        directedEdges.set(k, { a: ea, b: eb, count: 1 });
      }
    }
  }

  // Create offset clone vertices
  const cloneMap = new Map<number, number>();
  for (const vi of usedVerts) {
    const nx = accum[vi * 3];
    const ny = accum[vi * 3 + 1];
    const nz = accum[vi * 3 + 2];
    const len = Math.hypot(nx, ny, nz) || 1;
    const ci = verts.length / 3;
    verts.push(
      verts[vi * 3] - (nx / len) * thickness,
      verts[vi * 3 + 1] - (ny / len) * thickness,
      verts[vi * 3 + 2] - (nz / len) * thickness,
    );
    cloneMap.set(vi, ci);
  }

  // Add flipped inner shell faces
  for (const fi of faceIndices) {
    const [a, b, c] = mesh.faces[fi];
    const uv = getFaceUvTuple(srcUvs, fi);
    const ca = cloneMap.get(a)!;
    const cb = cloneMap.get(b)!;
    const cc = cloneMap.get(c)!;
    nextFaces.push([ca, cc, cb]);
    nextUvs.push(uv[0], uv[1], uv[4], uv[5], uv[2], uv[3]);
  }

  // Stitch open boundary rim
  for (const entry of directedEdges.values()) {
    if (entry.count !== 1) continue;
    const { a, b } = entry;
    const ca = cloneMap.get(a)!;
    const cb = cloneMap.get(b)!;
    nextFaces.push([a, ca, cb]);
    appendBoxUvFace(nextUvs, verts, a, ca, cb);
    nextFaces.push([a, cb, b]);
    appendBoxUvFace(nextUvs, verts, a, cb, b);
  }

  return { vertices: verts, faces: nextFaces, uvs: nextUvs };
}

/**
 * Blender P -> Selection : Separates selected faces into a brand-new independent mesh.
 */
export function separateSelectedFaces(
  mesh: EditableMeshData,
  selectedFaces: number[],
): { remaining: EditableMeshData; extracted: EditableMeshData } | null {
  const selSet = new Set(selectedFaces.filter((fi) => fi >= 0 && fi < mesh.faces.length));
  if (selSet.size === 0 || selSet.size >= mesh.faces.length) return null;

  const srcUvs =
    mesh.uvs && mesh.uvs.length === mesh.faces.length * 6
      ? mesh.uvs
      : generateBoxUvs(mesh.vertices, mesh.faces);

  const remFaces: [number, number, number][] = [];
  const remUvs: number[] = [];
  const extFaces: [number, number, number][] = [];
  const extUvs: number[] = [];

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const f = mesh.faces[fi];
    const uv = getFaceUvTuple(srcUvs, fi);
    if (selSet.has(fi)) {
      extFaces.push([f[0], f[1], f[2]]);
      extUvs.push(...uv);
    } else {
      remFaces.push([f[0], f[1], f[2]]);
      remUvs.push(...uv);
    }
  }

  return {
    remaining: compactEditableMesh({ vertices: [...mesh.vertices], faces: remFaces, uvs: remUvs }),
    extracted: compactEditableMesh({ vertices: [...mesh.vertices], faces: extFaces, uvs: extUvs }),
  };
}

/**
 * Blender M -> By Distance (Remove Doubles) : Welds vertices closer than `threshold`.
 */
export function mergeVerticesByDistance(
  mesh: EditableMeshData,
  threshold = 0.01,
): { mesh: EditableMeshData; removed: number } {
  const safeThresh = Math.max(1e-6, threshold);
  const precision = 1 / safeThresh;
  const vertCount = Math.floor(mesh.vertices.length / 3);
  const buckets = new Map<string, number>();
  const remap = new Array<number>(vertCount);
  const newVerts: number[] = [];

  for (let i = 0; i < vertCount; i++) {
    const x = mesh.vertices[i * 3];
    const y = mesh.vertices[i * 3 + 1];
    const z = mesh.vertices[i * 3 + 2];
    const key = vertexHash(x, y, z, precision);
    let idx = buckets.get(key);
    if (idx === undefined) {
      idx = newVerts.length / 3;
      newVerts.push(x, y, z);
      buckets.set(key, idx);
    }
    remap[i] = idx;
  }

  const removed = vertCount - newVerts.length / 3;
  if (removed <= 0) return { mesh, removed: 0 };

  const srcUvs =
    mesh.uvs && mesh.uvs.length === mesh.faces.length * 6
      ? mesh.uvs
      : generateBoxUvs(mesh.vertices, mesh.faces);
  const nextFaces: [number, number, number][] = [];
  const nextUvs: number[] = [];

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const [oa, ob, oc] = mesh.faces[fi];
    const a = remap[oa];
    const b = remap[ob];
    const c = remap[oc];
    if (a !== b && b !== c && c !== a) {
      nextFaces.push([a, b, c]);
      nextUvs.push(...getFaceUvTuple(srcUvs, fi));
    }
  }

  return {
    mesh: compactEditableMesh({ vertices: newVerts, faces: nextFaces, uvs: nextUvs }),
    removed,
  };
}

/**
 * Blender Shift+N : Recalculates normals to point outward using signed mesh volume.
 */
export function recalculateNormalsOutside(mesh: EditableMeshData): {
  mesh: EditableMeshData;
  flipped: boolean;
} {
  const v = mesh.vertices;
  let signedVol = 0;
  for (const [a, b, c] of mesh.faces) {
    const ax = v[a * 3];
    const ay = v[a * 3 + 1];
    const az = v[a * 3 + 2];
    const bx = v[b * 3];
    const by = v[b * 3 + 1];
    const bz = v[b * 3 + 2];
    const cx = v[c * 3];
    const cy = v[c * 3 + 1];
    const cz = v[c * 3 + 2];
    signedVol +=
      ax * (by * cz - bz * cy) -
      ay * (bx * cz - bz * cx) +
      az * (bx * cy - by * cx);
  }
  if (signedVol >= 0) {
    return { mesh, flipped: false };
  }
  const srcUvs =
    mesh.uvs && mesh.uvs.length === mesh.faces.length * 6 ? mesh.uvs : null;
  const nextFaces = mesh.faces.map(([a, b, c]) => [a, c, b] as [number, number, number]);
  const nextUvs = srcUvs ? new Array<number>(srcUvs.length) : undefined;
  if (srcUvs && nextUvs) {
    for (let fi = 0; fi < mesh.faces.length; fi++) {
      const base = fi * 6;
      nextUvs[base] = srcUvs[base];
      nextUvs[base + 1] = srcUvs[base + 1];
      nextUvs[base + 2] = srcUvs[base + 4];
      nextUvs[base + 3] = srcUvs[base + 5];
      nextUvs[base + 4] = srcUvs[base + 2];
      nextUvs[base + 5] = srcUvs[base + 3];
    }
  }
  return {
    mesh: { vertices: [...v], faces: nextFaces, uvs: nextUvs },
    flipped: true,
  };
}

/**
 * Blender S -> X/Y/Z -> 0 : Flattens selected vertices onto their mean plane along the axis.
 */
export function flattenSelectedVertices(
  mesh: EditableMeshData,
  mode: EditSelectionMode,
  selected: number[],
  axis: 'x' | 'y' | 'z',
): EditableMeshData {
  const vIndices = getSelectedVertexIndices(mesh, mode, selected);
  if (vIndices.length < 2) return mesh;
  const axisIdx = axis === 'x' ? 0 : axis === 'y' ? 1 : 2;
  const nextVerts = [...mesh.vertices];
  let sum = 0;
  for (const vi of vIndices) sum += nextVerts[vi * 3 + axisIdx];
  const avg = sum / vIndices.length;
  for (const vi of vIndices) nextVerts[vi * 3 + axisIdx] = avg;
  return {
    vertices: nextVerts,
    faces: mesh.faces.map((f) => [f[0], f[1], f[2]] as [number, number, number]),
    uvs: mesh.uvs ? [...mesh.uvs] : undefined,
  };
}

/**
 * Blender Randomize Vertices : Adds subtle organic displacement along local axes.
 */
export function randomizeSelectedVertices(
  mesh: EditableMeshData,
  mode: EditSelectionMode,
  selected: number[],
  amount = 0.08,
): EditableMeshData {
  const vertCount = Math.floor(mesh.vertices.length / 3);
  const targets =
    selected.length > 0
      ? getSelectedVertexIndices(mesh, mode, selected)
      : Array.from({ length: vertCount }, (_, i) => i);
  if (targets.length === 0) return mesh;
  const nextVerts = [...mesh.vertices];
  for (const vi of targets) {
    nextVerts[vi * 3] += (Math.random() - 0.5) * 2 * amount;
    nextVerts[vi * 3 + 1] += (Math.random() - 0.5) * 2 * amount;
    nextVerts[vi * 3 + 2] += (Math.random() - 0.5) * 2 * amount;
  }
  return {
    vertices: nextVerts,
    faces: mesh.faces.map((f) => [f[0], f[1], f[2]] as [number, number, number]),
    uvs: mesh.uvs ? [...mesh.uvs] : undefined,
  };
}

/**
 * Blender Extrude Individual Faces : Extrudes each selected triangle independently
 * along its own face normal with side wall triangles.
 */
export function extrudeIndividualFaces(
  source: EditableMeshData,
  selectedFaces: number[],
  distance = 0.35,
): { mesh: EditableMeshData; newSelection: number[] } {
  const validFaces = selectedFaces.filter((fi) => fi >= 0 && fi < source.faces.length);
  if (validFaces.length === 0) {
    return { mesh: cloneEditableMesh(source), newSelection: [] };
  }
  const mesh = cloneEditableMesh(source);
  const v = mesh.vertices;
  const hasUvs = Boolean(mesh.uvs && mesh.uvs.length === mesh.faces.length * 6);
  const uvs = hasUvs && mesh.uvs ? mesh.uvs : null;
  const newTopFaces: number[] = [];

  for (const fi of validFaces) {
    const [a, b, c] = mesh.faces[fi];
    const ax = v[a * 3], ay = v[a * 3 + 1], az = v[a * 3 + 2];
    const bx = v[b * 3], by = v[b * 3 + 1], bz = v[b * 3 + 2];
    const cx = v[c * 3], cy = v[c * 3 + 1], cz = v[c * 3 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const wx = cx - ax, wy = cy - ay, wz = cz - az;
    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-8) continue;
    nx = (nx / len) * distance;
    ny = (ny / len) * distance;
    nz = (nz / len) * distance;

    const na = Math.floor(v.length / 3);
    v.push(ax + nx, ay + ny, az + nz);
    const nb = na + 1;
    v.push(bx + nx, by + ny, bz + nz);
    const nc = na + 2;
    v.push(cx + nx, cy + ny, cz + nz);

    // Replace original face with extruded cap
    mesh.faces[fi] = [na, nb, nc];
    newTopFaces.push(fi);

    // Preserve face UVs on cap and map side quads cleanly
    const uvBase = fi * 6;
    const ua = uvs ? uvs[uvBase] : 0, va = uvs ? uvs[uvBase + 1] : 0;
    const ub = uvs ? uvs[uvBase + 2] : 1, vb = uvs ? uvs[uvBase + 3] : 0;
    const uc = uvs ? uvs[uvBase + 4] : 0.5, vc = uvs ? uvs[uvBase + 5] : 1;

    const sides: [number, number, number, number, number, number, number, number][] = [
      [a, b, nb, na, ua, va, ub, vb],
      [b, c, nc, nb, ub, vb, uc, vc],
      [c, a, na, nc, uc, vc, ua, va],
    ];
    for (const [p0, p1, q1, q0, u0, v0, u1, v1] of sides) {
      mesh.faces.push([p0, p1, q1]);
      if (uvs) uvs.push(u0, v0, u1, v1, u1, v1);
      mesh.faces.push([p0, q1, q0]);
      if (uvs) uvs.push(u0, v0, u1, v1, u0, v0);
    }
  }
  return { mesh, newSelection: newTopFaces };
}

/**
 * Blender Split (Alt+M / Y) : Detaches selected faces from surrounding geometry
 * by duplicating their shared vertices inside the same mesh object.
 */
export function splitSelectedFacesInPlace(
  source: EditableMeshData,
  selectedFaces: number[],
): EditableMeshData {
  const selSet = new Set(selectedFaces.filter((fi) => fi >= 0 && fi < source.faces.length));
  if (selSet.size === 0 || selSet.size === source.faces.length) {
    return cloneEditableMesh(source);
  }
  const mesh = cloneEditableMesh(source);
  const remap = new Map<number, number>();
  const getDup = (vi: number): number => {
    const existing = remap.get(vi);
    if (existing !== undefined) return existing;
    const nextIdx = Math.floor(mesh.vertices.length / 3);
    mesh.vertices.push(
      mesh.vertices[vi * 3],
      mesh.vertices[vi * 3 + 1],
      mesh.vertices[vi * 3 + 2],
    );
    remap.set(vi, nextIdx);
    return nextIdx;
  };
  for (const fi of selSet) {
    const [a, b, c] = mesh.faces[fi];
    mesh.faces[fi] = [getDup(a), getDup(b), getDup(c)];
  }
  return mesh;
}

/**
 * Blender Shear : Skews selected vertices along X proportional to their Y offset from center.
 */
export function shearSelectedVertices(
  source: EditableMeshData,
  mode: EditSelectionMode,
  selected: number[],
  amount = 0.25,
  axis: 'x' | 'z' = 'x',
): EditableMeshData {
  const mesh = cloneEditableMesh(source);
  const vertCount = Math.floor(mesh.vertices.length / 3);
  const targets =
    selected.length > 0
      ? getSelectedVertexIndices(mesh, mode, selected)
      : Array.from({ length: vertCount }, (_, i) => i);
  if (targets.length === 0) return mesh;

  let cy = 0;
  for (const vi of targets) cy += mesh.vertices[vi * 3 + 1];
  cy /= targets.length;
  const targetOffset = axis === 'x' ? 0 : 2;
  for (const vi of targets) {
    const dy = mesh.vertices[vi * 3 + 1] - cy;
    mesh.vertices[vi * 3 + targetOffset] += dy * amount;
  }
  return mesh;
}

/**
 * Blender To Sphere (Shift+Alt+S) : Morphs selected vertices toward their average bounding sphere.
 */
export function toSphereVertices(
  source: EditableMeshData,
  mode: EditSelectionMode,
  selected: number[],
  factor = 0.6,
): EditableMeshData {
  const mesh = cloneEditableMesh(source);
  const vertCount = Math.floor(mesh.vertices.length / 3);
  const targets =
    selected.length > 0
      ? getSelectedVertexIndices(mesh, mode, selected)
      : Array.from({ length: vertCount }, (_, i) => i);
  if (targets.length < 3) return mesh;

  let cx = 0, cy = 0, cz = 0;
  for (const vi of targets) {
    cx += mesh.vertices[vi * 3];
    cy += mesh.vertices[vi * 3 + 1];
    cz += mesh.vertices[vi * 3 + 2];
  }
  cx /= targets.length;
  cy /= targets.length;
  cz /= targets.length;

  let avgRadius = 0;
  for (const vi of targets) {
    avgRadius += Math.hypot(
      mesh.vertices[vi * 3] - cx,
      mesh.vertices[vi * 3 + 1] - cy,
      mesh.vertices[vi * 3 + 2] - cz,
    );
  }
  avgRadius /= targets.length;
  if (avgRadius < 1e-6) return mesh;

  const t = Math.max(0, Math.min(1, factor));
  for (const vi of targets) {
    const dx = mesh.vertices[vi * 3] - cx;
    const dy = mesh.vertices[vi * 3 + 1] - cy;
    const dz = mesh.vertices[vi * 3 + 2] - cz;
    const r = Math.hypot(dx, dy, dz);
    if (r < 1e-6) continue;
    const targetR = r + (avgRadius - r) * t;
    const scale = targetR / r;
    mesh.vertices[vi * 3] = cx + dx * scale;
    mesh.vertices[vi * 3 + 1] = cy + dy * scale;
    mesh.vertices[vi * 3 + 2] = cz + dz * scale;
  }
  return mesh;
}

/**
 * Blender Vertex / Edge Slide : Slides selected vertices along their connected neighbor edges.
 */
export function slideSelectedVertices(
  source: EditableMeshData,
  mode: EditSelectionMode,
  selected: number[],
  factor = 0.25,
): EditableMeshData {
  const targets = getSelectedVertexIndices(source, mode, selected);
  if (targets.length === 0) return cloneEditableMesh(source);
  const mesh = cloneEditableMesh(source);
  const selSet = new Set(targets);
  const neighbors = new Map<number, Set<number>>();
  for (const vi of targets) neighbors.set(vi, new Set<number>());

  for (const [a, b, c] of source.faces) {
    const pairs: [number, number][] = [
      [a, b],
      [b, c],
      [c, a],
    ];
    for (const [u, w] of pairs) {
      if (selSet.has(u) && !selSet.has(w)) neighbors.get(u)?.add(w);
      if (selSet.has(w) && !selSet.has(u)) neighbors.get(w)?.add(u);
    }
  }

  const t = Math.max(-0.5, Math.min(0.85, factor));
  const orig = source.vertices;
  for (const vi of targets) {
    const nbs = neighbors.get(vi);
    if (!nbs || nbs.size === 0) continue;
    let sx = 0, sy = 0, sz = 0;
    for (const ni of nbs) {
      sx += orig[ni * 3];
      sy += orig[ni * 3 + 1];
      sz += orig[ni * 3 + 2];
    }
    const inv = 1 / nbs.size;
    mesh.vertices[vi * 3] = orig[vi * 3] + (sx * inv - orig[vi * 3]) * t;
    mesh.vertices[vi * 3 + 1] = orig[vi * 3 + 1] + (sy * inv - orig[vi * 3 + 1]) * t;
    mesh.vertices[vi * 3 + 2] = orig[vi * 3 + 2] + (sz * inv - orig[vi * 3 + 2]) * t;
  }
  return mesh;
}


