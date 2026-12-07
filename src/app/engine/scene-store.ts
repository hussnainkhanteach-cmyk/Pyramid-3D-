import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  cloneEditableMesh,
  computeMeshStats,
  deleteSubElements,
  extrudeIndividualFaces,
  extrudeSelection,
  fillSelectedHole,
  flattenSelectedVertices,
  flipFaceNormals,
  flipMeshUvs,
  growSubSelection,
  insetFaces,
  joinEditableMeshes,
  loopCutBisectMesh,
  mergeSelectionToCenter,
  mergeVerticesByDistance,
  mirrorMeshAxis,
  pokeFaces,
  projectMeshUvs,
  randomizeSelectedVertices,
  recalculateNormalsOutside,
  selectCoplanarFaces,
  selectLinkedSubElements,
  separateSelectedFaces,
  shearSelectedVertices,
  shrinkFattenVertices,
  shrinkSubSelection,
  slideSelectedVertices,
  smoothVertices,
  solidifyMesh,
  splitSelectedFacesInPlace,
  subdivideMesh,
  toSphereVertices,
} from './mesh-editor';
import {
  exportAsGLTF,
  exportAsOBJ,
  exportAsPLY,
  exportAsSTL,
  exportProjectJson,
  importModelFiles,
  importProjectJson,
  listRecentProjects,
  loadAutosave,
  pushRecentProject,
  readFileAsDataUrl,
  removeRecentProject,
  saveAutosave,
} from './file-manager';
import {
  PRIMITIVE_CATALOG,
  createDefaultSceneObjects,
  createPrimitiveMesh,
  generateId,
  getDefaultRestY,
} from './primitive-factory';
import {
  ActiveDialog,
  CameraPreset,
  EditSelectionMode,
  EditorMode,
  ExportOptions,
  InspectorTab,
  KeyframeInterpolation,
  MaterialProps,
  MeshStats,
  PrimitiveType,
  ProjectFile,
  RecentProjectMeta,
  SceneObjectData,
  ShadingMode,
  TimelineKeyframe,
  TransformMode,
  TransformSpace,
  UndoSnapshot,
  UvProjectionType,
  ViewportQuality,
} from './types';
import { exportWpfSolutionZip } from './wpf-exporter';

const MAX_UNDO = 40;

function cloneObjects(list: SceneObjectData[]): SceneObjectData[] {
  return list.map((o) => ({
    ...o,
    position: [o.position[0], o.position[1], o.position[2]] as [number, number, number],
    rotation: [o.rotation[0], o.rotation[1], o.rotation[2]] as [number, number, number],
    scale: [o.scale[0], o.scale[1], o.scale[2]] as [number, number, number],
    material: {
      ...o.material,
      uvScale: o.material.uvScale ? [o.material.uvScale[0], o.material.uvScale[1]] : [1, 1],
      uvOffset: o.material.uvOffset ? [o.material.uvOffset[0], o.material.uvOffset[1]] : [0, 0],
    },
    mesh: cloneEditableMesh(o.mesh),
  }));
}

function cloneKeyframes(list: TimelineKeyframe[]): TimelineKeyframe[] {
  return list.map((k) => ({
    ...k,
    position: [k.position[0], k.position[1], k.position[2]] as [number, number, number],
    rotation: [k.rotation[0], k.rotation[1], k.rotation[2]] as [number, number, number],
    scale: [k.scale[0], k.scale[1], k.scale[2]] as [number, number, number],
  }));
}

@Injectable({ providedIn: 'root' })
export class SceneStore {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  // Scene & selection
  readonly objects = signal<SceneObjectData[]>(createDefaultSceneObjects());
  readonly selectedIds = signal<string[]>(['starter_cube']);
  readonly activeId = signal<string | null>('starter_cube');

  // Modes & tools
  readonly editorMode = signal<EditorMode>('object');
  readonly editSelectionMode = signal<EditSelectionMode>('face');
  readonly selectedSubIndices = signal<number[]>([]);
  readonly editXRay = signal<boolean>(false);
  readonly showWireframeOverlay = signal<boolean>(false);
  readonly transformMode = signal<TransformMode>('translate');
  readonly transformSpace = signal<TransformSpace>('world');
  readonly uniformScale = signal<boolean>(false);
  readonly boxSelectMode = signal<boolean>(false);

  // Viewport settings
  readonly shadingMode = signal<ShadingMode>('material');
  readonly quality = signal<ViewportQuality>('medium');
  readonly isOrtho = signal<boolean>(false);
  readonly showGrid = signal<boolean>(true);
  readonly showAxes = signal<boolean>(true);
  readonly cameraPresetRequest = signal<{ preset: CameraPreset; seq: number } | null>(null);
  readonly focusRequest = signal<number>(0);

  // UI chrome & modeling tool parameters
  readonly sidebarVisible = signal<boolean>(true);
  readonly inspectorTab = signal<InspectorTab>('transform');
  readonly activeWorkspace = signal<'layout' | 'modeling' | 'uv' | 'shading' | 'animation'>('layout');
  readonly activeDialog = signal<ActiveDialog>(null);
  readonly toast = signal<string | null>(null);
  readonly extrudeDistance = signal<number>(0.45);
  readonly insetAmount = signal<number>(0.28);
  readonly bevelDepth = signal<number>(0.16);
  readonly smoothFactor = signal<number>(0.45);
  readonly shrinkDistance = signal<number>(0.12);
  readonly solidifyThickness = signal<number>(0.12);
  readonly mergeDistance = signal<number>(0.01);
  readonly randomizeAmount = signal<number>(0.06);
  readonly shearAmount = signal<number>(0.25);
  readonly toSphereFactor = signal<number>(0.6);
  readonly loopCutAxis = signal<'x' | 'y' | 'z'>('x');

  // Project management
  readonly projectName = signal<string>('Untitled Scene');
  readonly isDirty = signal<boolean>(false);
  readonly autosaveEnabled = signal<boolean>(true);
  readonly lastAutosave = signal<string | null>(null);
  readonly recentProjects = signal<RecentProjectMeta[]>([]);

  // Undo / Redo
  private readonly undoStack = signal<UndoSnapshot[]>([]);
  private readonly redoStack = signal<UndoSnapshot[]>([]);

  // Timeline & Dope Sheet
  readonly startFrame = signal<number>(1);
  readonly currentFrame = signal<number>(1);
  readonly totalFrames = signal<number>(120);
  readonly fps = signal<number>(24);
  readonly loopPlayback = signal<boolean>(true);
  readonly autoKeying = signal<boolean>(false);
  readonly playDirection = signal<1 | -1>(1);
  readonly keyframeInterpolation = signal<KeyframeInterpolation>('bezier');
  readonly dopeSheetOpen = signal<boolean>(false);
  readonly isPlaying = signal<boolean>(false);
  readonly keyframes = signal<TimelineKeyframe[]>([]);

  // Derived signals
  readonly activeObject = computed<SceneObjectData | null>(() => {
    const id = this.activeId();
    if (!id) return null;
    return this.objects().find((o) => o.id === id) ?? null;
  });

  readonly activeObjectStats = computed<MeshStats | null>(() => {
    const obj = this.activeObject();
    if (!obj) return null;
    return computeMeshStats(obj.mesh);
  });

  readonly sceneStats = computed<{ objects: number; vertices: number; faces: number }>(() => {
    const list = this.objects();
    let vertices = 0;
    let faces = 0;
    for (const o of list) {
      if (!o.visible) continue;
      vertices += Math.floor(o.mesh.vertices.length / 3);
      faces += o.mesh.faces.length;
    }
    return { objects: list.length, vertices, faces };
  });

  readonly canUndo = computed(() => this.undoStack().length > 0);
  readonly canRedo = computed(() => this.redoStack().length > 0);
  readonly canJoin = computed(() => {
    const ids = this.selectedIds();
    if (ids.length < 2) return false;
    const unlocked = this.objects().filter((o) => ids.includes(o.id) && !o.locked);
    return unlocked.length >= 2;
  });

  private toastTimer: number | null = null;
  private autosaveTimer: number | null = null;
  private playbackTimer: number | null = null;
  private cameraSeq = 0;

  constructor() {
    if (this.isBrowser) {
      this.recentProjects.set(listRecentProjects());
      this.autosaveTimer = window.setInterval(() => {
        if (this.autosaveEnabled() && this.isDirty()) {
          saveAutosave(this.buildProjectFile());
          this.lastAutosave.set(
            new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          );
        }
      }, 25000);
    }
  }

  notify(message: string): void {
    this.toast.set(message);
    if (!this.isBrowser) return;
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toast.set(null);
      this.toastTimer = null;
    }, 2600);
  }

  recordUndo(label: string): void {
    const snapshot: UndoSnapshot = {
      label,
      objects: cloneObjects(this.objects()),
      selectedIds: this.selectedIds().slice(),
      activeId: this.activeId(),
      keyframes: cloneKeyframes(this.keyframes()),
    };
    this.undoStack.update((stack) => [...stack.slice(-(MAX_UNDO - 1)), snapshot]);
    this.redoStack.set([]);
    this.isDirty.set(true);
  }

  undo(): void {
    const stack = this.undoStack();
    if (stack.length === 0) return;
    const prev = stack[stack.length - 1];
    const current: UndoSnapshot = {
      label: prev.label,
      objects: cloneObjects(this.objects()),
      selectedIds: this.selectedIds().slice(),
      activeId: this.activeId(),
      keyframes: cloneKeyframes(this.keyframes()),
    };
    this.undoStack.set(stack.slice(0, -1));
    this.redoStack.update((r) => [...r, current]);
    this.objects.set(cloneObjects(prev.objects));
    this.selectedIds.set(prev.selectedIds);
    this.activeId.set(prev.activeId);
    this.keyframes.set(cloneKeyframes(prev.keyframes));
    this.selectedSubIndices.set([]);
    if (!prev.activeId && this.editorMode() === 'edit') {
      this.editorMode.set('object');
    }
    this.notify(`Undo: ${prev.label}`);
  }

  redo(): void {
    const stack = this.redoStack();
    if (stack.length === 0) return;
    const next = stack[stack.length - 1];
    const current: UndoSnapshot = {
      label: next.label,
      objects: cloneObjects(this.objects()),
      selectedIds: this.selectedIds().slice(),
      activeId: this.activeId(),
      keyframes: cloneKeyframes(this.keyframes()),
    };
    this.redoStack.set(stack.slice(0, -1));
    this.undoStack.update((u) => [...u, current]);
    this.objects.set(cloneObjects(next.objects));
    this.selectedIds.set(next.selectedIds);
    this.activeId.set(next.activeId);
    this.keyframes.set(cloneKeyframes(next.keyframes));
    this.selectedSubIndices.set([]);
    this.notify(`Redo: ${next.label}`);
  }

  // Object creation
  addPrimitive(type: PrimitiveType): void {
    if (this.editorMode() === 'edit') {
      this.editorMode.set('object');
      this.selectedSubIndices.set([]);
    }
    this.recordUndo(`Add ${type}`);
    const meta = PRIMITIVE_CATALOG.find((p) => p.type === type);
    const baseLabel = meta ? meta.label : type;
    const existingCount = this.objects().filter((o) => o.name.startsWith(baseLabel)).length;
    const name =
      existingCount === 0
        ? baseLabel
        : `${baseLabel}.${String(existingCount).padStart(3, '0')}`;

    const hasOrigin = this.objects().some((o) => Math.hypot(o.position[0], o.position[2]) < 0.4);
    const offsetAngle = this.objects().length * 1.15;
    const posX = hasOrigin ? Number((Math.cos(offsetAngle) * 1.6).toFixed(2)) : 0;
    const posZ = hasOrigin ? Number((Math.sin(offsetAngle) * 1.6).toFixed(2)) : 0;

    const obj: SceneObjectData = {
      id: generateId(),
      name,
      primitive: type,
      position: [posX, getDefaultRestY(type), posZ],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      locked: false,
      material: {
        color: meta?.defaultColor ?? '#9aa7bc',
        roughness: 0.42,
        metalness: 0.16,
        opacity: 1,
        emissive: '#000000',
        emissiveIntensity: 0,
        flatShading: type === 'cube' || type === 'plane',
        doubleSided: true,
        uvScale: [1, 1],
        uvOffset: [0, 0],
        uvRotation: 0,
        showUvChecker: false,
      },
      mesh: createPrimitiveMesh(type),
      meshVersion: 1,
    };

    this.objects.update((list) => [...list, obj]);
    this.selectedIds.set([obj.id]);
    this.activeId.set(obj.id);
    this.activeDialog.set(null);
    this.notify(`Added ${name}`);
  }

  selectObject(id: string | null, additive = false): void {
    if (id === null) {
      if (!additive) {
        this.selectedIds.set([]);
        this.activeId.set(null);
        this.selectedSubIndices.set([]);
        if (this.editorMode() === 'edit') this.editorMode.set('object');
      }
      return;
    }

    const exists = this.objects().find((o) => o.id === id);
    if (!exists) return;

    if (this.editorMode() === 'edit' && id !== this.activeId()) {
      this.editorMode.set('object');
      this.selectedSubIndices.set([]);
    }

    if (additive) {
      this.selectedIds.update((curr) =>
        curr.includes(id) ? curr.filter((x) => x !== id) : [...curr, id],
      );
      const next = this.selectedIds();
      this.activeId.set(next.includes(id) ? id : next[next.length - 1] ?? null);
    } else {
      this.selectedIds.set([id]);
      this.activeId.set(id);
    }
  }

  selectAll(): void {
    if (this.editorMode() === 'edit') {
      const obj = this.activeObject();
      if (!obj) return;
      const mode = this.editSelectionMode();
      const count =
        mode === 'vertex'
          ? Math.floor(obj.mesh.vertices.length / 3)
          : mode === 'face'
            ? obj.mesh.faces.length
            : computeMeshStats(obj.mesh).edges;
      const all = Array.from({ length: count }, (_, i) => i);
      this.selectedSubIndices.set(this.selectedSubIndices().length === count ? [] : all);
      return;
    }
    const visibleIds = this.objects()
      .filter((o) => o.visible)
      .map((o) => o.id);
    this.selectedIds.set(visibleIds);
    this.activeId.set(visibleIds[0] ?? null);
  }

  invertSubSelection(): void {
    const obj = this.activeObject();
    if (!obj || this.editorMode() !== 'edit') return;
    const mode = this.editSelectionMode();
    const count =
      mode === 'vertex'
        ? Math.floor(obj.mesh.vertices.length / 3)
        : mode === 'face'
          ? obj.mesh.faces.length
          : computeMeshStats(obj.mesh).edges;
    const current = new Set(this.selectedSubIndices());
    const inverted: number[] = [];
    for (let i = 0; i < count; i++) {
      if (!current.has(i)) inverted.push(i);
    }
    this.selectedSubIndices.set(inverted);
  }

  growSelection(): void {
    const obj = this.activeObject();
    if (!obj || this.editorMode() !== 'edit') return;
    const next = growSubSelection(obj.mesh, this.editSelectionMode(), this.selectedSubIndices());
    this.selectedSubIndices.set(next);
  }

  clearSubSelection(): void {
    this.selectedSubIndices.set([]);
  }

  renameObject(id: string, newName: string): void {
    const trimmed = newName.trim();
    if (!trimmed) return;
    this.recordUndo('Rename object');
    this.objects.update((list) =>
      list.map((o) => (o.id === id ? { ...o, name: trimmed } : o)),
    );
  }

  toggleVisibility(id: string): void {
    this.objects.update((list) =>
      list.map((o) => (o.id === id ? { ...o, visible: !o.visible } : o)),
    );
    this.isDirty.set(true);
  }

  toggleLock(id: string): void {
    this.objects.update((list) =>
      list.map((o) => (o.id === id ? { ...o, locked: !o.locked } : o)),
    );
    this.isDirty.set(true);
  }

  updateTransform(
    id: string,
    patch: {
      position?: [number, number, number];
      rotation?: [number, number, number];
      scale?: [number, number, number];
    },
    recordHistory = false,
  ): void {
    const target = this.objects().find((o) => o.id === id);
    if (!target || target.locked) return;
    if (recordHistory) this.recordUndo('Transform');
    else this.isDirty.set(true);

    const nextPos = patch.position ?? target.position;
    const nextRot = patch.rotation ?? target.rotation;
    const nextScale = patch.scale ?? target.scale;

    this.objects.update((list) =>
      list.map((o) =>
        o.id === id
          ? {
              ...o,
              position: nextPos,
              rotation: nextRot,
              scale: nextScale,
            }
          : o,
      ),
    );

    // Blender-style Auto-Keying: record keyframe on current frame when transform commits
    if (recordHistory && this.autoKeying() && this.editorMode() === 'object') {
      const frame = this.currentFrame();
      const entry: TimelineKeyframe = {
        frame,
        objectId: id,
        position: [nextPos[0], nextPos[1], nextPos[2]],
        rotation: [nextRot[0], nextRot[1], nextRot[2]],
        scale: [nextScale[0], nextScale[1], nextScale[2]],
        interpolation: this.keyframeInterpolation(),
      };
      this.keyframes.update((list) => [
        ...list.filter((k) => !(k.objectId === id && k.frame === frame)),
        entry,
      ]);
    }
  }

  resetTransform(id: string): void {
    const target = this.objects().find((o) => o.id === id);
    if (!target || target.locked) return;
    this.recordUndo('Reset transform');
    this.objects.update((list) =>
      list.map((o) =>
        o.id === id
          ? { ...o, position: [0, 0.8, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }
          : o,
      ),
    );
  }

  updateMaterial(id: string, patch: Partial<MaterialProps>, recordHistory = false): void {
    if (recordHistory) this.recordUndo('Edit material');
    else this.isDirty.set(true);
    const bumpMesh = patch.flatShading !== undefined;
    this.objects.update((list) =>
      list.map((o) =>
        o.id === id
          ? {
              ...o,
              material: { ...o.material, ...patch },
              meshVersion: bumpMesh ? o.meshVersion + 1 : o.meshVersion,
            }
          : o,
      ),
    );
  }

  async attachTextureFile(
    id: string,
    slot: 'map' | 'normalMap' | 'roughnessMap',
    file: File,
  ): Promise<void> {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (slot === 'map') {
        this.updateMaterial(
          id,
          { mapUrl: dataUrl, mapName: file.name, color: '#ffffff', showUvChecker: false },
          true,
        );
      } else if (slot === 'normalMap') {
        this.updateMaterial(id, { normalMapUrl: dataUrl, normalMapName: file.name }, true);
      } else {
        this.updateMaterial(
          id,
          { roughnessMapUrl: dataUrl, roughnessMapName: file.name },
          true,
        );
      }
      this.notify(`Loaded ${file.name}`);
    } catch {
      this.notify(`Failed to load texture ${file.name}`);
    }
  }

  clearTextureSlot(id: string, slot: 'map' | 'normalMap' | 'roughnessMap'): void {
    if (slot === 'map') {
      this.updateMaterial(id, { mapUrl: null, mapName: null }, true);
    } else if (slot === 'normalMap') {
      this.updateMaterial(id, { normalMapUrl: null, normalMapName: null }, true);
    } else {
      this.updateMaterial(id, { roughnessMapUrl: null, roughnessMapName: null }, true);
    }
    this.notify('Cleared texture slot');
  }

  applyUvProjection(id: string, projection: UvProjectionType): void {
    const obj = this.objects().find((o) => o.id === id);
    if (!obj || obj.locked) return;
    this.recordUndo(`UV Project (${projection})`);
    const nextMesh = projectMeshUvs(obj.mesh, projection);
    this.objects.update((list) =>
      list.map((o) =>
        o.id === id ? { ...o, mesh: nextMesh, meshVersion: o.meshVersion + 1 } : o,
      ),
    );
    this.notify(`Applied ${projection.toUpperCase()} UV projection`);
  }

  flipObjectUvs(id: string, axis: 'u' | 'v'): void {
    const obj = this.objects().find((o) => o.id === id);
    if (!obj || obj.locked) return;
    this.recordUndo(`Flip UV ${axis.toUpperCase()}`);
    const nextMesh = flipMeshUvs(obj.mesh, axis);
    this.objects.update((list) =>
      list.map((o) =>
        o.id === id ? { ...o, mesh: nextMesh, meshVersion: o.meshVersion + 1 } : o,
      ),
    );
    this.notify(`Flipped UV ${axis.toUpperCase()} axis`);
  }

  resetUvTransform(id: string): void {
    this.updateMaterial(id, { uvScale: [1, 1], uvOffset: [0, 0], uvRotation: 0 }, true);
  }

  duplicateSelected(): void {
    const ids = this.selectedIds();
    const targets = this.objects().filter((o) => ids.includes(o.id));
    if (targets.length === 0) return;
    if (this.editorMode() === 'edit') {
      this.editorMode.set('object');
      this.selectedSubIndices.set([]);
    }
    this.recordUndo('Duplicate');
    const created: SceneObjectData[] = targets.map((t) => ({
      ...t,
      id: generateId(),
      name: `${t.name} Copy`,
      position: [
        Number((t.position[0] + 0.9).toFixed(3)),
        t.position[1],
        Number((t.position[2] + 0.5).toFixed(3)),
      ],
      rotation: [t.rotation[0], t.rotation[1], t.rotation[2]],
      scale: [t.scale[0], t.scale[1], t.scale[2]],
      material: { ...t.material },
      mesh: cloneEditableMesh(t.mesh),
      meshVersion: 1,
      locked: false,
    }));
    this.objects.update((list) => [...list, ...created]);
    this.selectedIds.set(created.map((c) => c.id));
    this.activeId.set(created[created.length - 1]?.id ?? null);
    this.notify(`Duplicated ${created.length} object${created.length > 1 ? 's' : ''}`);
  }

  joinSelected(): void {
    if (!this.canJoin()) {
      this.notify('Select 2 or more unlocked objects (Shift+Click) to join');
      return;
    }
    const ids = this.selectedIds();
    const active = this.activeObject();
    const ordered = this.objects().filter((o) => ids.includes(o.id) && !o.locked);
    if (active && !active.locked) {
      const idx = ordered.findIndex((o) => o.id === active.id);
      if (idx > 0) {
        const [item] = ordered.splice(idx, 1);
        ordered.unshift(item);
      }
    }
    this.recordUndo('Join objects');
    const primary = ordered[0];
    const joinedMesh = joinEditableMeshes(ordered);
    const removeIds = new Set(ordered.slice(1).map((o) => o.id));

    this.objects.update((list) =>
      list
        .filter((o) => !removeIds.has(o.id))
        .map((o) =>
          o.id === primary.id
            ? {
                ...o,
                primitive: 'joined',
                mesh: joinedMesh,
                meshVersion: o.meshVersion + 1,
              }
            : o,
        ),
    );
    this.keyframes.update((kfs) => kfs.filter((k) => !removeIds.has(k.objectId)));
    this.selectedIds.set([primary.id]);
    this.activeId.set(primary.id);
    this.notify(`Joined ${ordered.length} objects into ${primary.name}`);
  }

  deleteObjectById(id: string): void {
    const obj = this.objects().find((o) => o.id === id);
    if (!obj || obj.locked) {
      if (obj?.locked) this.notify(`${obj.name} is locked`);
      return;
    }
    this.recordUndo(`Delete ${obj.name}`);
    this.objects.update((list) => list.filter((o) => o.id !== id));
    this.keyframes.update((kfs) => kfs.filter((k) => k.objectId !== id));
    this.selectedIds.update((ids) => ids.filter((x) => x !== id));
    if (this.activeId() === id) {
      const remaining = this.selectedIds();
      this.activeId.set(remaining[0] ?? this.objects()[0]?.id ?? null);
      if (this.editorMode() === 'edit') {
        this.editorMode.set('object');
        this.selectedSubIndices.set([]);
      }
    }
    this.notify(`Deleted ${obj.name}`);
  }

  deleteSelected(): void {
    if (this.editorMode() === 'edit') {
      this.deleteSelectedSubElements();
      return;
    }
    const ids = this.selectedIds();
    if (ids.length === 0) return;
    const deletable = this.objects().filter((o) => ids.includes(o.id) && !o.locked);
    if (deletable.length === 0) {
      this.notify('Selected object is locked');
      return;
    }
    this.recordUndo('Delete objects');
    const delSet = new Set(deletable.map((d) => d.id));
    this.objects.update((list) => list.filter((o) => !delSet.has(o.id)));
    this.keyframes.update((kfs) => kfs.filter((k) => !delSet.has(k.objectId)));
    this.selectedIds.set([]);
    this.activeId.set(null);
    this.notify(`Deleted ${deletable.length} object${deletable.length > 1 ? 's' : ''}`);
  }

  // Edit Mode
  toggleEditMode(): void {
    if (this.editorMode() === 'edit') {
      this.editorMode.set('object');
      this.selectedSubIndices.set([]);
      this.notify('Object Mode');
      return;
    }
    const active = this.activeObject();
    if (!active) {
      this.notify('Select an object first to enter Edit Mode');
      return;
    }
    if (active.locked) {
      this.notify(`${active.name} is locked`);
      return;
    }
    this.selectedIds.set([active.id]);
    this.selectedSubIndices.set([]);
    this.editorMode.set('edit');
    this.notify(`Edit Mode · ${active.name}`);
  }

  setEditSelectionMode(mode: EditSelectionMode): void {
    this.editSelectionMode.set(mode);
    this.selectedSubIndices.set([]);
  }

  toggleEditXRay(): void {
    this.editXRay.update((v) => !v);
    this.notify(this.editXRay() ? 'Edit X-Ray: On (see-through)' : 'Edit X-Ray: Off (occluded)');
  }

  toggleSubSelection(index: number, additive: boolean): void {
    if (additive) {
      this.selectedSubIndices.update((curr) =>
        curr.includes(index) ? curr.filter((x) => x !== index) : [...curr, index],
      );
    } else {
      this.selectedSubIndices.set([index]);
    }
  }

  updateActiveMeshVertices(vertices: number[]): void {
    const active = this.activeObject();
    if (!active || active.locked) return;
    this.isDirty.set(true);
    this.objects.update((list) =>
      list.map((o) =>
        o.id === active.id
          ? {
              ...o,
              mesh: { ...o.mesh, vertices: vertices.slice() },
              meshVersion: o.meshVersion + 1,
            }
          : o,
      ),
    );
  }

  private replaceActiveMesh(
    nextMesh: SceneObjectData['mesh'],
    newSelection?: number[],
  ): void {
    const active = this.activeObject();
    if (!active) return;
    this.objects.update((list) =>
      list.map((o) =>
        o.id === active.id ? { ...o, mesh: nextMesh, meshVersion: o.meshVersion + 1 } : o,
      ),
    );
    if (newSelection !== undefined) {
      this.selectedSubIndices.set(newSelection);
    }
  }

  extrudeSelectedSubElements(distance?: number): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    const sel = this.selectedSubIndices();
    if (sel.length === 0) {
      this.notify(`Select ${this.editSelectionMode()}(s) to extrude`);
      return;
    }
    const dist = distance ?? this.extrudeDistance();
    this.recordUndo('Extrude');
    const result = extrudeSelection(active.mesh, this.editSelectionMode(), sel, dist);
    this.replaceActiveMesh(result.mesh, result.newSelection);
    this.notify(`Extruded ${sel.length} ${this.editSelectionMode()}${sel.length > 1 ? 's' : ''}`);
  }

  insetSelectedFaces(amount?: number): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    if (this.editSelectionMode() !== 'face') {
      this.notify('Switch to Face selection mode to inset');
      return;
    }
    const sel = this.selectedSubIndices();
    if (sel.length === 0) {
      this.notify('Select face(s) to inset');
      return;
    }
    const amt = amount ?? this.insetAmount();
    this.recordUndo('Inset faces');
    const result = insetFaces(active.mesh, sel, amt, 0);
    this.replaceActiveMesh(result.mesh, result.newSelection);
    this.notify(`Inset ${sel.length} face${sel.length > 1 ? 's' : ''}`);
  }

  bevelSelectedFaces(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    if (this.editSelectionMode() !== 'face') {
      this.notify('Switch to Face selection mode to bevel');
      return;
    }
    const sel = this.selectedSubIndices();
    if (sel.length === 0) {
      this.notify('Select face(s) to bevel');
      return;
    }
    this.recordUndo('Bevel faces');
    const result = insetFaces(active.mesh, sel, this.insetAmount(), this.bevelDepth());
    this.replaceActiveMesh(result.mesh, result.newSelection);
    this.notify(`Beveled ${sel.length} face${sel.length > 1 ? 's' : ''}`);
  }

  subdivideActive(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    const faceSel = this.editSelectionMode() === 'face' ? this.selectedSubIndices() : [];
    const targetCount = faceSel.length > 0 ? faceSel.length : active.mesh.faces.length;
    if (active.mesh.faces.length + targetCount * 3 > 60000) {
      this.notify('Mesh too dense to subdivide further safely');
      return;
    }
    this.recordUndo('Subdivide');
    const result = subdivideMesh(active.mesh, faceSel);
    this.replaceActiveMesh(result.mesh, this.editSelectionMode() === 'face' ? result.newSelection : []);
    this.notify(`Subdivided ${targetCount} triangle${targetCount > 1 ? 's' : ''}`);
  }

  pokeSelectedFaces(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    if (this.editSelectionMode() !== 'face' || this.selectedSubIndices().length === 0) {
      this.notify('Select face(s) in Face mode to poke');
      return;
    }
    this.recordUndo('Poke faces');
    const result = pokeFaces(active.mesh, this.selectedSubIndices(), 0);
    this.replaceActiveMesh(result.mesh, result.newSelection);
    this.notify('Poked selected faces');
  }

  smoothActiveVertices(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    this.recordUndo('Smooth vertices');
    const next = smoothVertices(
      active.mesh,
      this.editSelectionMode(),
      this.selectedSubIndices(),
      this.smoothFactor(),
    );
    this.replaceActiveMesh(next);
    this.notify('Smoothed vertices');
  }

  shrinkFattenActive(sign: 1 | -1 = 1): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    this.recordUndo(sign > 0 ? 'Fatten along normals' : 'Shrink along normals');
    const next = shrinkFattenVertices(
      active.mesh,
      this.editSelectionMode(),
      this.selectedSubIndices(),
      this.shrinkDistance() * sign,
    );
    this.replaceActiveMesh(next);
    this.notify(sign > 0 ? 'Fattened along normals' : 'Shrunk along normals');
  }

  mergeSelectedToCenter(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    if (this.selectedSubIndices().length === 0) {
      this.notify('Select vertices, edges, or faces to merge');
      return;
    }
    this.recordUndo('Merge to center');
    const next = mergeSelectionToCenter(
      active.mesh,
      this.editSelectionMode(),
      this.selectedSubIndices(),
    );
    this.replaceActiveMesh(next, []);
    this.notify('Merged selection to center');
  }

  flipActiveNormals(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    const faceSel = this.editSelectionMode() === 'face' ? this.selectedSubIndices() : [];
    this.recordUndo('Flip normals');
    const next = flipFaceNormals(active.mesh, faceSel);
    this.replaceActiveMesh(next);
    this.notify(faceSel.length > 0 ? `Flipped ${faceSel.length} face normals` : 'Flipped all normals');
  }

  mirrorActiveMesh(axis: 'x' | 'y' | 'z'): void {
    const active = this.activeObject();
    if (!active || active.locked) return;
    this.recordUndo(`Mirror ${axis.toUpperCase()}`);
    const next = mirrorMeshAxis(active.mesh, axis);
    this.replaceActiveMesh(next);
    this.notify(`Mirrored ${active.name} along ${axis.toUpperCase()}`);
  }

  deleteSelectedSubElements(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    const sel = this.selectedSubIndices();
    if (sel.length === 0) {
      this.notify(`Select ${this.editSelectionMode()}(s) to delete`);
      return;
    }
    this.recordUndo(`Delete ${this.editSelectionMode()}s`);
    const nextMesh = deleteSubElements(active.mesh, this.editSelectionMode(), sel);
    this.replaceActiveMesh(nextMesh, []);
    this.notify(`Deleted ${sel.length} ${this.editSelectionMode()}${sel.length > 1 ? 's' : ''}`);
  }

  // Advanced Blender-grade Edit Mode selection & modeling actions
  shrinkSelection(): void {
    const active = this.activeObject();
    if (!active || this.editorMode() !== 'edit') return;
    const next = shrinkSubSelection(active.mesh, this.editSelectionMode(), this.selectedSubIndices());
    this.selectedSubIndices.set(next);
  }

  selectLinked(): void {
    const active = this.activeObject();
    if (!active || this.editorMode() !== 'edit') return;
    if (this.selectedSubIndices().length === 0) {
      this.notify('Select at least one element to select linked island');
      return;
    }
    const next = selectLinkedSubElements(
      active.mesh,
      this.editSelectionMode(),
      this.selectedSubIndices(),
    );
    this.selectedSubIndices.set(next);
    this.notify(`Selected linked island (${next.length} ${this.editSelectionMode()}s)`);
  }

  selectCoplanar(): void {
    const active = this.activeObject();
    if (!active || this.editorMode() !== 'edit' || this.editSelectionMode() !== 'face') {
      this.notify('Switch to Face Select and pick a face first');
      return;
    }
    if (this.selectedSubIndices().length === 0) {
      this.notify('Select a seed face first');
      return;
    }
    const next = selectCoplanarFaces(active.mesh, this.selectedSubIndices(), 22);
    this.selectedSubIndices.set(next);
    this.notify(`Selected ${next.length} coplanar faces`);
  }

  loopCutActive(axis?: 'x' | 'y' | 'z'): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    const cutAxis = axis ?? this.loopCutAxis();
    this.loopCutAxis.set(cutAxis);
    const faces = this.editSelectionMode() === 'face' ? this.selectedSubIndices() : undefined;
    const { mesh: next, cuts } = loopCutBisectMesh(active.mesh, cutAxis, faces);
    if (cuts === 0) {
      this.notify(`No faces crossed the ${cutAxis.toUpperCase()} cut plane`);
      return;
    }
    this.recordUndo(`Loop Cut (${cutAxis.toUpperCase()})`);
    this.replaceActiveMesh(next, []);
    this.notify(`Bisected ${cuts} face${cuts > 1 ? 's' : ''} along ${cutAxis.toUpperCase()}`);
  }

  fillSelection(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    const { mesh: next, added } = fillSelectedHole(
      active.mesh,
      this.editSelectionMode(),
      this.selectedSubIndices(),
    );
    if (added === 0) {
      this.notify('Select 3+ open vertices or 2+ edges to fill');
      return;
    }
    this.recordUndo('Fill Face');
    this.replaceActiveMesh(next);
    this.notify(`Filled ${added} new triangle${added > 1 ? 's' : ''}`);
  }

  solidifyActive(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    const faces =
      this.editSelectionMode() === 'face' && this.selectedSubIndices().length > 0
        ? this.selectedSubIndices()
        : undefined;
    this.recordUndo('Solidify');
    const next = solidifyMesh(active.mesh, this.solidifyThickness(), faces);
    this.replaceActiveMesh(next, []);
    this.notify(`Solidified (thickness ${this.solidifyThickness().toFixed(2)})`);
  }

  separateSelected(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    if (this.editSelectionMode() !== 'face' || this.selectedSubIndices().length === 0) {
      this.notify('Select face(s) in Face Mode to separate (P)');
      return;
    }
    const res = separateSelectedFaces(active.mesh, this.selectedSubIndices());
    if (!res) {
      this.notify('Cannot separate all faces of an object');
      return;
    }
    this.recordUndo('Separate Selection');
    const created: SceneObjectData = {
      ...active,
      id: generateId(),
      name: `${active.name}_Part`,
      position: [...active.position] as [number, number, number],
      rotation: [...active.rotation] as [number, number, number],
      scale: [...active.scale] as [number, number, number],
      material: { ...active.material },
      mesh: res.extracted,
      meshVersion: 1,
    };
    this.objects.update((list) => [
      ...list.map((o) =>
        o.id === active.id ? { ...o, mesh: res.remaining, meshVersion: o.meshVersion + 1 } : o,
      ),
      created,
    ]);
    this.selectedSubIndices.set([]);
    this.notify(`Separated into "${created.name}"`);
  }

  mergeByDistanceActive(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    const { mesh: next, removed } = mergeVerticesByDistance(active.mesh, this.mergeDistance());
    if (removed === 0) {
      this.notify(`No duplicate vertices within ${this.mergeDistance()}`);
      return;
    }
    this.recordUndo('Merge by Distance');
    this.replaceActiveMesh(next, []);
    this.notify(`Merged ${removed} duplicate vertex${removed > 1 ? 'es' : ''}`);
  }

  recalculateNormalsActive(): void {
    const active = this.activeObject();
    if (!active || active.locked) return;
    const { mesh: next, flipped } = recalculateNormalsOutside(active.mesh);
    if (!flipped) {
      this.notify('Normals already point outward');
      return;
    }
    this.recordUndo('Recalculate Normals');
    this.replaceActiveMesh(next);
    this.notify('Recalculated normals outward');
  }

  flattenSelection(axis: 'x' | 'y' | 'z'): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    if (this.selectedSubIndices().length === 0) {
      this.notify('Select vertices, edges, or faces to flatten');
      return;
    }
    this.recordUndo(`Flatten ${axis.toUpperCase()}`);
    const next = flattenSelectedVertices(
      active.mesh,
      this.editSelectionMode(),
      this.selectedSubIndices(),
      axis,
    );
    this.replaceActiveMesh(next);
    this.notify(`Flattened selection on ${axis.toUpperCase()}`);
  }

  randomizeSelection(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    this.recordUndo('Randomize Vertices');
    const next = randomizeSelectedVertices(
      active.mesh,
      this.editSelectionMode(),
      this.selectedSubIndices(),
      this.randomizeAmount(),
    );
    this.replaceActiveMesh(next);
    this.notify(`Randomized vertices (±${this.randomizeAmount().toFixed(2)})`);
  }

  deselectAll(): void {
    if (this.editorMode() === 'edit') {
      this.selectedSubIndices.set([]);
      this.notify('Deselected all elements');
    } else {
      this.selectedIds.set([]);
      this.activeId.set(null);
      this.notify('Deselected all objects');
    }
  }

  extrudeIndividualActive(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    if (this.editSelectionMode() !== 'face' || this.selectedSubIndices().length === 0) {
      this.notify('Select 1+ faces in Face mode to extrude individually');
      return;
    }
    this.recordUndo('Extrude Individual');
    const dist = this.extrudeDistance();
    const { mesh, newSelection } = extrudeIndividualFaces(
      active.mesh,
      this.selectedSubIndices(),
      dist,
    );
    this.replaceActiveMesh(mesh, newSelection);
    this.notify(`Extruded ${newSelection.length} face${newSelection.length === 1 ? '' : 's'} individually`);
  }

  splitInPlaceActive(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    if (this.editSelectionMode() !== 'face' || this.selectedSubIndices().length === 0) {
      this.notify('Select faces to split (detach) inside mesh');
      return;
    }
    this.recordUndo('Split Faces');
    const next = splitSelectedFacesInPlace(active.mesh, this.selectedSubIndices());
    this.replaceActiveMesh(next, this.selectedSubIndices());
    this.notify(`Detached ${this.selectedSubIndices().length} face(s) inside ${active.name}`);
  }

  shearSelection(direction: 1 | -1 = 1, axis: 'x' | 'z' = 'x'): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    this.recordUndo('Shear');
    const amt = this.shearAmount() * direction;
    const next = shearSelectedVertices(
      active.mesh,
      this.editSelectionMode(),
      this.selectedSubIndices(),
      amt,
      axis,
    );
    this.replaceActiveMesh(next);
    this.notify(`Sheared selection along ${axis.toUpperCase()} (${amt > 0 ? '+' : ''}${amt.toFixed(2)})`);
  }

  toSphereSelection(): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    this.recordUndo('To Sphere');
    const next = toSphereVertices(
      active.mesh,
      this.editSelectionMode(),
      this.selectedSubIndices(),
      this.toSphereFactor(),
    );
    this.replaceActiveMesh(next);
    this.notify(`To Sphere (${Math.round(this.toSphereFactor() * 100)}%)`);
  }

  slideSelection(direction: 1 | -1 = 1): void {
    const active = this.activeObject();
    if (!active || active.locked || this.editorMode() !== 'edit') return;
    if (this.selectedSubIndices().length === 0) {
      this.notify('Select vertices, edges, or faces to slide');
      return;
    }
    this.recordUndo('Slide Vertices');
    const next = slideSelectedVertices(
      active.mesh,
      this.editSelectionMode(),
      this.selectedSubIndices(),
      0.22 * direction,
    );
    this.replaceActiveMesh(next);
    this.notify(direction > 0 ? 'Slid selection toward neighbors' : 'Slid selection outward');
  }

  unwrapActiveQuick(): void {
    const active = this.activeObject();
    if (!active) return;
    this.sidebarVisible.set(true);
    this.inspectorTab.set('uv');
    this.applyUvProjection(active.id, 'box');
  }

  setWorkspace(ws: 'layout' | 'modeling' | 'uv' | 'shading' | 'animation'): void {
    this.activeWorkspace.set(ws);
    if (ws === 'layout') {
      if (this.editorMode() === 'edit') this.toggleEditMode();
      this.sidebarVisible.set(true);
      this.inspectorTab.set('transform');
      this.dopeSheetOpen.set(false);
    } else if (ws === 'modeling') {
      if (this.editorMode() === 'object' && this.activeObject()) {
        this.toggleEditMode();
      }
      this.sidebarVisible.set(true);
      this.inspectorTab.set('transform');
      this.dopeSheetOpen.set(false);
    } else if (ws === 'uv') {
      if (this.editorMode() === 'object' && this.activeObject()) {
        this.toggleEditMode();
      }
      this.sidebarVisible.set(true);
      this.inspectorTab.set('uv');
      this.dopeSheetOpen.set(false);
    } else if (ws === 'shading') {
      if (this.editorMode() === 'edit') this.toggleEditMode();
      this.shadingMode.set('material');
      this.sidebarVisible.set(true);
      this.inspectorTab.set('material');
      this.dopeSheetOpen.set(false);
    } else if (ws === 'animation') {
      if (this.editorMode() === 'edit') this.toggleEditMode();
      this.dopeSheetOpen.set(true);
    }
    const labels: Record<typeof ws, string> = {
      layout: 'Layout',
      modeling: 'Modeling',
      uv: 'UV Editing',
      shading: 'Shading',
      animation: 'Animation',
    };
    this.notify(`Workspace: ${labels[ws]}`);
  }

  // Camera
  requestCameraPreset(preset: CameraPreset): void {
    this.cameraSeq++;
    this.cameraPresetRequest.set({ preset, seq: this.cameraSeq });
    if (preset !== 'perspective') {
      this.notify(`View: ${preset.charAt(0).toUpperCase() + preset.slice(1)}`);
    }
  }

  toggleOrtho(): void {
    this.isOrtho.update((v) => !v);
    this.notify(this.isOrtho() ? 'Orthographic Projection' : 'Perspective Projection');
  }

  focusSelected(): void {
    this.focusRequest.update((n) => n + 1);
  }

  // Timeline / Keyframe animation
  setFrame(frame: number): void {
    const start = this.startFrame();
    const end = this.totalFrames();
    const clamped = Math.max(start, Math.min(end, Math.round(frame)));
    this.currentFrame.set(clamped);
    this.applyKeyframesForFrame(clamped);
  }

  stepFrame(delta: number): void {
    const start = this.startFrame();
    const end = this.totalFrames();
    let next = this.currentFrame() + delta;
    if (next > end) next = this.loopPlayback() ? start : end;
    if (next < start) next = this.loopPlayback() ? end : start;
    this.setFrame(next);
  }

  setFrameRange(start: number, end: number): void {
    const safeStart = Math.max(1, Math.min(9998, Math.round(start)));
    const safeEnd = Math.max(safeStart + 1, Math.min(9999, Math.round(end)));
    this.startFrame.set(safeStart);
    this.totalFrames.set(safeEnd);
    if (this.currentFrame() < safeStart) this.setFrame(safeStart);
    if (this.currentFrame() > safeEnd) this.setFrame(safeEnd);
    this.isDirty.set(true);
  }

  setFps(nextFps: number): void {
    const clamped = Math.max(1, Math.min(120, Math.round(nextFps)));
    this.fps.set(clamped);
    this.isDirty.set(true);
    if (this.isPlaying()) {
      const dir = this.playDirection();
      this.stopPlayback();
      this.startPlayback(dir);
    }
  }

  setInterpolation(mode: KeyframeInterpolation): void {
    this.keyframeInterpolation.set(mode);
    // Also update keyframe at current frame if active object has one
    const activeId = this.activeId();
    const frame = this.currentFrame();
    if (activeId) {
      this.keyframes.update((list) =>
        list.map((k) =>
          k.objectId === activeId && k.frame === frame ? { ...k, interpolation: mode } : k,
        ),
      );
    }
    this.applyKeyframesForFrame(frame);
    this.notify(`Interpolation: ${mode.charAt(0).toUpperCase() + mode.slice(1)}`);
  }

  insertKeyframe(targetId?: string): void {
    const active = targetId
      ? this.objects().find((o) => o.id === targetId) ?? null
      : this.activeObject();
    if (!active) {
      this.notify('Select an object to insert a keyframe');
      return;
    }
    const frame = this.currentFrame();
    this.recordUndo(`Keyframe F${frame}`);
    const entry: TimelineKeyframe = {
      frame,
      objectId: active.id,
      position: [...active.position] as [number, number, number],
      rotation: [...active.rotation] as [number, number, number],
      scale: [...active.scale] as [number, number, number],
      interpolation: this.keyframeInterpolation(),
    };
    this.keyframes.update((list) => [
      ...list.filter((k) => !(k.objectId === active.id && k.frame === frame)),
      entry,
    ]);
    this.notify(`Keyframe inserted: ${active.name} @ F${frame}`);
  }

  deleteKeyframe(objectId: string, frame: number): void {
    const exists = this.keyframes().some((k) => k.objectId === objectId && k.frame === frame);
    if (!exists) return;
    this.recordUndo(`Remove keyframe F${frame}`);
    this.keyframes.update((list) =>
      list.filter((k) => !(k.objectId === objectId && k.frame === frame)),
    );
    this.notify(`Removed keyframe @ F${frame}`);
  }

  deleteKeyframeAtCurrent(): void {
    const active = this.activeObject();
    if (!active) return;
    this.deleteKeyframe(active.id, this.currentFrame());
  }

  clearObjectKeyframes(objectId: string): void {
    const exists = this.keyframes().some((k) => k.objectId === objectId);
    if (!exists) return;
    this.recordUndo('Clear track keyframes');
    this.keyframes.update((list) => list.filter((k) => k.objectId !== objectId));
    this.notify('Cleared object keyframes');
  }

  selectObjectsBox(ids: string[], additive: boolean): void {
    const unlockedSet = new Set(
      this.objects()
        .filter((o) => o.visible && !o.locked)
        .map((o) => o.id),
    );
    const valid = ids.filter((id) => unlockedSet.has(id));
    let next: string[];
    if (additive) {
      const merged = new Set(this.selectedIds());
      for (const id of valid) merged.add(id);
      next = Array.from(merged);
    } else {
      next = Array.from(new Set(valid));
    }
    this.selectedIds.set(next);
    this.activeId.set(next.length > 0 ? next[next.length - 1] : null);
    this.selectedSubIndices.set([]);
    if (next.length > 0) {
      this.notify(`Selected ${next.length} object${next.length === 1 ? '' : 's'}`);
    } else if (!additive) {
      this.notify('Selection cleared');
    }
  }

  selectSubElementsBox(indices: number[], additive: boolean): void {
    let next: number[];
    if (additive) {
      const merged = new Set(this.selectedSubIndices());
      for (const idx of indices) merged.add(idx);
      next = Array.from(merged).sort((a, b) => a - b);
    } else {
      next = Array.from(new Set(indices)).sort((a, b) => a - b);
    }
    this.selectedSubIndices.set(next);
    const label = this.editSelectionMode();
    const plural = label === 'vertex' ? (next.length === 1 ? 'vertex' : 'vertices') : `${label}${next.length === 1 ? '' : 's'}`;
    if (next.length > 0) {
      this.notify(`Box selected ${next.length} ${plural}`);
    } else if (!additive) {
      this.notify('Sub-selection cleared');
    }
  }

  beginKeyframeDragUndo(): void {
    this.recordUndo('Move keyframe');
  }

  moveKeyframe(objectId: string | null, fromFrame: number, rawToFrame: number): number {
    const start = this.startFrame();
    const end = this.totalFrames();
    const toFrame = Math.max(start, Math.min(end, Math.round(rawToFrame)));
    if (toFrame === fromFrame) return fromFrame;

    this.keyframes.update((list) => {
      const moving = list.filter(
        (k) => k.frame === fromFrame && (objectId === null || k.objectId === objectId),
      );
      if (moving.length === 0) return list;
      const movingObjIds = new Set(moving.map((k) => k.objectId));
      const kept = list.filter(
        (k) =>
          !(
            movingObjIds.has(k.objectId) &&
            (k.frame === fromFrame || k.frame === toFrame)
          ),
      );
      return [...kept, ...moving.map((k) => ({ ...k, frame: toFrame }))];
    });
    this.applyKeyframesForFrame(this.currentFrame());
    return toFrame;
  }

  jumpKeyframe(direction: -1 | 1): void {
    const frames = Array.from(new Set(this.keyframes().map((k) => k.frame))).sort((a, b) => a - b);
    if (frames.length === 0) return;
    const cur = this.currentFrame();
    if (direction > 0) {
      const next = frames.find((f) => f > cur) ?? frames[0];
      this.setFrame(next);
    } else {
      const prev = [...frames].reverse().find((f) => f < cur) ?? frames[frames.length - 1];
      this.setFrame(prev);
    }
  }

  togglePlayback(): void {
    if (this.isPlaying() && this.playDirection() === 1) {
      this.stopPlayback();
      return;
    }
    this.startPlayback(1);
  }

  toggleReversePlayback(): void {
    if (this.isPlaying() && this.playDirection() === -1) {
      this.stopPlayback();
      return;
    }
    this.startPlayback(-1);
  }

  private startPlayback(direction: 1 | -1): void {
    if (!this.isBrowser) return;
    this.stopPlayback();
    this.playDirection.set(direction);
    this.isPlaying.set(true);
    this.playbackTimer = window.setInterval(() => {
      const start = this.startFrame();
      const end = this.totalFrames();
      const next = this.currentFrame() + direction;
      if (direction > 0 && next > end) {
        if (this.loopPlayback()) this.setFrame(start);
        else this.stopPlayback();
      } else if (direction < 0 && next < start) {
        if (this.loopPlayback()) this.setFrame(end);
        else this.stopPlayback();
      } else {
        this.setFrame(next);
      }
    }, 1000 / Math.max(1, this.fps()));
  }

  stopPlayback(): void {
    this.isPlaying.set(false);
    if (this.isBrowser && this.playbackTimer !== null) {
      window.clearInterval(this.playbackTimer);
      this.playbackTimer = null;
    }
  }

  private applyKeyframesForFrame(frame: number): void {
    const kfs = this.keyframes();
    if (kfs.length === 0) return;
    const byObj = new Map<string, TimelineKeyframe[]>();
    for (const k of kfs) {
      const arr = byObj.get(k.objectId) ?? [];
      arr.push(k);
      byObj.set(k.objectId, arr);
    }

    const defaultInterp = this.keyframeInterpolation();

    this.objects.update((list) =>
      list.map((obj) => {
        const track = byObj.get(obj.id);
        if (!track || track.length === 0) return obj;
        track.sort((a, b) => a.frame - b.frame);
        if (frame <= track[0].frame) {
          return {
            ...obj,
            position: [...track[0].position] as [number, number, number],
            rotation: [...track[0].rotation] as [number, number, number],
            scale: [...track[0].scale] as [number, number, number],
          };
        }
        const last = track[track.length - 1];
        if (frame >= last.frame) {
          return {
            ...obj,
            position: [...last.position] as [number, number, number],
            rotation: [...last.rotation] as [number, number, number],
            scale: [...last.scale] as [number, number, number],
          };
        }
        for (let i = 0; i < track.length - 1; i++) {
          const a = track[i];
          const b = track[i + 1];
          if (frame >= a.frame && frame <= b.frame) {
            const rawT = (frame - a.frame) / Math.max(1, b.frame - a.frame);
            const interp = a.interpolation ?? defaultInterp;
            const t =
              interp === 'constant'
                ? 0
                : interp === 'bezier'
                  ? rawT * rawT * (3 - 2 * rawT)
                  : rawT;
            return {
              ...obj,
              position: [
                a.position[0] + (b.position[0] - a.position[0]) * t,
                a.position[1] + (b.position[1] - a.position[1]) * t,
                a.position[2] + (b.position[2] - a.position[2]) * t,
              ],
              rotation: [
                a.rotation[0] + (b.rotation[0] - a.rotation[0]) * t,
                a.rotation[1] + (b.rotation[1] - a.rotation[1]) * t,
                a.rotation[2] + (b.rotation[2] - a.rotation[2]) * t,
              ],
              scale: [
                a.scale[0] + (b.scale[0] - a.scale[0]) * t,
                a.scale[1] + (b.scale[1] - a.scale[1]) * t,
                a.scale[2] + (b.scale[2] - a.scale[2]) * t,
              ],
            };
          }
        }
        return obj;
      }),
    );
  }

  // Project management & File I/O
  buildProjectFile(overrideName?: string): ProjectFile {
    return {
      format: 'miniforge3d',
      version: 1,
      name: overrideName?.trim() || this.projectName(),
      savedAt: new Date().toISOString(),
      startFrame: this.startFrame(),
      totalFrames: this.totalFrames(),
      fps: this.fps(),
      objects: cloneObjects(this.objects()),
      keyframes: cloneKeyframes(this.keyframes()),
    };
  }

  newProject(): void {
    this.stopPlayback();
    this.editorMode.set('object');
    this.selectedSubIndices.set([]);
    this.undoStack.set([]);
    this.redoStack.set([]);
    const starter = createDefaultSceneObjects();
    this.objects.set(starter);
    this.selectedIds.set([starter[0].id]);
    this.activeId.set(starter[0].id);
    this.keyframes.set([]);
    this.currentFrame.set(1);
    this.projectName.set('Untitled Scene');
    this.isDirty.set(false);
    this.requestCameraPreset('perspective');
    this.notify('Created new project');
  }

  saveProject(download = true, newName?: string): void {
    if (newName && newName.trim()) {
      this.projectName.set(newName.trim());
    }
    const project = this.buildProjectFile();
    saveAutosave(project);
    this.recentProjects.set(pushRecentProject(project));
    this.isDirty.set(false);
    this.lastAutosave.set(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    );
    if (download) {
      exportProjectJson(project);
      this.notify(`Saved ${project.name}.mf3d.json`);
    } else {
      this.notify(`Saved snapshot "${project.name}"`);
    }
  }

  loadProjectData(project: ProjectFile): void {
    this.stopPlayback();
    this.editorMode.set('object');
    this.selectedSubIndices.set([]);
    this.undoStack.set([]);
    this.redoStack.set([]);
    this.projectName.set(project.name);
    this.totalFrames.set(project.totalFrames || 120);
    this.objects.set(cloneObjects(project.objects));
    this.keyframes.set(cloneKeyframes(project.keyframes ?? []));
    const first = project.objects[0]?.id ?? null;
    this.selectedIds.set(first ? [first] : []);
    this.activeId.set(first);
    this.currentFrame.set(1);
    this.isDirty.set(false);
    this.activeDialog.set(null);
    this.notify(`Loaded "${project.name}"`);
  }

  restoreAutosave(): void {
    const saved = loadAutosave();
    if (!saved) {
      this.notify('No autosave found');
      return;
    }
    this.loadProjectData(saved);
  }

  deleteRecent(id: string): void {
    this.recentProjects.set(removeRecentProject(id));
  }

  async openProjectFile(file: File): Promise<void> {
    try {
      const project = await importProjectJson(file);
      this.loadProjectData(project);
      this.recentProjects.set(pushRecentProject(project));
    } catch (err) {
      this.notify(err instanceof Error ? err.message : 'Failed to open project');
    }
  }

  async import3DFiles(files: File[]): Promise<void> {
    if (files.length === 0) return;
    try {
      const imported = await importModelFiles(files);
      if (imported.length === 0) {
        this.notify('No valid mesh geometry found in selected file(s)');
        return;
      }
      const texturedCount = imported.filter((m) => Boolean(m.material.mapUrl)).length;
      this.recordUndo(`Import ${files[0].name}`);
      this.objects.update((list) => [...list, ...imported]);
      this.selectedIds.set(imported.map((i) => i.id));
      this.activeId.set(imported[0].id);
      this.focusSelected();
      this.notify(
        texturedCount > 0
          ? `Imported ${imported.length} mesh${imported.length > 1 ? 'es' : ''} (${texturedCount} textured)`
          : `Imported ${imported.length} mesh${imported.length > 1 ? 'es' : ''}`,
      );
    } catch (err) {
      this.notify(err instanceof Error ? err.message : 'Import failed');
    }
  }

  exportOBJ(): void {
    exportAsOBJ(this.objects(), this.projectName());
    this.notify('Exported Wavefront OBJ');
  }

  exportSTL(): void {
    exportAsSTL(this.objects(), this.projectName());
    this.notify('Exported binary STL');
  }

  async exportPLY(): Promise<void> {
    try {
      await exportAsPLY(this.objects(), this.projectName());
      this.notify('Exported binary PLY');
    } catch {
      this.notify('Failed to export PLY');
    }
  }

  async exportGLTF(binary: boolean): Promise<void> {
    try {
      await exportAsGLTF(this.objects(), this.projectName(), binary, {
        keyframes: this.keyframes(),
        fps: this.fps(),
        includeAnimations: true,
      });
      this.notify(binary ? 'Exported glTF 2.0 GLB' : 'Exported glTF 2.0 JSON');
    } catch {
      this.notify('Failed to export glTF/GLB');
    }
  }

  async exportWithOptions(opts: ExportOptions): Promise<void> {
    const selSet = new Set(this.selectedIds());
    const targets = opts.selectedOnly
      ? this.objects().filter((o) => selSet.has(o.id))
      : this.objects().filter((o) => o.visible);
    if (targets.length === 0) {
      this.notify(opts.selectedOnly ? 'No selected objects to export' : 'No visible objects to export');
      return;
    }
    const name = this.projectName();
    try {
      if (opts.format === 'obj') {
        exportAsOBJ(targets, name, opts.scale);
        this.notify(`Exported ${targets.length} object(s) as OBJ`);
      } else if (opts.format === 'stl') {
        exportAsSTL(targets, name, opts.scale);
        this.notify(`Exported ${targets.length} object(s) as binary STL`);
      } else if (opts.format === 'ply') {
        await exportAsPLY(targets, name, opts.scale);
        this.notify(`Exported ${targets.length} object(s) as binary PLY`);
      } else {
        const isBinary = opts.format === 'glb';
        await exportAsGLTF(targets, name, isBinary, {
          keyframes: this.keyframes(),
          fps: this.fps(),
          scale: opts.scale,
          includeAnimations: opts.includeAnimations,
        });
        const animNote =
          opts.includeAnimations && this.keyframes().length > 0 ? ' + animation' : '';
        this.notify(
          `Exported ${targets.length} object(s) as ${isBinary ? 'GLB' : 'glTF'} 2.0${animNote}`,
        );
      }
    } catch {
      this.notify(`Failed to export ${opts.format.toUpperCase()}`);
    }
  }

  async exportWpfZip(): Promise<void> {
    try {
      await exportWpfSolutionZip(this.buildProjectFile());
      this.notify('Downloaded MiniForge3D-WPF-Windows.zip');
    } catch {
      this.notify('Failed to package C# WPF solution');
    }
  }
}
