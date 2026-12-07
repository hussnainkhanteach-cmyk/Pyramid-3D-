import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  PLATFORM_ID,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  computeSelectionCentroid,
  editableMeshToBufferGeometry,
  extractUniqueEdges,
  getSelectedVertexIndices,
} from '../engine/mesh-editor';
import { SceneStore } from '../engine/scene-store';
import { CameraPreset, SceneObjectData, ShadingMode } from '../engine/types';

interface GizmoAxisDot {
  label: string;
  preset: CameraPreset;
  color: string;
  x: number;
  y: number;
  z: number;
  positive: boolean;
}

interface ManagedMeshRecord {
  mesh: THREE.Mesh;
  outline: THREE.LineSegments;
  wireOverlay: THREE.LineSegments;
  meshVersion: number;
  lastFlatShading: boolean;
  lastMapKey: string | null;
  lastNormalKey: string | null;
  lastRoughKey: string | null;
  lastMetalKey: string | null;
  lastEmissiveKey: string | null;
  lastAoKey: string | null;
  lastTransparent: boolean;
  lastAlphaTest: number;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _mat4A = new THREE.Matrix4();
const _mat4B = new THREE.Matrix4();
const _quatA = new THREE.Quaternion();

const BG_COLOR = 0x1c1e24;
const SOLID_CLAY_COLOR = 0xb4bcc9;
const SELECT_COLOR = 0x4f7cff;
const SUB_SELECT_COLOR = 0xff9b3d;

@Component({
  selector: 'app-viewport',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="relative w-full h-full overflow-hidden bg-[#1c1e24]"
      [class.cursor-crosshair]="store.boxSelectMode() || !!boxSelectRect()"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave()"
      (drop)="onDrop($event)"
    >
      <!-- Isolated WebGL Mount -->
      <div #canvasHost class="w-full h-full outline-none"></div>

      <!-- Area / Box Select Marquee (Ctrl + Drag or B) -->
      @if (boxSelectRect(); as box) {
        <div
          class="pointer-events-none absolute z-30 border border-dashed"
          [class.border-[#ff9b3d]]="store.editorMode() === 'edit'"
          [class.bg-[#ff9b3d]/15]="store.editorMode() === 'edit'"
          [class.border-[#4f7cff]]="store.editorMode() === 'object'"
          [class.bg-[#4f7cff]/15]="store.editorMode() === 'object'"
          [style.left.px]="box.left"
          [style.top.px]="box.top"
          [style.width.px]="box.width"
          [style.height.px]="box.height"
        >
          @if (box.width > 54 && box.height > 20) {
            <span class="absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-[#14171d]/90 border border-[#303645] text-[9.5px] font-mono text-[#e4e7ee] whitespace-nowrap">
              {{ box.additive ? '+ Add Area' : 'Box Select' }}
            </span>
          }
        </div>
      }

      <!-- Drag & Drop Overlay -->
      @if (isDragOver()) {
        <div class="pointer-events-none absolute inset-3 z-30 border-2 border-dashed border-[#4f7cff] rounded-lg bg-[#16181d]/80 flex flex-col items-center justify-center gap-1.5 text-center">
          <mat-icon class="mf-icon-md text-[#6e95ff]">file_upload</mat-icon>
          <p class="text-[13px] font-medium text-white">Drop 3D model &amp; textures to import</p>
          <p class="text-[11px] text-[#9aa3b4]">GLB · GLTF · FBX · PLY · OBJ + MTL + PNG/JPG · STL · or .mf3d.json</p>
        </div>
      }

      <!-- Context Lost / Fallback Overlay -->
      @if (contextError()) {
        <div class="absolute inset-0 flex flex-col items-center justify-center bg-[#1c1e24] text-[#c7cdd8] gap-2 p-6 text-center z-20">
          <mat-icon class="mf-icon-md text-[#8c95a6]">warning_amber</mat-icon>
          <p class="text-sm font-medium">{{ contextError() }}</p>
          <p class="text-xs text-[#8c95a6]">WebGL hardware or software rendering is required for the 3D viewport.</p>
        </div>
      }

      <!-- Subtle Top-Left Viewport Camera Label -->
      <div class="pointer-events-none absolute top-2.5 left-3 z-10 flex items-center gap-2 text-[11px] font-medium text-[#b5bcc9]">
        <span>{{ store.isOrtho() ? 'User Orthographic' : 'User Perspective' }}</span>
        <span aria-hidden="true" class="text-[#565f73]">·</span>
        <span class="capitalize">{{ store.editorMode() }} Mode</span>
        @if (store.editorMode() === 'edit') {
          <span aria-hidden="true" class="text-[#565f73]">·</span>
          <span class="text-[#ff9b3d] capitalize">{{ store.editSelectionMode() }} Select</span>
          @if (store.editXRay()) {
            <span aria-hidden="true" class="text-[#565f73]">·</span>
            <span class="text-[#82a3ff]">X-Ray</span>
          }
        }
        @if (store.boxSelectMode()) {
          <span aria-hidden="true" class="text-[#565f73]">·</span>
          <span class="text-[#7aa2ff]">Box Select (Drag)</span>
        }
      </div>

      <!-- Interactive Top-Right XYZ Axis Orientation Gizmo -->
      <div
        class="absolute top-2.5 right-3 z-10 w-[84px] h-[84px] select-none"
        aria-label="Viewport Axis Orientation"
      >
        <svg viewBox="-42 -42 84 84" class="w-full h-full overflow-visible">
          <circle cx="0" cy="0" r="36" fill="rgba(22, 24, 29, 0.76)" stroke="#2d323d" stroke-width="1" />
          @for (axis of gizmoAxes(); track axis.label) {
            @if (axis.positive) {
              <line
                x1="0"
                y1="0"
                [attr.x2]="axis.x"
                [attr.y2]="axis.y"
                [attr.stroke]="axis.color"
                stroke-width="1.8"
                stroke-linecap="round"
              />
            }
          }
          @for (axis of gizmoAxes(); track axis.label) {
            <g class="cursor-pointer" (click)="store.requestCameraPreset(axis.preset)">
              <circle
                [attr.cx]="axis.x"
                [attr.cy]="axis.y"
                [attr.r]="axis.positive ? 7.5 : 4.5"
                [attr.fill]="axis.positive ? axis.color : '#2a2f3a'"
                [attr.stroke]="axis.positive ? '#16181d' : axis.color"
                stroke-width="1"
              />
              @if (axis.positive) {
                <text
                  [attr.x]="axis.x"
                  [attr.y]="axis.y + 3"
                  text-anchor="middle"
                  fill="#ffffff"
                  font-size="8.5"
                  font-weight="700"
                  font-family="JetBrains Mono, monospace"
                >
                  {{ axis.label }}
                </text>
              }
            </g>
          }
        </svg>

        <!-- Quick View Controls under gizmo -->
        <div class="mt-1 flex items-center justify-center gap-1">
          <button
            type="button"
            (click)="store.toggleOrtho()"
            class="px-1.5 py-0.5 text-[10px] font-mono bg-[#16181d]/90 hover:bg-[#2a2f3b] text-[#b9c0ce] border border-[#2d323d] rounded transition-colors cursor-pointer"
            title="Toggle Perspective / Orthographic (Num 5)"
          >
            {{ store.isOrtho() ? 'ORTHO' : 'PERSP' }}
          </button>
          <button
            type="button"
            (click)="store.focusSelected()"
            class="p-0.5 bg-[#16181d]/90 hover:bg-[#2a2f3b] text-[#b9c0ce] border border-[#2d323d] rounded transition-colors cursor-pointer flex items-center justify-center"
            title="Frame Selected"
          >
            <mat-icon class="mf-icon-xs">center_focus_strong</mat-icon>
          </button>
        </div>
      </div>

      <!-- Toast Feedback Banner -->
      @if (store.toast()) {
        <div class="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1.5 bg-[#16181d] border border-[#3a4150] rounded text-xs text-[#e4e7ee] shadow-md whitespace-nowrap">
          {{ store.toast() }}
        </div>
      }
    </div>
  `,
})
export class Viewport implements AfterViewInit, OnDestroy {
  readonly store = inject(SceneStore);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private readonly canvasHost = viewChild<ElementRef<HTMLDivElement>>('canvasHost');

  readonly contextError = signal<string | null>(null);
  readonly gizmoAxes = signal<GizmoAxisDot[]>([]);
  readonly isDragOver = signal<boolean>(false);
  readonly boxSelectRect = signal<{
    left: number;
    top: number;
    width: number;
    height: number;
    additive: boolean;
  } | null>(null);

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private perspCamera: THREE.PerspectiveCamera | null = null;
  private orthoCamera: THREE.OrthographicCamera | null = null;
  private activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera | null = null;
  private orbit: OrbitControls | null = null;
  private transformControls: TransformControls | null = null;
  private transformHelper: THREE.Object3D | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private gridGroup: THREE.Group | null = null;
  private axesGroup: THREE.Group | null = null;
  private shadowPlane: THREE.Mesh | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private readonly textureLoader = new THREE.TextureLoader();
  private readonly textureCache = new Map<string, THREE.Texture>();
  private uvCheckerTexture: THREE.CanvasTexture | null = null;
  private vertexDotTexture: THREE.CanvasTexture | null = null;
  private vertexSelDotTexture: THREE.CanvasTexture | null = null;

  private readonly meshRecords = new Map<string, ManagedMeshRecord>();
  private readonly editOverlayGroup = new THREE.Group();
  private readonly editPivot = new THREE.Object3D();

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private pointerStartedOnGizmo = false;
  private isDraggingGizmo = false;
  private isSoftwareGl = false;
  private isBoxSelecting = false;
  private boxStartLocal = { x: 0, y: 0 };
  private boxAdditive = false;

  // Sub-element drag baseline
  private subDragStartVerts: number[] | null = null;
  private subDragAffectedIndices: number[] = [];
  private subDragStartPivotMat = new THREE.Matrix4();
  private subDragObjWorldMat = new THREE.Matrix4();
  private subDragObjInvWorldMat = new THREE.Matrix4();
  private scaleDragStart = new THREE.Vector3(1, 1, 1);

  // Smooth camera transition state
  private camTransition: {
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
    lastTime: number;
  } | null = null;

  // On-demand render scheduler
  private frameId = 0;
  private renderBusy = false;
  private renderDirty = false;
  private resizeObserver: ResizeObserver | null = null;
  private initialized = false;

  constructor() {
    effect(() => {
      const objects = this.store.objects();
      const selectedIds = this.store.selectedIds();
      const activeId = this.store.activeId();
      const shading = this.store.shadingMode();
      const editorMode = this.store.editorMode();
      const editSelMode = this.store.editSelectionMode();
      const subIndices = this.store.selectedSubIndices();
      const xRay = this.store.editXRay();
      const wireOverlay = this.store.showWireframeOverlay();
      if (!this.initialized) return;
      this.syncSceneMeshes(objects, selectedIds, activeId, shading, editorMode, wireOverlay);
      this.syncEditOverlay(objects, activeId, editorMode, editSelMode, subIndices, xRay);
      this.syncTransformGizmo();
      this.requestRender();
    });

    effect(() => {
      const mode = this.store.transformMode();
      const space = this.store.transformSpace();
      if (!this.initialized || !this.transformControls) return;
      if (mode !== 'select') {
        this.transformControls.setMode(mode);
      }
      this.transformControls.setSpace(space);
      this.syncTransformGizmo();
      this.requestRender();
    });

    effect(() => {
      const showGrid = this.store.showGrid();
      const showAxes = this.store.showAxes();
      if (!this.initialized) return;
      if (this.gridGroup) this.gridGroup.visible = showGrid;
      if (this.axesGroup) this.axesGroup.visible = showAxes;
      this.requestRender();
    });

    effect(() => {
      const q = this.store.quality();
      if (!this.initialized || !this.renderer || !this.keyLight) return;
      this.applyQuality(q);
      this.requestRender();
    });

    effect(() => {
      const isOrtho = this.store.isOrtho();
      if (!this.initialized) return;
      this.switchProjection(isOrtho);
      this.requestRender();
    });

    effect(() => {
      const req = this.store.cameraPresetRequest();
      if (!this.initialized || !req) return;
      this.animateToPreset(req.preset);
    });

    effect(() => {
      const seq = this.store.focusRequest();
      if (!this.initialized || seq === 0) return;
      this.frameSelectedObject();
    });
  }

  ngAfterViewInit(): void {
    if (!this.isBrowser) return;
    const host = this.canvasHost()?.nativeElement;
    if (!host) return;
    this.initThree(host);
  }

  ngOnDestroy(): void {
    if (!this.isBrowser) return;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver?.disconnect();

    window.removeEventListener('pointermove', this.onBoxPointerMove);
    window.removeEventListener('pointerup', this.onBoxPointerUp);
    window.removeEventListener('pointercancel', this.onBoxPointerUp);

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('pointerdown', this.onPointerDownCapture, true);
      canvas.removeEventListener('pointermove', this.onPointerMoveCapture, true);
      canvas.removeEventListener('pointerup', this.onPointerUp);
      canvas.removeEventListener('webglcontextlost', this.onContextLost);
      canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    }

    for (const rec of this.meshRecords.values()) {
      rec.mesh.geometry.dispose();
      (rec.mesh.material as THREE.Material).dispose();
      rec.outline.geometry.dispose();
      (rec.outline.material as THREE.Material).dispose();
      rec.wireOverlay.geometry.dispose();
      (rec.wireOverlay.material as THREE.Material).dispose();
    }
    this.meshRecords.clear();
    this.clearEditOverlay();

    for (const tex of this.textureCache.values()) tex.dispose();
    this.textureCache.clear();
    this.uvCheckerTexture?.dispose();
    this.vertexDotTexture?.dispose();
    this.vertexSelDotTexture?.dispose();

    this.envRenderTarget?.dispose();
    this.orbit?.dispose();
    this.transformControls?.dispose();
    this.renderer?.dispose();
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.isDragOver.set(true);
  }

  onDragLeave(): void {
    this.isDragOver.set(false);
  }

  async onDrop(event: DragEvent): Promise<void> {
    event.preventDefault();
    this.isDragOver.set(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length === 0) return;

    const projFile = files.find((f) => f.name.toLowerCase().endsWith('.mf3d.json'));
    if (projFile) {
      await this.store.openProjectFile(projFile);
      return;
    }

    const hasModel = files.some((f) => /\.(glb|gltf|obj|stl)$/i.test(f.name));
    if (hasModel) {
      await this.store.import3DFiles(files);
      return;
    }

    // If user dropped a single image texture, attach it directly to the active object!
    const imgFile = files.find((f) => /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name));
    const active = this.store.activeObject();
    if (imgFile && active) {
      await this.store.attachTextureFile(active.id, 'map', imgFile);
    } else if (imgFile) {
      this.store.notify('Select an object first to apply a texture image');
    }
  }

  private detectSoftwareGl(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private buildVertexSprite(fill: string, stroke: string): THREE.CanvasTexture {
    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private buildUvCheckerTexture(): THREE.CanvasTexture {
    const size = 512;
    const cells = 8;
    const cell = size / cells;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const palette = ['#2a3140', '#3a465c', '#304352', '#3f5168'];
    const letters = 'ABCDEFGH';

    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const isLight = (x + y) % 2 === 0;
        ctx.fillStyle = isLight ? '#d8deea' : palette[(x + y) % palette.length];
        ctx.fillRect(x * cell, y * cell, cell, cell);

        // Subtle crosshair
        ctx.strokeStyle = isLight ? 'rgba(30,36,48,0.18)' : 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x * cell + 0.5, y * cell + 0.5, cell - 1, cell - 1);

        ctx.fillStyle = isLight ? '#1f2533' : '#e6ecf7';
        ctx.font = 'bold 16px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${letters[x]}${cells - y}`, x * cell + cell / 2, y * cell + cell / 2);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    if (this.renderer) {
      tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    }
    tex.needsUpdate = true;
    return tex;
  }

  private getOrLoadTexture(
    url: string,
    isColor: boolean,
    scale: [number, number] = [1, 1],
    offset: [number, number] = [0, 0],
    rotDeg = 0,
  ): THREE.Texture {
    const baseKey = `${isColor ? 'c' : 'd'}:${url}`;
    let base = this.textureCache.get(baseKey);
    if (!base) {
      base = this.textureLoader.load(url, () => {
        // Mark the base texture and any transform-variant clones sharing this source dirty
        for (const cached of this.textureCache.values()) {
          if (cached === base || cached.source === base!.source) {
            cached.needsUpdate = true;
          }
        }
        this.requestRender();
      });
      base.flipY = true;
      base.wrapS = THREE.RepeatWrapping;
      base.wrapT = THREE.RepeatWrapping;
      base.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      if (this.renderer) {
        base.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      }
      this.textureCache.set(baseKey, base);
    }

    const isIdentity =
      Math.abs(scale[0] - 1) < 1e-4 &&
      Math.abs(scale[1] - 1) < 1e-4 &&
      Math.abs(offset[0]) < 1e-4 &&
      Math.abs(offset[1]) < 1e-4 &&
      Math.abs(rotDeg) < 1e-4;
    if (isIdentity) {
      return base;
    }

    const variantKey = `${baseKey}|${scale[0].toFixed(3)},${scale[1].toFixed(3)},${offset[0].toFixed(3)},${offset[1].toFixed(3)},${rotDeg.toFixed(2)}`;
    const existingVariant = this.textureCache.get(variantKey);
    if (existingVariant) return existingVariant;

    const variant = base.clone();
    variant.source = base.source;
    variant.flipY = true;
    variant.wrapS = THREE.RepeatWrapping;
    variant.wrapT = THREE.RepeatWrapping;
    variant.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    this.applyUvTransform(variant, scale, offset, rotDeg);
    variant.needsUpdate = true;
    this.textureCache.set(variantKey, variant);
    return variant;
  }

  private applyUvTransform(
    tex: THREE.Texture | null,
    scale: [number, number],
    offset: [number, number],
    rotDeg: number,
  ): void {
    if (!tex) return;
    if (Math.abs(rotDeg) > 1e-4) {
      tex.center.set(0.5, 0.5);
    } else {
      tex.center.set(0, 0);
    }
    tex.repeat.set(scale[0], scale[1]);
    tex.offset.set(offset[0], offset[1]);
    tex.rotation = THREE.MathUtils.degToRad(rotDeg);
    tex.updateMatrix();
  }

  private initThree(host: HTMLDivElement): void {
    this.isSoftwareGl = this.detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.contextError.set('Unable to initialize WebGL context.');
      return;
    }

    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.vertexDotTexture = this.buildVertexSprite('#dce4f2', '#10131a');
    this.vertexSelDotTexture = this.buildVertexSprite('#ff9b3d', '#1a1208');
    this.uvCheckerTexture = this.buildUvCheckerTexture();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_COLOR);
    scene.fog = new THREE.FogExp2(BG_COLOR, 0.014);
    this.scene = scene;

    // Procedural Studio Environment Map
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    // Cameras
    const aspect = width / height;
    const persp = new THREE.PerspectiveCamera(42, aspect, 0.05, 300);
    persp.position.set(5.8, 4.1, 6.2);
    this.perspCamera = persp;

    const frustum = 9;
    const ortho = new THREE.OrthographicCamera(
      (-frustum * aspect) / 2,
      (frustum * aspect) / 2,
      frustum / 2,
      -frustum / 2,
      -120,
      240,
    );
    ortho.position.copy(persp.position);
    this.orthoCamera = ortho;
    this.activeCamera = this.store.isOrtho() ? ortho : persp;

    // 3-Point Warm/Cool Studio Lighting
    const hemi = new THREE.HemisphereLight(0xc2d4f0, 0x22262f, 0.9);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff2e0, 2.0);
    key.position.set(7.5, 11.5, 6.5);
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -10;
    key.shadow.camera.right = 10;
    key.shadow.camera.top = 10;
    key.shadow.camera.bottom = -10;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 32;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);
    this.keyLight = key;

    const rim = new THREE.DirectionalLight(0x88a8e6, 0.78);
    rim.position.set(-7, 5, -8);
    scene.add(rim);

    // Contact Shadow Plane
    const shadowGeo = new THREE.PlaneGeometry(36, 36);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.ShadowMaterial({ opacity: 0.28 });
    const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    shadowPlane.position.y = -0.004;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);
    this.shadowPlane = shadowPlane;

    this.buildGridAndAxes(scene);

    scene.add(this.editOverlayGroup);
    scene.add(this.editPivot);

    // IMPORTANT: Register TransformControls BEFORE OrbitControls and add capture-phase lock
    // so dragging the Move/Rotate/Scale gizmo NEVER moves or orbits the camera!
    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDownCapture, true);
    canvas.addEventListener('pointermove', this.onPointerMoveCapture, true);

    const tc = new TransformControls(this.activeCamera, canvas);
    tc.setSize(0.88);
    tc.setMode('translate');
    const helper = tc.getHelper();
    scene.add(helper);
    this.transformControls = tc;
    this.transformHelper = helper;

    const orbit = new OrbitControls(this.activeCamera, canvas);
    orbit.target.set(0, 0.7, 0);
    orbit.enableDamping = !this.isSoftwareGl;
    orbit.dampingFactor = 0.08;
    orbit.minDistance = 0.4;
    orbit.maxDistance = 120;
    orbit.addEventListener('start', () => {
      this.camTransition = null;
    });
    orbit.addEventListener('change', () => {
      this.updateAxisGizmo();
      this.requestRender();
    });
    this.orbit = orbit;

    tc.addEventListener('mouseDown', () => {
      this.camTransition = null;
      this.pointerStartedOnGizmo = true;
      this.isDraggingGizmo = true;
      orbit.enabled = false;
    });

    tc.addEventListener('dragging-changed', (evt) => {
      const dragging = Boolean((evt as { value?: unknown }).value);
      this.isDraggingGizmo = dragging;
      orbit.enabled = !dragging;
      if (dragging) {
        this.camTransition = null;
        this.onGizmoDragStart();
      } else {
        this.onGizmoDragEnd();
        // Keep orbit locked until next frame if axis is still hovered; pointerup unlocks safely
        orbit.enabled = tc.axis === null;
      }
    });

    tc.addEventListener('objectChange', () => {
      if (this.isDraggingGizmo) {
        this.onGizmoObjectChange();
      }
      this.requestRender();
    });

    tc.addEventListener('change', () => {
      this.requestRender();
    });

    this.applyQuality(this.store.quality());

    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(host);

    this.initialized = true;
    this.syncSceneMeshes(
      this.store.objects(),
      this.store.selectedIds(),
      this.store.activeId(),
      this.store.shadingMode(),
      this.store.editorMode(),
      this.store.showWireframeOverlay(),
    );
    this.syncTransformGizmo();
    this.updateAxisGizmo();

    if (!this.isSoftwareGl) {
      renderer.compile(scene, this.activeCamera);
    }
    this.requestRender();
  }

  private buildGridAndAxes(scene: THREE.Scene): void {
    const gridGroup = new THREE.Group();
    const minorGrid = new THREE.GridHelper(32, 32, 0x3b4250, 0x292e38);
    (minorGrid.material as THREE.Material).transparent = true;
    (minorGrid.material as THREE.Material).opacity = 0.72;
    minorGrid.position.y = -0.002;
    gridGroup.add(minorGrid);

    const majorGrid = new THREE.GridHelper(32, 8, 0x454d5d, 0x383f4d);
    majorGrid.position.y = -0.001;
    gridGroup.add(majorGrid);
    scene.add(gridGroup);
    this.gridGroup = gridGroup;

    const axesGroup = new THREE.Group();
    const makeLine = (a: [number, number, number], b: [number, number, number], color: number) => {
      const geo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(...a),
        new THREE.Vector3(...b),
      ]);
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85 });
      return new THREE.Line(geo, mat);
    };
    axesGroup.add(makeLine([-16, 0.002, 0], [16, 0.002, 0], 0xc94a4a));
    axesGroup.add(makeLine([0, 0.002, -16], [0, 0.002, 16], 0x4a7ec9));
    axesGroup.add(makeLine([0, 0, 0], [0, 2.2, 0], 0x4aa868));
    scene.add(axesGroup);
    this.axesGroup = axesGroup;
  }

  private applyQuality(quality: 'low' | 'medium' | 'high'): void {
    if (!this.renderer || !this.keyLight) return;
    const dpr = window.devicePixelRatio || 1;
    if (this.isSoftwareGl || quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.keyLight.castShadow = false;
      if (this.shadowPlane) this.shadowPlane.visible = false;
    } else if (quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = true;
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      if (this.shadowPlane) this.shadowPlane.visible = true;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.renderer.shadowMap.enabled = true;
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(2048, 2048);
      if (this.shadowPlane) this.shadowPlane.visible = true;
    }
    this.handleResize();
  }

  private handleResize(): void {
    const host = this.canvasHost()?.nativeElement;
    if (!host || !this.renderer || !this.perspCamera || !this.orthoCamera) return;
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    const aspect = width / height;

    this.perspCamera.aspect = aspect;
    this.perspCamera.updateProjectionMatrix();

    const halfH = (this.orthoCamera.top - this.orthoCamera.bottom) / 2 || 4.5;
    this.orthoCamera.left = -halfH * aspect;
    this.orthoCamera.right = halfH * aspect;
    this.orthoCamera.updateProjectionMatrix();

    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.requestRender();
  }

  private switchProjection(isOrtho: boolean): void {
    if (!this.perspCamera || !this.orthoCamera || !this.orbit || !this.transformControls) return;
    const prev = this.activeCamera;
    const next = isOrtho ? this.orthoCamera : this.perspCamera;
    if (prev === next) return;

    if (prev) {
      next.position.copy(prev.position);
      next.quaternion.copy(prev.quaternion);
      if (isOrtho) {
        const dist = prev.position.distanceTo(this.orbit.target);
        const halfH = Math.max(
          1.2,
          dist * Math.tan(THREE.MathUtils.degToRad(this.perspCamera.fov / 2)),
        );
        const aspect = this.perspCamera.aspect;
        this.orthoCamera.left = -halfH * aspect;
        this.orthoCamera.right = halfH * aspect;
        this.orthoCamera.top = halfH;
        this.orthoCamera.bottom = -halfH;
        this.orthoCamera.zoom = 1;
        this.orthoCamera.updateProjectionMatrix();
      }
    }

    this.activeCamera = next;
    this.orbit.object = next;
    this.orbit.update();
    this.transformControls.camera = next;
    this.updateAxisGizmo();
  }

  private animateToPreset(preset: CameraPreset): void {
    if (!this.activeCamera || !this.orbit) return;
    const target = this.orbit.target.clone();
    const dist = Math.max(4.5, this.activeCamera.position.distanceTo(target));
    const offset = new THREE.Vector3();

    switch (preset) {
      case 'front':
        offset.set(0, 0, dist);
        break;
      case 'back':
        offset.set(0, 0, -dist);
        break;
      case 'right':
        offset.set(dist, 0, 0);
        break;
      case 'left':
        offset.set(-dist, 0, 0);
        break;
      case 'top':
        offset.set(0, dist, 0.001);
        break;
      case 'bottom':
        offset.set(0, -dist, 0.001);
        break;
      case 'perspective':
        target.set(0, 0.7, 0);
        offset.set(5.8, 3.4, 6.2);
        break;
    }

    if (this.isSoftwareGl) {
      this.activeCamera.position.copy(target).add(offset);
      this.orbit.target.copy(target);
      this.orbit.update();
      this.updateAxisGizmo();
      this.requestRender();
      return;
    }

    this.camTransition = {
      targetPos: target.clone().add(offset),
      targetLook: target,
      lastTime: performance.now(),
    };
    this.requestRender();
  }

  private frameSelectedObject(): void {
    if (!this.activeCamera || !this.orbit) return;
    const active = this.store.activeObject();
    if (!active) {
      this.animateToPreset('perspective');
      return;
    }
    const rec = this.meshRecords.get(active.id);
    if (!rec) return;
    rec.mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rec.mesh);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    const radius = Math.max(1.2, size.length() * 0.65);
    const dir = this.activeCamera.position.clone().sub(this.orbit.target).normalize();
    if (dir.lengthSq() < 0.01) dir.set(1, 0.7, 1).normalize();
    const targetPos = center.clone().add(dir.multiplyScalar(radius * 2.5));

    if (this.isSoftwareGl) {
      this.activeCamera.position.copy(targetPos);
      this.orbit.target.copy(center);
      this.orbit.update();
      this.updateAxisGizmo();
      this.requestRender();
      return;
    }

    this.camTransition = {
      targetPos,
      targetLook: center,
      lastTime: performance.now(),
    };
    this.requestRender();
  }

  private syncSceneMeshes(
    objects: SceneObjectData[],
    selectedIds: string[],
    activeId: string | null,
    shading: ShadingMode,
    editorMode: 'object' | 'edit',
    wireOverlay: boolean,
  ): void {
    if (!this.scene) return;
    const currentIds = new Set(objects.map((o) => o.id));

    for (const [id, rec] of this.meshRecords.entries()) {
      if (!currentIds.has(id)) {
        this.scene.remove(rec.mesh);
        rec.mesh.geometry.dispose();
        (rec.mesh.material as THREE.Material).dispose();
        rec.outline.geometry.dispose();
        (rec.outline.material as THREE.Material).dispose();
        rec.wireOverlay.geometry.dispose();
        (rec.wireOverlay.material as THREE.Material).dispose();
        this.meshRecords.delete(id);
      }
    }

    for (const obj of objects) {
      const flat = obj.material.flatShading ?? (obj.primitive === 'cube' || obj.primitive === 'plane');
      let rec = this.meshRecords.get(obj.id);
      if (!rec) {
        const geo = editableMeshToBufferGeometry(obj.mesh, !flat);
        const mat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color(obj.material.color),
          roughness: obj.material.roughness,
          metalness: obj.material.metalness,
          clearcoat: obj.material.clearcoat ?? 0,
          clearcoatRoughness: obj.material.clearcoatRoughness ?? 0.1,
          side: obj.material.doubleSided === false ? THREE.FrontSide : THREE.DoubleSide,
          flatShading: flat,
          polygonOffset: false,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.userData['objectId'] = obj.id;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;

        const edgesGeo = new THREE.EdgesGeometry(geo, 28);
        const outlineMat = new THREE.LineBasicMaterial({
          color: SELECT_COLOR,
          transparent: true,
          opacity: 0.78,
        });
        const outline = new THREE.LineSegments(edgesGeo, outlineMat);
        outline.raycast = () => undefined;
        mesh.add(outline);

        const wireGeo = new THREE.WireframeGeometry(geo);
        const wireMat = new THREE.LineBasicMaterial({
          color: 0x0f1218,
          transparent: true,
          opacity: 0.28,
        });
        const wireSegs = new THREE.LineSegments(wireGeo, wireMat);
        wireSegs.raycast = () => undefined;
        wireSegs.visible = false;
        mesh.add(wireSegs);

        this.scene.add(mesh);
        rec = {
          mesh,
          outline,
          wireOverlay: wireSegs,
          meshVersion: obj.meshVersion,
          lastFlatShading: flat,
          lastMapKey: null,
          lastNormalKey: null,
          lastRoughKey: null,
          lastMetalKey: null,
          lastEmissiveKey: null,
          lastAoKey: null,
          lastTransparent: false,
          lastAlphaTest: 0,
        };
        this.meshRecords.set(obj.id, rec);
      } else if (rec.meshVersion !== obj.meshVersion || rec.lastFlatShading !== flat) {
        const newGeo = editableMeshToBufferGeometry(obj.mesh, !flat);
        rec.mesh.geometry.dispose();
        rec.mesh.geometry = newGeo;
        rec.outline.geometry.dispose();
        rec.outline.geometry = new THREE.EdgesGeometry(newGeo, 28);
        rec.wireOverlay.geometry.dispose();
        rec.wireOverlay.geometry = new THREE.WireframeGeometry(newGeo);
        rec.meshVersion = obj.meshVersion;
        rec.lastFlatShading = flat;
      }

      rec.mesh.visible = obj.visible;
      if (!this.isDraggingGizmo || editorMode === 'edit' || activeId !== obj.id) {
        rec.mesh.position.set(obj.position[0], obj.position[1], obj.position[2]);
        rec.mesh.rotation.set(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
        rec.mesh.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
      }

      const mat = rec.mesh.material as THREE.MeshPhysicalMaterial;
      let shaderDirty = false;
      const desiredSide = obj.material.doubleSided === false ? THREE.FrontSide : THREE.DoubleSide;
      if (mat.side !== desiredSide) {
        mat.side = desiredSide;
      }
      if (mat.flatShading !== flat) {
        mat.flatShading = flat;
        shaderDirty = true;
      }
      // Only offset depth while actively editing this mesh so close layered car panels never bleed through
      mat.polygonOffset = editorMode === 'edit' && activeId === obj.id;

      const uvScale = obj.material.uvScale ?? [1, 1];
      const uvOffset = obj.material.uvOffset ?? [0, 0];
      const uvRot = obj.material.uvRotation ?? 0;
      const uvKey = `${uvScale[0].toFixed(3)},${uvScale[1].toFixed(3)},${uvOffset[0].toFixed(3)},${uvOffset[1].toFixed(3)},${uvRot.toFixed(2)}`;

      if (shading === 'wireframe') {
        mat.wireframe = true;
        if (
          mat.map ||
          mat.normalMap ||
          mat.roughnessMap ||
          mat.metalnessMap ||
          mat.emissiveMap ||
          mat.aoMap
        ) {
          mat.map = null;
          mat.normalMap = null;
          mat.roughnessMap = null;
          mat.metalnessMap = null;
          mat.emissiveMap = null;
          mat.aoMap = null;
          rec.lastMapKey = null;
          rec.lastNormalKey = null;
          rec.lastRoughKey = null;
          rec.lastMetalKey = null;
          rec.lastEmissiveKey = null;
          rec.lastAoKey = null;
          shaderDirty = true;
        }
        mat.color.set(selectedIds.includes(obj.id) ? '#7aa2ff' : '#96a0b2');
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
        mat.roughness = 0.85;
        mat.metalness = 0;
        mat.clearcoat = 0;
        mat.opacity = 1;
        mat.transparent = false;
        mat.alphaTest = 0;
        mat.depthWrite = true;
        rec.mesh.renderOrder = 0;
      } else if (shading === 'solid') {
        mat.wireframe = false;
        if (
          mat.map ||
          mat.normalMap ||
          mat.roughnessMap ||
          mat.metalnessMap ||
          mat.emissiveMap ||
          mat.aoMap
        ) {
          mat.map = null;
          mat.normalMap = null;
          mat.roughnessMap = null;
          mat.metalnessMap = null;
          mat.emissiveMap = null;
          mat.aoMap = null;
          rec.lastMapKey = null;
          rec.lastNormalKey = null;
          rec.lastRoughKey = null;
          rec.lastMetalKey = null;
          rec.lastEmissiveKey = null;
          rec.lastAoKey = null;
          shaderDirty = true;
        }
        mat.color.setHex(SOLID_CLAY_COLOR);
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
        mat.roughness = 0.72;
        mat.metalness = 0.05;
        mat.clearcoat = 0;
        mat.opacity = 1;
        mat.transparent = false;
        mat.alphaTest = 0;
        mat.depthWrite = true;
        rec.mesh.renderOrder = 0;
      } else {
        mat.wireframe = false;
        // Base color / UV checker texture
        const desiredMapKey = obj.material.showUvChecker
          ? `__checker__|${uvKey}`
          : obj.material.mapUrl
            ? `${obj.material.mapUrl}|${uvKey}`
            : null;
        if (rec.lastMapKey !== desiredMapKey) {
          const hadMap = Boolean(mat.map);
          if (obj.material.showUvChecker) {
            mat.map = this.uvCheckerTexture;
            this.applyUvTransform(mat.map, uvScale, uvOffset, uvRot);
          } else if (obj.material.mapUrl) {
            mat.map = this.getOrLoadTexture(obj.material.mapUrl, true, uvScale, uvOffset, uvRot);
          } else {
            mat.map = null;
          }
          rec.lastMapKey = desiredMapKey;
          if (hadMap !== Boolean(mat.map)) shaderDirty = true;
        }

        // Normal map
        const desiredNormKey = obj.material.normalMapUrl
          ? `${obj.material.normalMapUrl}|${uvKey}`
          : null;
        if (rec.lastNormalKey !== desiredNormKey) {
          const had = Boolean(mat.normalMap);
          mat.normalMap = obj.material.normalMapUrl
            ? this.getOrLoadTexture(obj.material.normalMapUrl, false, uvScale, uvOffset, uvRot)
            : null;
          rec.lastNormalKey = desiredNormKey;
          if (had !== Boolean(mat.normalMap)) shaderDirty = true;
        }
        if (mat.normalMap) {
          const ns = obj.material.normalScale ?? 1;
          mat.normalScale.set(ns, ns);
        }

        // Roughness map (G channel in glTF metallicRoughnessTexture)
        const desiredRoughKey = obj.material.roughnessMapUrl
          ? `${obj.material.roughnessMapUrl}|${uvKey}`
          : null;
        if (rec.lastRoughKey !== desiredRoughKey) {
          const had = Boolean(mat.roughnessMap);
          mat.roughnessMap = obj.material.roughnessMapUrl
            ? this.getOrLoadTexture(obj.material.roughnessMapUrl, false, uvScale, uvOffset, uvRot)
            : null;
          rec.lastRoughKey = desiredRoughKey;
          if (had !== Boolean(mat.roughnessMap)) shaderDirty = true;
        }

        // Metalness map (B channel in glTF metallicRoughnessTexture — prevents 100% chrome/black car bug!)
        const desiredMetalKey = obj.material.metalnessMapUrl
          ? `${obj.material.metalnessMapUrl}|${uvKey}`
          : null;
        if (rec.lastMetalKey !== desiredMetalKey) {
          const had = Boolean(mat.metalnessMap);
          mat.metalnessMap = obj.material.metalnessMapUrl
            ? this.getOrLoadTexture(obj.material.metalnessMapUrl, false, uvScale, uvOffset, uvRot)
            : null;
          rec.lastMetalKey = desiredMetalKey;
          if (had !== Boolean(mat.metalnessMap)) shaderDirty = true;
        }

        // Emissive map
        const desiredEmissiveKey = obj.material.emissiveMapUrl
          ? `${obj.material.emissiveMapUrl}|${uvKey}`
          : null;
        if (rec.lastEmissiveKey !== desiredEmissiveKey) {
          const had = Boolean(mat.emissiveMap);
          mat.emissiveMap = obj.material.emissiveMapUrl
            ? this.getOrLoadTexture(obj.material.emissiveMapUrl, true, uvScale, uvOffset, uvRot)
            : null;
          rec.lastEmissiveKey = desiredEmissiveKey;
          if (had !== Boolean(mat.emissiveMap)) shaderDirty = true;
        }

        // Ambient Occlusion map (glTF 2.0 occlusionTexture)
        const desiredAoKey = obj.material.aoMapUrl ? `${obj.material.aoMapUrl}|${uvKey}` : null;
        if (rec.lastAoKey !== desiredAoKey) {
          const had = Boolean(mat.aoMap);
          mat.aoMap = obj.material.aoMapUrl
            ? this.getOrLoadTexture(obj.material.aoMapUrl, false, uvScale, uvOffset, uvRot)
            : null;
          rec.lastAoKey = desiredAoKey;
          if (had !== Boolean(mat.aoMap)) shaderDirty = true;
        }

        mat.color.set(obj.material.showUvChecker ? '#ffffff' : obj.material.color);
        mat.emissive.set(obj.material.emissive ?? '#000000');
        mat.emissiveIntensity = obj.material.emissiveIntensity ?? 0;
        mat.roughness = obj.material.roughness;
        mat.metalness = obj.material.metalness;
        mat.clearcoat = obj.material.clearcoat ?? 0;
        mat.clearcoatRoughness = obj.material.clearcoatRoughness ?? 0.1;
        mat.opacity = obj.material.opacity;
        const desiredAlphaTest = obj.material.alphaTest ?? 0;
        const desiredTransparent =
          (Boolean(obj.material.transparent) || obj.material.opacity < 0.995) &&
          desiredAlphaTest <= 0;
        mat.transparent = desiredTransparent;
        mat.alphaTest = desiredAlphaTest;
        // Dedicated semi-transparent materials (opacity < 1, like glass) disable depthWrite and draw after opaque parts.
        // Single-atlas meshes with opacity === 1 keep depthWrite ON so interior parts never bleed through solid body panels!
        mat.depthWrite = !desiredTransparent || obj.material.opacity >= 0.995;
        rec.mesh.renderOrder = desiredTransparent ? 10 : 0;
      }

      if (rec.lastTransparent !== mat.transparent || rec.lastAlphaTest !== mat.alphaTest) {
        rec.lastTransparent = mat.transparent;
        rec.lastAlphaTest = mat.alphaTest;
        shaderDirty = true;
      }
      if (shaderDirty) {
        mat.needsUpdate = true;
      }

      const isSelected = selectedIds.includes(obj.id);
      const isEditingThis = editorMode === 'edit' && activeId === obj.id;
      rec.outline.visible = isSelected && !isEditingThis && shading !== 'wireframe';
      const outMat = rec.outline.material as THREE.LineBasicMaterial;
      outMat.color.setHex(activeId === obj.id ? 0x6792ff : 0x3b5cb8);

      rec.wireOverlay.visible = wireOverlay && !isEditingThis && shading !== 'wireframe';
    }
  }

  private clearEditOverlay(): void {
    while (this.editOverlayGroup.children.length > 0) {
      const child = this.editOverlayGroup.children[0];
      this.editOverlayGroup.remove(child);
      if (
        child instanceof THREE.Mesh ||
        child instanceof THREE.LineSegments ||
        child instanceof THREE.Points
      ) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }
  }

  private syncEditOverlay(
    objects: SceneObjectData[],
    activeId: string | null,
    editorMode: 'object' | 'edit',
    editSelMode: 'vertex' | 'edge' | 'face',
    subIndices: number[],
    xRay: boolean,
  ): void {
    this.clearEditOverlay();
    if (editorMode !== 'edit' || !activeId) return;
    const obj = objects.find((o) => o.id === activeId);
    if (!obj || !obj.visible) return;

    this.editOverlayGroup.position.set(...obj.position);
    this.editOverlayGroup.rotation.set(...obj.rotation);
    this.editOverlayGroup.scale.set(...obj.scale);

    const v = obj.mesh.vertices;
    const vertCount = Math.floor(v.length / 3);
    const edges = extractUniqueEdges(obj.mesh);
    const isDense = vertCount > 800;

    // Clean, depth-tested edge wireframe cage (never floods dense meshes!)
    const edgePos = new Float32Array(edges.length * 6);
    for (let i = 0; i < edges.length; i++) {
      const { a, b } = edges[i];
      edgePos[i * 6] = v[a * 3];
      edgePos[i * 6 + 1] = v[a * 3 + 1];
      edgePos[i * 6 + 2] = v[a * 3 + 2];
      edgePos[i * 6 + 3] = v[b * 3];
      edgePos[i * 6 + 4] = v[b * 3 + 1];
      edgePos[i * 6 + 5] = v[b * 3 + 2];
    }
    const cageGeo = new THREE.BufferGeometry();
    cageGeo.setAttribute('position', new THREE.BufferAttribute(edgePos, 3));
    const cageMat = new THREE.LineBasicMaterial({
      color: xRay ? 0x6c80a3 : 0x14171f,
      transparent: true,
      opacity: xRay ? (isDense ? 0.25 : 0.45) : isDense ? 0.36 : 0.68,
      depthTest: !xRay,
    });
    this.editOverlayGroup.add(new THREE.LineSegments(cageGeo, cageMat));

    const selSet = new Set(subIndices);

    // Highlight selected faces
    if (editSelMode === 'face' && subIndices.length > 0) {
      const fPos: number[] = [];
      for (const fi of subIndices) {
        const f = obj.mesh.faces[fi];
        if (!f) continue;
        for (const vi of f) {
          fPos.push(v[vi * 3], v[vi * 3 + 1], v[vi * 3 + 2]);
        }
      }
      if (fPos.length > 0) {
        const fGeo = new THREE.BufferGeometry();
        fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
        const fMat = new THREE.MeshBasicMaterial({
          color: SUB_SELECT_COLOR,
          transparent: true,
          opacity: 0.44,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
          depthTest: !xRay,
          depthWrite: false,
        });
        this.editOverlayGroup.add(new THREE.Mesh(fGeo, fMat));
      }
    }

    // Highlight selected edges
    if (editSelMode === 'edge' && subIndices.length > 0) {
      const sePos: number[] = [];
      for (const ei of subIndices) {
        const e = edges[ei];
        if (!e) continue;
        sePos.push(
          v[e.a * 3],
          v[e.a * 3 + 1],
          v[e.a * 3 + 2],
          v[e.b * 3],
          v[e.b * 3 + 1],
          v[e.b * 3 + 2],
        );
      }
      if (sePos.length > 0) {
        const seGeo = new THREE.BufferGeometry();
        seGeo.setAttribute('position', new THREE.Float32BufferAttribute(sePos, 3));
        const seMat = new THREE.LineBasicMaterial({
          color: SUB_SELECT_COLOR,
          depthTest: !xRay,
        });
        const lines = new THREE.LineSegments(seGeo, seMat);
        lines.renderOrder = 10;
        this.editOverlayGroup.add(lines);
      }
    }

    // Vertices overlay: adaptive sizing + crisp circular dark-bordered dot + depthTest occlusion!
    if (editSelMode === 'vertex') {
      const unselected: number[] = [];
      const selected: number[] = [];
      for (let i = 0; i < vertCount; i++) {
        const target = selSet.has(i) ? selected : unselected;
        target.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]);
      }

      // Adaptive point size so dense imported models (like cars) never turn into a white blob!
      const baseSize =
        vertCount > 5000 ? 3.0 : vertCount > 1500 ? 3.8 : vertCount > 400 ? 5.0 : 7.5;
      const selSize = vertCount > 1500 ? 7.5 : 10.5;

      if (unselected.length > 0) {
        const uGeo = new THREE.BufferGeometry();
        uGeo.setAttribute('position', new THREE.Float32BufferAttribute(unselected, 3));
        const uMat = new THREE.PointsMaterial({
          map: this.vertexDotTexture,
          alphaTest: 0.35,
          transparent: true,
          opacity: xRay ? (isDense ? 0.35 : 0.7) : isDense ? 0.78 : 0.96,
          size: baseSize,
          sizeAttenuation: false,
          depthTest: !xRay,
          depthWrite: false,
        });
        const pts = new THREE.Points(uGeo, uMat);
        pts.renderOrder = 8;
        this.editOverlayGroup.add(pts);
      }

      if (selected.length > 0) {
        const sGeo = new THREE.BufferGeometry();
        sGeo.setAttribute('position', new THREE.Float32BufferAttribute(selected, 3));
        const sMat = new THREE.PointsMaterial({
          map: this.vertexSelDotTexture,
          alphaTest: 0.35,
          transparent: true,
          size: selSize,
          sizeAttenuation: false,
          depthTest: false,
          depthWrite: false,
        });
        const pts = new THREE.Points(sGeo, sMat);
        pts.renderOrder = 12;
        this.editOverlayGroup.add(pts);
      }
    }
  }

  private syncTransformGizmo(): void {
    if (!this.transformControls || !this.transformHelper) return;
    if (this.isDraggingGizmo) return;

    const mode = this.store.transformMode();
    if (mode === 'select') {
      this.transformControls.detach();
      this.transformHelper.visible = false;
      if (this.orbit) this.orbit.enabled = true;
      return;
    }

    const active = this.store.activeObject();
    if (!active || !active.visible || active.locked) {
      this.transformControls.detach();
      this.transformHelper.visible = false;
      if (this.orbit) this.orbit.enabled = true;
      return;
    }

    if (this.store.editorMode() === 'object') {
      const rec = this.meshRecords.get(active.id);
      if (!rec) {
        this.transformControls.detach();
        this.transformHelper.visible = false;
        return;
      }
      this.transformControls.attach(rec.mesh);
      this.transformHelper.visible = true;
      return;
    }

    const subIndices = this.store.selectedSubIndices();
    const centroid = computeSelectionCentroid(
      active.mesh,
      this.store.editSelectionMode(),
      subIndices,
    );
    if (!centroid) {
      this.transformControls.detach();
      this.transformHelper.visible = false;
      return;
    }

    const rec = this.meshRecords.get(active.id);
    if (!rec) return;
    rec.mesh.updateMatrixWorld(true);
    centroid.applyMatrix4(rec.mesh.matrixWorld);

    this.editPivot.position.copy(centroid);
    this.editPivot.rotation.set(0, 0, 0);
    this.editPivot.scale.set(1, 1, 1);
    this.editPivot.updateMatrixWorld(true);
    this.transformControls.attach(this.editPivot);
    this.transformHelper.visible = true;
  }

  private onGizmoDragStart(): void {
    const active = this.store.activeObject();
    if (!active || active.locked) return;

    if (this.store.editorMode() === 'object') {
      this.store.recordUndo(`Transform ${active.name}`);
      this.scaleDragStart.set(active.scale[0], active.scale[1], active.scale[2]);
      return;
    }

    this.store.recordUndo(`Move ${this.store.editSelectionMode()}s`);
    this.subDragStartVerts = active.mesh.vertices.slice();
    this.subDragAffectedIndices = getSelectedVertexIndices(
      active.mesh,
      this.store.editSelectionMode(),
      this.store.selectedSubIndices(),
    );
    this.editPivot.updateMatrixWorld(true);
    this.subDragStartPivotMat.copy(this.editPivot.matrixWorld);
    const rec = this.meshRecords.get(active.id);
    if (rec) {
      rec.mesh.updateMatrixWorld(true);
      this.subDragObjWorldMat.copy(rec.mesh.matrixWorld);
      this.subDragObjInvWorldMat.copy(rec.mesh.matrixWorld).invert();
    }
  }

  private onGizmoObjectChange(): void {
    const active = this.store.activeObject();
    if (!active || active.locked) return;

    if (this.store.editorMode() === 'object') {
      const rec = this.meshRecords.get(active.id);
      if (!rec) return;
      if (this.store.transformMode() === 'scale' && this.store.uniformScale()) {
        const rx = rec.mesh.scale.x / (this.scaleDragStart.x || 1);
        const ry = rec.mesh.scale.y / (this.scaleDragStart.y || 1);
        const rz = rec.mesh.scale.z / (this.scaleDragStart.z || 1);
        const dx = Math.abs(rx - 1);
        const dy = Math.abs(ry - 1);
        const dz = Math.abs(rz - 1);
        const factor = dx >= dy && dx >= dz ? rx : dy >= dz ? ry : rz;
        const clamped = Math.max(0.02, factor);
        rec.mesh.scale.set(
          this.scaleDragStart.x * clamped,
          this.scaleDragStart.y * clamped,
          this.scaleDragStart.z * clamped,
        );
      }
      this.store.updateTransform(
        active.id,
        {
          position: [
            Number(rec.mesh.position.x.toFixed(4)),
            Number(rec.mesh.position.y.toFixed(4)),
            Number(rec.mesh.position.z.toFixed(4)),
          ],
          rotation: [
            Number(rec.mesh.rotation.x.toFixed(4)),
            Number(rec.mesh.rotation.y.toFixed(4)),
            Number(rec.mesh.rotation.z.toFixed(4)),
          ],
          scale: [
            Math.max(0.01, Number(rec.mesh.scale.x.toFixed(4))),
            Math.max(0.01, Number(rec.mesh.scale.y.toFixed(4))),
            Math.max(0.01, Number(rec.mesh.scale.z.toFixed(4))),
          ],
        },
        false,
      );
      return;
    }

    if (!this.subDragStartVerts || this.subDragAffectedIndices.length === 0) return;
    this.editPivot.updateMatrixWorld(true);
    _mat4A.copy(this.subDragStartPivotMat).invert();
    _mat4B.copy(this.editPivot.matrixWorld).multiply(_mat4A);

    const nextVerts = this.subDragStartVerts.slice();
    for (const vi of this.subDragAffectedIndices) {
      _vec3A.set(
        this.subDragStartVerts[vi * 3],
        this.subDragStartVerts[vi * 3 + 1],
        this.subDragStartVerts[vi * 3 + 2],
      );
      _vec3A.applyMatrix4(this.subDragObjWorldMat);
      _vec3A.applyMatrix4(_mat4B);
      _vec3A.applyMatrix4(this.subDragObjInvWorldMat);
      nextVerts[vi * 3] = _vec3A.x;
      nextVerts[vi * 3 + 1] = _vec3A.y;
      nextVerts[vi * 3 + 2] = _vec3A.z;
    }
    this.store.updateActiveMeshVertices(nextVerts);
  }

  private onGizmoDragEnd(): void {
    this.subDragStartVerts = null;
    this.subDragAffectedIndices = [];
    this.syncTransformGizmo();
    this.requestRender();
  }

  /**
   * Capture-phase pointer guard: whenever the pointer hovers or presses on a
   * TransformControls axis handle, immediately freeze OrbitControls so the camera
   * NEVER follows or orbits while using the Move/Rotate/Scale tool.
   */
  private readonly onPointerMoveCapture = (): void => {
    if (!this.orbit || !this.transformControls) return;
    if (this.isDraggingGizmo || this.isBoxSelecting) {
      this.orbit.enabled = false;
      return;
    }
    const onAxis = this.transformControls.axis !== null && this.transformHelper?.visible === true;
    this.orbit.enabled = !onAxis;
  };

  private readonly onPointerDownCapture = (event: PointerEvent): void => {
    if (event.button !== 0) {
      // Allow middle/right button orbit/pan anytime when not actively dragging gizmo or box selecting
      if (this.orbit && !this.isDraggingGizmo && !this.isBoxSelecting) this.orbit.enabled = true;
      return;
    }
    this.pointerDownPos = { x: event.clientX, y: event.clientY };
    const onAxis =
      this.transformControls !== null &&
      this.transformHelper?.visible === true &&
      this.transformControls.axis !== null;

    const wantsBoxSelect =
      !onAxis && (event.ctrlKey || event.metaKey || this.store.boxSelectMode());

    if (wantsBoxSelect && this.renderer) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.camTransition = null;
      if (this.orbit) this.orbit.enabled = false;
      const rect = this.renderer.domElement.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
      this.isBoxSelecting = true;
      this.boxStartLocal = { x, y };
      this.boxAdditive = event.shiftKey;
      this.boxSelectRect.set({ left: x, top: y, width: 0, height: 0, additive: event.shiftKey });
      window.addEventListener('pointermove', this.onBoxPointerMove);
      window.addEventListener('pointerup', this.onBoxPointerUp);
      window.addEventListener('pointercancel', this.onBoxPointerUp);
      return;
    }

    this.pointerStartedOnGizmo = onAxis;
    if (onAxis && this.orbit) {
      this.camTransition = null;
      this.orbit.enabled = false;
    }
  };

  private readonly onBoxPointerMove = (event: PointerEvent): void => {
    if (!this.isBoxSelecting || !this.renderer) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
    const left = Math.min(this.boxStartLocal.x, x);
    const top = Math.min(this.boxStartLocal.y, y);
    const width = Math.abs(x - this.boxStartLocal.x);
    const height = Math.abs(y - this.boxStartLocal.y);
    this.boxAdditive = event.shiftKey || this.boxAdditive;
    this.boxSelectRect.set({ left, top, width, height, additive: event.shiftKey });
  };

  private readonly onBoxPointerUp = (event: PointerEvent): void => {
    if (!this.isBoxSelecting) return;
    window.removeEventListener('pointermove', this.onBoxPointerMove);
    window.removeEventListener('pointerup', this.onBoxPointerUp);
    window.removeEventListener('pointercancel', this.onBoxPointerUp);

    const box = this.boxSelectRect();
    const additive = event.shiftKey || this.boxAdditive;
    this.isBoxSelecting = false;
    this.boxAdditive = false;
    this.boxSelectRect.set(null);

    if (this.store.boxSelectMode()) {
      this.store.boxSelectMode.set(false);
    }
    if (this.orbit && !this.isDraggingGizmo) {
      this.orbit.enabled = this.transformControls?.axis === null;
    }

    if (box && (box.width >= 4 || box.height >= 4)) {
      this.commitBoxSelection(
        box.left,
        box.top,
        box.left + box.width,
        box.top + box.height,
        additive,
      );
    }
  };

  private commitBoxSelection(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    additive: boolean,
  ): void {
    if (!this.renderer || !this.activeCamera) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (this.store.editorMode() === 'object') {
      const hitIds: string[] = [];
      const corner = new THREE.Vector3();
      for (const obj of this.store.objects()) {
        if (!obj.visible || obj.locked) continue;
        const rec = this.meshRecords.get(obj.id);
        if (!rec || !rec.mesh.visible) continue;
        rec.mesh.updateMatrixWorld(true);
        const geom = rec.mesh.geometry;
        if (!geom.boundingBox) geom.computeBoundingBox();
        const bb = geom.boundingBox;
        if (!bb) continue;

        let sMinX = Number.POSITIVE_INFINITY;
        let sMinY = Number.POSITIVE_INFINITY;
        let sMaxX = Number.NEGATIVE_INFINITY;
        let sMaxY = Number.NEGATIVE_INFINITY;
        let anyInFront = false;

        for (let ix = 0; ix < 2; ix++) {
          for (let iy = 0; iy < 2; iy++) {
            for (let iz = 0; iz < 2; iz++) {
              corner
                .set(
                  ix === 0 ? bb.min.x : bb.max.x,
                  iy === 0 ? bb.min.y : bb.max.y,
                  iz === 0 ? bb.min.z : bb.max.z,
                )
                .applyMatrix4(rec.mesh.matrixWorld)
                .project(this.activeCamera);
              if (corner.z >= -1 && corner.z <= 1) anyInFront = true;
              const sx = ((corner.x + 1) / 2) * rect.width;
              const sy = ((-corner.y + 1) / 2) * rect.height;
              if (sx < sMinX) sMinX = sx;
              if (sx > sMaxX) sMaxX = sx;
              if (sy < sMinY) sMinY = sy;
              if (sy > sMaxY) sMaxY = sy;
            }
          }
        }
        if (anyInFront && sMaxX >= minX && sMinX <= maxX && sMaxY >= minY && sMinY <= maxY) {
          hitIds.push(obj.id);
        }
      }
      this.store.selectObjectsBox(hitIds, additive);
      return;
    }

    // Edit Mode area select (vertex / edge / face)
    const active = this.store.activeObject();
    if (!active) return;
    const rec = this.meshRecords.get(active.id);
    if (!rec) return;
    rec.mesh.updateMatrixWorld(true);

    const mesh = active.mesh;
    const v = mesh.vertices;
    const vertCount = Math.floor(v.length / 3);
    const mode = this.store.editSelectionMode();
    const xRay = this.store.editXRay();
    const isOrtho = this.activeCamera instanceof THREE.OrthographicCamera;
    const camPos = this.activeCamera.position;
    const orthoToCam = new THREE.Vector3(0, 0, 1).applyQuaternion(this.activeCamera.quaternion);
    const matW = rec.mesh.matrixWorld;

    // Precompute front-facing flags when X-Ray is OFF so back-side elements stay untouched
    let vertFront: Uint8Array | null = null;
    if (!xRay && (mode === 'vertex' || mode === 'edge')) {
      vertFront = new Uint8Array(vertCount);
      const ab = new THREE.Vector3();
      const ac = new THREE.Vector3();
      const n = new THREE.Vector3();
      const toCam = new THREE.Vector3();
      for (const [a, b, c] of mesh.faces) {
        _vec3A.set(v[a * 3], v[a * 3 + 1], v[a * 3 + 2]).applyMatrix4(matW);
        _vec3B.set(v[b * 3], v[b * 3 + 1], v[b * 3 + 2]).applyMatrix4(matW);
        _vec3C.set(v[c * 3], v[c * 3 + 1], v[c * 3 + 2]).applyMatrix4(matW);
        ab.subVectors(_vec3B, _vec3A);
        ac.subVectors(_vec3C, _vec3A);
        n.crossVectors(ab, ac);
        if (isOrtho) {
          if (n.dot(orthoToCam) >= -1e-4) {
            vertFront[a] = 1;
            vertFront[b] = 1;
            vertFront[c] = 1;
          }
        } else {
          toCam
            .set(
              camPos.x - (_vec3A.x + _vec3B.x + _vec3C.x) / 3,
              camPos.y - (_vec3A.y + _vec3B.y + _vec3C.y) / 3,
              camPos.z - (_vec3A.z + _vec3B.z + _vec3C.z) / 3,
            );
          if (n.dot(toCam) >= -1e-4) {
            vertFront[a] = 1;
            vertFront[b] = 1;
            vertFront[c] = 1;
          }
        }
      }
    }

    // Project all vertices once into Float32Array for fast vertex/edge/face checks
    const projX = new Float32Array(vertCount);
    const projY = new Float32Array(vertCount);
    const inClip = new Uint8Array(vertCount);
    for (let i = 0; i < vertCount; i++) {
      _vec3A.set(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]).applyMatrix4(matW).project(this.activeCamera);
      projX[i] = ((_vec3A.x + 1) / 2) * rect.width;
      projY[i] = ((-_vec3A.y + 1) / 2) * rect.height;
      inClip[i] = _vec3A.z >= -1 && _vec3A.z <= 1 ? 1 : 0;
    }

    const inside = (x: number, y: number): boolean =>
      x >= minX && x <= maxX && y >= minY && y <= maxY;

    if (mode === 'vertex') {
      const selected: number[] = [];
      for (let i = 0; i < vertCount; i++) {
        if (!inClip[i]) continue;
        if (vertFront && !vertFront[i]) continue;
        if (inside(projX[i], projY[i])) selected.push(i);
      }
      this.store.selectSubElementsBox(selected, additive);
      return;
    }

    if (mode === 'edge') {
      const edges = extractUniqueEdges(mesh);
      const selected: number[] = [];
      for (let i = 0; i < edges.length; i++) {
        const { a, b } = edges[i];
        if (!inClip[a] && !inClip[b]) continue;
        if (vertFront && !vertFront[a] && !vertFront[b]) continue;
        if (this.segmentIntersectsRect(projX[a], projY[a], projX[b], projY[b], minX, minY, maxX, maxY)) {
          selected.push(i);
        }
      }
      this.store.selectSubElementsBox(selected, additive);
      return;
    }

    // Face selection
    const selected: number[] = [];
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const n = new THREE.Vector3();
    const toCam = new THREE.Vector3();
    for (let fi = 0; fi < mesh.faces.length; fi++) {
      const [a, b, c] = mesh.faces[fi];
      if (!inClip[a] && !inClip[b] && !inClip[c]) continue;
      if (!xRay) {
        _vec3A.set(v[a * 3], v[a * 3 + 1], v[a * 3 + 2]).applyMatrix4(matW);
        _vec3B.set(v[b * 3], v[b * 3 + 1], v[b * 3 + 2]).applyMatrix4(matW);
        _vec3C.set(v[c * 3], v[c * 3 + 1], v[c * 3 + 2]).applyMatrix4(matW);
        ab.subVectors(_vec3B, _vec3A);
        ac.subVectors(_vec3C, _vec3A);
        n.crossVectors(ab, ac);
        if (isOrtho) {
          if (n.dot(orthoToCam) < -1e-4) continue;
        } else {
          toCam.set(
            camPos.x - (_vec3A.x + _vec3B.x + _vec3C.x) / 3,
            camPos.y - (_vec3A.y + _vec3B.y + _vec3C.y) / 3,
            camPos.z - (_vec3A.z + _vec3B.z + _vec3C.z) / 3,
          );
          if (n.dot(toCam) < -1e-4) continue;
        }
      }
      const cx = (projX[a] + projX[b] + projX[c]) / 3;
      const cy = (projY[a] + projY[b] + projY[c]) / 3;
      if (
        inside(cx, cy) ||
        inside(projX[a], projY[a]) ||
        inside(projX[b], projY[b]) ||
        inside(projX[c], projY[c])
      ) {
        selected.push(fi);
      }
    }
    this.store.selectSubElementsBox(selected, additive);
  }

  private segmentIntersectsRect(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
  ): boolean {
    let t0 = 0;
    let t1 = 1;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const clip = (p: number, q: number): boolean => {
      if (Math.abs(p) < 1e-8) return q >= 0;
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
      return true;
    };
    return (
      clip(-dx, x0 - minX) &&
      clip(dx, maxX - x0) &&
      clip(-dy, y0 - minY) &&
      clip(dy, maxY - y0)
    );
  }

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.isBoxSelecting) return;
    const wasGizmo = this.pointerStartedOnGizmo || this.isDraggingGizmo;
    this.pointerStartedOnGizmo = false;
    if (this.orbit && !this.isDraggingGizmo) {
      this.orbit.enabled = this.transformControls?.axis === null;
    }

    if (event.button !== 0 || wasGizmo) return;
    const dx = event.clientX - this.pointerDownPos.x;
    const dy = event.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 5) return;

    if (this.store.editorMode() === 'edit') {
      this.pickEditSubElement(event);
    } else {
      this.pickSceneObject(event);
    }
  };

  private pickSceneObject(event: PointerEvent): void {
    if (!this.renderer || !this.activeCamera) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);

    const pickables: THREE.Object3D[] = [];
    for (const rec of this.meshRecords.values()) {
      if (rec.mesh.visible) pickables.push(rec.mesh);
    }
    const hits = this.raycaster.intersectObjects(pickables, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData['objectId'] as string | undefined;
      if (id) {
        this.store.selectObject(id, event.shiftKey);
        return;
      }
    }
    if (!event.shiftKey) {
      this.store.selectObject(null, false);
    }
  }

  private pickEditSubElement(event: PointerEvent): void {
    if (!this.renderer || !this.activeCamera) return;
    const active = this.store.activeObject();
    if (!active) return;
    const rec = this.meshRecords.get(active.id);
    if (!rec) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const clickY = event.clientY - rect.top;
    const mode = this.store.editSelectionMode();
    const xRay = this.store.editXRay();
    rec.mesh.updateMatrixWorld(true);

    this.pointerNdc.x = (clickX / rect.width) * 2 - 1;
    this.pointerNdc.y = -(clickY / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
    const hits = this.raycaster.intersectObject(rec.mesh, false);

    if (mode === 'face') {
      if (hits.length > 0 && hits[0].faceIndex !== undefined && hits[0].faceIndex !== null) {
        this.store.toggleSubSelection(hits[0].faceIndex, event.shiftKey);
      } else if (!event.shiftKey) {
        this.store.selectedSubIndices.set([]);
      }
      return;
    }

    // When X-Ray is off, prefer front-most depth near hit point so back-facing vertices aren't accidentally picked
    const maxHitDist =
      !xRay && hits.length > 0 ? hits[0].distance + 0.35 : Number.POSITIVE_INFINITY;
    const camPos = this.activeCamera.position;
    const v = active.mesh.vertices;

    if (mode === 'vertex') {
      const count = Math.floor(v.length / 3);
      let bestIdx = -1;
      let bestScore = Number.POSITIVE_INFINITY;
      for (let i = 0; i < count; i++) {
        _vec3A.set(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]).applyMatrix4(rec.mesh.matrixWorld);
        const worldDist = _vec3A.distanceTo(camPos);
        if (!xRay && worldDist > maxHitDist && hits.length > 0) continue;
        _vec3A.project(this.activeCamera);
        if (_vec3A.z < -1 || _vec3A.z > 1) continue;
        const sx = ((_vec3A.x + 1) / 2) * rect.width;
        const sy = ((-_vec3A.y + 1) / 2) * rect.height;
        const d = Math.hypot(sx - clickX, sy - clickY);
        if (d < 16) {
          const score = d + worldDist * 0.05;
          if (score < bestScore) {
            bestScore = score;
            bestIdx = i;
          }
        }
      }
      if (bestIdx >= 0) {
        this.store.toggleSubSelection(bestIdx, event.shiftKey);
      } else if (!event.shiftKey) {
        this.store.selectedSubIndices.set([]);
      }
      return;
    }

    const edges = extractUniqueEdges(active.mesh);
    let bestIdx = -1;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let i = 0; i < edges.length; i++) {
      const { a, b } = edges[i];
      _vec3A.set(v[a * 3], v[a * 3 + 1], v[a * 3 + 2]).applyMatrix4(rec.mesh.matrixWorld);
      _vec3B.set(v[b * 3], v[b * 3 + 1], v[b * 3 + 2]).applyMatrix4(rec.mesh.matrixWorld);
      const midDist = (_vec3A.distanceTo(camPos) + _vec3B.distanceTo(camPos)) * 0.5;
      if (!xRay && midDist > maxHitDist && hits.length > 0) continue;
      _vec3A.project(this.activeCamera);
      _vec3B.project(this.activeCamera);
      const ax = ((_vec3A.x + 1) / 2) * rect.width;
      const ay = ((-_vec3A.y + 1) / 2) * rect.height;
      const bx = ((_vec3B.x + 1) / 2) * rect.width;
      const by = ((-_vec3B.y + 1) / 2) * rect.height;
      const d = this.pointToSegmentDist(clickX, clickY, ax, ay, bx, by);
      if (d < 13) {
        const score = d + midDist * 0.05;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
    }
    if (bestIdx >= 0) {
      this.store.toggleSubSelection(bestIdx, event.shiftKey);
    } else if (!event.shiftKey) {
      this.store.selectedSubIndices.set([]);
    }
  }

  private pointToSegmentDist(
    px: number,
    py: number,
    ax: number,
    ay: number,
    bx: number,
    by: number,
  ): number {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
    return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
  }

  private updateAxisGizmo(): void {
    if (!this.activeCamera) return;
    _quatA.copy(this.activeCamera.quaternion).invert();
    const radius = 24;
    const defs: {
      label: string;
      preset: CameraPreset;
      dir: [number, number, number];
      color: string;
      positive: boolean;
    }[] = [
      { label: 'X', preset: 'right', dir: [1, 0, 0], color: '#d9534f', positive: true },
      { label: '-X', preset: 'left', dir: [-1, 0, 0], color: '#d9534f', positive: false },
      { label: 'Y', preset: 'top', dir: [0, 1, 0], color: '#52b870', positive: true },
      { label: '-Y', preset: 'bottom', dir: [0, -1, 0], color: '#52b870', positive: false },
      { label: 'Z', preset: 'front', dir: [0, 0, 1], color: '#4f7cff', positive: true },
      { label: '-Z', preset: 'back', dir: [0, 0, -1], color: '#4f7cff', positive: false },
    ];

    const dots: GizmoAxisDot[] = defs.map((d) => {
      _vec3C.set(d.dir[0], d.dir[1], d.dir[2]).applyQuaternion(_quatA);
      return {
        label: d.label,
        preset: d.preset,
        color: d.color,
        x: Number((_vec3C.x * radius).toFixed(1)),
        y: Number((-_vec3C.y * radius).toFixed(1)),
        z: _vec3C.z,
        positive: d.positive,
      };
    });
    dots.sort((a, b) => a.z - b.z);
    this.gizmoAxes.set(dots);
  }

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextError.set('WebGL context was lost. Attempting recovery...');
  };

  private readonly onContextRestored = (): void => {
    this.contextError.set(null);
    this.requestRender();
  };

  private afterDraw(cb: () => void): void {
    if (!this.renderer) {
      cb();
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private requestRender(): void {
    if (!this.renderer || !this.scene || !this.activeCamera) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      this.renderDirty = false;
      if (!this.renderer || !this.scene || !this.activeCamera || !this.orbit) {
        this.renderBusy = false;
        return;
      }

      let keepAnimating = false;
      if (this.camTransition && !this.isDraggingGizmo) {
        const now = performance.now();
        const dt = Math.min(0.05, (now - this.camTransition.lastTime) / 1000);
        this.camTransition.lastTime = now;
        const lambda = 11;
        this.activeCamera.position.x = THREE.MathUtils.damp(
          this.activeCamera.position.x,
          this.camTransition.targetPos.x,
          lambda,
          dt,
        );
        this.activeCamera.position.y = THREE.MathUtils.damp(
          this.activeCamera.position.y,
          this.camTransition.targetPos.y,
          lambda,
          dt,
        );
        this.activeCamera.position.z = THREE.MathUtils.damp(
          this.activeCamera.position.z,
          this.camTransition.targetPos.z,
          lambda,
          dt,
        );
        this.orbit.target.x = THREE.MathUtils.damp(
          this.orbit.target.x,
          this.camTransition.targetLook.x,
          lambda,
          dt,
        );
        this.orbit.target.y = THREE.MathUtils.damp(
          this.orbit.target.y,
          this.camTransition.targetLook.y,
          lambda,
          dt,
        );
        this.orbit.target.z = THREE.MathUtils.damp(
          this.orbit.target.z,
          this.camTransition.targetLook.z,
          lambda,
          dt,
        );
        if (
          this.activeCamera.position.distanceTo(this.camTransition.targetPos) < 0.015 &&
          this.orbit.target.distanceTo(this.camTransition.targetLook) < 0.015
        ) {
          this.activeCamera.position.copy(this.camTransition.targetPos);
          this.orbit.target.copy(this.camTransition.targetLook);
          this.camTransition = null;
        } else {
          keepAnimating = true;
        }
        this.updateAxisGizmo();
      }

      if (!this.isDraggingGizmo) {
        this.orbit.update();
      }
      this.renderer.render(this.scene, this.activeCamera);

      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty || keepAnimating) {
          this.requestRender();
        }
      };
      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }
}
