import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  PLATFORM_ID,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { SceneStore } from '../engine/scene-store';
import { SceneObjectData, UvProjectionType, ViewportQuality } from '../engine/types';

const MATERIAL_SWATCHES = [
  '#ffffff',
  '#9aa7bc',
  '#4f7cff',
  '#3fa986',
  '#d9823b',
  '#c94e5a',
  '#8c6fd1',
  '#2c323e',
];

@Component({
  selector: 'app-inspector',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <!-- Hidden texture file inputs -->
    <input #mapInput type="file" accept="image/*" class="hidden" (change)="onTextureSelected('map', $event)" />
    <input #normalInput type="file" accept="image/*" class="hidden" (change)="onTextureSelected('normalMap', $event)" />
    <input #roughInput type="file" accept="image/*" class="hidden" (change)="onTextureSelected('roughnessMap', $event)" />

    <aside
      class="w-[300px] shrink-0 bg-[#191c22] border-l border-[#2d323d] flex flex-col h-full overflow-hidden select-none"
      aria-label="Outliner and Properties Inspector"
    >
      <!-- TOP HALF: Scene Outliner -->
      <section class="flex flex-col min-h-[135px] max-h-[34%] border-b border-[#2d323d]">
        <div class="h-8 px-3 bg-[#1d2028] border-b border-[#262b35] flex items-center justify-between shrink-0">
          <div class="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#d2d7e2]">
            <mat-icon class="mf-icon-xs text-[#8c95a6]">account_tree</mat-icon>
            <span>Outliner</span>
          </div>
          <span class="text-[11px] font-mono tabular-nums text-[#7c8598]">
            {{ store.objects().length }}
          </span>
        </div>

        <div class="flex-1 overflow-y-auto py-1">
          @if (store.objects().length === 0) {
            <div class="px-3 py-6 text-center text-[11.5px] text-[#767f92]">
              Scene is empty. Press Shift+A or drop a 3D file.
            </div>
          } @else {
            @for (obj of store.objects(); track obj.id) {
              <div
                role="button"
                tabindex="0"
                (click)="onRowClick(obj.id, $event)"
                (keydown.enter)="store.selectObject(obj.id, false)"
                (dblclick)="startRename(obj)"
                [class.bg-[#2a344c]]="store.activeId() === obj.id"
                [class.bg-[#222838]]="store.activeId() !== obj.id && store.selectedIds().includes(obj.id)"
                [class.text-white]="store.selectedIds().includes(obj.id)"
                [class.text-[#c1c7d4]]="!store.selectedIds().includes(obj.id)"
                class="group h-7 px-2.5 flex items-center justify-between gap-1.5 text-[12px] hover:bg-[#242934] cursor-pointer transition-colors"
              >
                <div class="flex items-center gap-1.5 min-w-0 flex-1">
                  <mat-icon
                    class="mf-icon-xs shrink-0"
                    [class.text-[#6792ff]]="store.selectedIds().includes(obj.id)"
                    [class.text-[#6f788a]]="!store.selectedIds().includes(obj.id)"
                  >
                    {{ iconForPrimitive(obj.primitive) }}
                  </mat-icon>
                  @if (renamingId() === obj.id) {
                    <input
                      type="text"
                      [value]="renameDraft()"
                      (input)="onRenameInput($event)"
                      (blur)="commitRename(obj.id)"
                      (keydown.enter)="commitRename(obj.id)"
                      (keydown.escape)="cancelRename()"
                      (click)="$event.stopPropagation()"
                      class="w-full px-1 py-0.5 bg-[#12141a] border border-[#4f7cff] rounded text-[11.5px] text-white focus:outline-none"
                    />
                  } @else {
                    <span
                      class="truncate"
                      [class.opacity-45]="!obj.visible"
                      title="Double-click to rename"
                    >
                      {{ obj.name }}
                    </span>
                  }
                </div>

                <div class="flex items-center gap-0.5 shrink-0">
                  @if (obj.material.mapUrl) {
                    <mat-icon class="mf-icon-xs text-[#5dc47c] opacity-80" title="Has texture">image</mat-icon>
                  }
                  <button
                    type="button"
                    (click)="toggleVisible(obj.id, $event)"
                    [class.text-[#9aa3b4]]="obj.visible"
                    [class.text-[#51596a]]="!obj.visible"
                    class="p-0.5 rounded hover:bg-[#343b4b] hover:text-white cursor-pointer"
                    [title]="obj.visible ? 'Hide object' : 'Show object'"
                  >
                    <mat-icon class="mf-icon-xs">{{ obj.visible ? 'visibility' : 'visibility_off' }}</mat-icon>
                  </button>
                  <button
                    type="button"
                    (click)="toggleLock(obj.id, $event)"
                    [class.text-[#ff9b3d]]="obj.locked"
                    [class.text-[#5b6476]]="!obj.locked"
                    class="p-0.5 rounded hover:bg-[#343b4b] hover:text-white cursor-pointer"
                    [title]="obj.locked ? 'Unlock object' : 'Lock object'"
                  >
                    <mat-icon class="mf-icon-xs">{{ obj.locked ? 'lock' : 'lock_open' }}</mat-icon>
                  </button>
                  <button
                    type="button"
                    (click)="deleteObj(obj.id, $event)"
                    class="p-0.5 rounded text-[#626b7e] hover:bg-[#49292f] hover:text-[#f2a6ac] opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer transition-opacity"
                    title="Delete object"
                  >
                    <mat-icon class="mf-icon-xs">close</mat-icon>
                  </button>
                </div>
              </div>
            }
          }
        </div>
      </section>

      <!-- BOTTOM HALF: 4-Tab Properties Inspector (Transform / Shading / UV / Scene) -->
      <section class="flex-1 flex flex-col min-h-0">
        <div class="h-8 px-1 bg-[#1d2028] border-b border-[#262b35] flex items-center gap-0.5 shrink-0" role="tablist">
          <button
            type="button"
            role="tab"
            (click)="store.inspectorTab.set('transform')"
            [class.bg-[#2a303d]]="store.inspectorTab() === 'transform'"
            [class.text-white]="store.inspectorTab() === 'transform'"
            [class.text-[#8c95a6]]="store.inspectorTab() !== 'transform'"
            class="flex-1 py-1 rounded text-[10.5px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <mat-icon class="mf-icon-xs">tune</mat-icon>
            <span>Transform</span>
          </button>
          <button
            type="button"
            role="tab"
            (click)="store.inspectorTab.set('material')"
            [class.bg-[#2a303d]]="store.inspectorTab() === 'material'"
            [class.text-white]="store.inspectorTab() === 'material'"
            [class.text-[#8c95a6]]="store.inspectorTab() !== 'material'"
            class="flex-1 py-1 rounded text-[10.5px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <mat-icon class="mf-icon-xs">palette</mat-icon>
            <span>Shading</span>
          </button>
          <button
            type="button"
            role="tab"
            (click)="store.inspectorTab.set('uv')"
            [class.bg-[#2a303d]]="store.inspectorTab() === 'uv'"
            [class.text-white]="store.inspectorTab() === 'uv'"
            [class.text-[#8c95a6]]="store.inspectorTab() !== 'uv'"
            class="flex-1 py-1 rounded text-[10.5px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <mat-icon class="mf-icon-xs">grid_on</mat-icon>
            <span>UV</span>
          </button>
          <button
            type="button"
            role="tab"
            (click)="store.inspectorTab.set('scene')"
            [class.bg-[#2a303d]]="store.inspectorTab() === 'scene'"
            [class.text-white]="store.inspectorTab() === 'scene'"
            [class.text-[#8c95a6]]="store.inspectorTab() !== 'scene'"
            class="flex-1 py-1 rounded text-[10.5px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <mat-icon class="mf-icon-xs">speed</mat-icon>
            <span>Scene</span>
          </button>
        </div>

        <div class="flex-1 overflow-y-auto p-3 space-y-4">
          <!-- TRANSFORM TAB -->
          @if (store.inspectorTab() === 'transform') {
            @if (store.activeObject(); as obj) {
              <div class="space-y-1.5 pb-3 border-b border-[#262b35]">
                <label for="mf-obj-name" class="block text-[11px] text-[#8c95a6]">Object Name</label>
                <input
                  id="mf-obj-name"
                  type="text"
                  [value]="obj.name"
                  [disabled]="obj.locked"
                  (change)="onObjectNameChange(obj.id, $event)"
                  class="w-full px-2 py-1 bg-[#14161b] border border-[#2d3340] rounded text-[12px] text-[#e4e7ee] focus:outline-none focus:border-[#4f7cff] disabled:opacity-50"
                />
                @if (store.activeObjectStats(); as stats) {
                  <div class="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#858fa2] pt-0.5">
                    <span>{{ stats.vertices }} verts</span>
                    <span aria-hidden="true">·</span>
                    <span>{{ stats.edges }} edges</span>
                    <span aria-hidden="true">·</span>
                    <span>{{ stats.faces }} tris</span>
                  </div>
                }
              </div>

              <!-- Location -->
              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-[11px] text-[#8c95a6]">
                  <span>Location (m)</span>
                  <button
                    type="button"
                    (click)="store.resetTransform(obj.id)"
                    [disabled]="obj.locked"
                    class="text-[10.5px] text-[#7ea2ff] hover:underline disabled:opacity-40 cursor-pointer"
                  >
                    Reset all
                  </button>
                </div>
                <div class="grid grid-cols-3 gap-1.5">
                  <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden focus-within:border-[#d9534f]">
                    <span class="px-1.5 text-[10px] font-mono font-semibold text-[#e06c68]">X</span>
                    <input type="number" step="0.1" [disabled]="obj.locked" [value]="fmt(obj.position[0])" (change)="onPosChange(obj, 0, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11.5px] text-[#e4e7ee] text-right focus:outline-none disabled:opacity-40" />
                  </div>
                  <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden focus-within:border-[#52b870]">
                    <span class="px-1.5 text-[10px] font-mono font-semibold text-[#5dc47c]">Y</span>
                    <input type="number" step="0.1" [disabled]="obj.locked" [value]="fmt(obj.position[1])" (change)="onPosChange(obj, 1, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11.5px] text-[#e4e7ee] text-right focus:outline-none disabled:opacity-40" />
                  </div>
                  <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden focus-within:border-[#4f7cff]">
                    <span class="px-1.5 text-[10px] font-mono font-semibold text-[#6e95ff]">Z</span>
                    <input type="number" step="0.1" [disabled]="obj.locked" [value]="fmt(obj.position[2])" (change)="onPosChange(obj, 2, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11.5px] text-[#e4e7ee] text-right focus:outline-none disabled:opacity-40" />
                  </div>
                </div>
              </div>

              <!-- Rotation -->
              <div class="space-y-1.5">
                <span class="block text-[11px] text-[#8c95a6]">Rotation (deg)</span>
                <div class="grid grid-cols-3 gap-1.5">
                  <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden focus-within:border-[#d9534f]">
                    <span class="px-1.5 text-[10px] font-mono font-semibold text-[#e06c68]">X</span>
                    <input type="number" step="5" [disabled]="obj.locked" [value]="fmtDeg(obj.rotation[0])" (change)="onRotChange(obj, 0, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11.5px] text-[#e4e7ee] text-right focus:outline-none disabled:opacity-40" />
                  </div>
                  <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden focus-within:border-[#52b870]">
                    <span class="px-1.5 text-[10px] font-mono font-semibold text-[#5dc47c]">Y</span>
                    <input type="number" step="5" [disabled]="obj.locked" [value]="fmtDeg(obj.rotation[1])" (change)="onRotChange(obj, 1, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11.5px] text-[#e4e7ee] text-right focus:outline-none disabled:opacity-40" />
                  </div>
                  <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden focus-within:border-[#4f7cff]">
                    <span class="px-1.5 text-[10px] font-mono font-semibold text-[#6e95ff]">Z</span>
                    <input type="number" step="5" [disabled]="obj.locked" [value]="fmtDeg(obj.rotation[2])" (change)="onRotChange(obj, 2, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11.5px] text-[#e4e7ee] text-right focus:outline-none disabled:opacity-40" />
                  </div>
                </div>
              </div>

              <!-- Scale -->
              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-[11px] text-[#8c95a6]">
                  <span>Scale</span>
                  <button
                    type="button"
                    (click)="store.uniformScale.set(!store.uniformScale())"
                    [class.text-[#7aa2ff]]="store.uniformScale()"
                    [class.text-[#6e7789]]="!store.uniformScale()"
                    class="flex items-center gap-1 text-[10.5px] hover:text-white cursor-pointer"
                  >
                    <mat-icon class="mf-icon-xs">{{ store.uniformScale() ? 'link' : 'link_off' }}</mat-icon>
                    <span>Uniform</span>
                  </button>
                </div>
                <div class="grid grid-cols-3 gap-1.5">
                  <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden focus-within:border-[#d9534f]">
                    <span class="px-1.5 text-[10px] font-mono font-semibold text-[#e06c68]">X</span>
                    <input type="number" step="0.1" min="0.01" [disabled]="obj.locked" [value]="fmt(obj.scale[0])" (change)="onScaleChange(obj, 0, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11.5px] text-[#e4e7ee] text-right focus:outline-none disabled:opacity-40" />
                  </div>
                  <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden focus-within:border-[#52b870]">
                    <span class="px-1.5 text-[10px] font-mono font-semibold text-[#5dc47c]">Y</span>
                    <input type="number" step="0.1" min="0.01" [disabled]="obj.locked" [value]="fmt(obj.scale[1])" (change)="onScaleChange(obj, 1, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11.5px] text-[#e4e7ee] text-right focus:outline-none disabled:opacity-40" />
                  </div>
                  <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden focus-within:border-[#4f7cff]">
                    <span class="px-1.5 text-[10px] font-mono font-semibold text-[#6e95ff]">Z</span>
                    <input type="number" step="0.1" min="0.01" [disabled]="obj.locked" [value]="fmt(obj.scale[2])" (change)="onScaleChange(obj, 2, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11.5px] text-[#e4e7ee] text-right focus:outline-none disabled:opacity-40" />
                  </div>
                </div>
              </div>

              @if (obj.locked) {
                <p class="text-[11px] text-[#ff9b3d] flex items-center gap-1.5 pt-1">
                  <mat-icon class="mf-icon-xs">lock</mat-icon>
                  <span>Object is locked in the Outliner.</span>
                </p>
              }
            } @else {
              <div class="py-10 text-center text-[11.5px] text-[#767f92]">
                Select an object to edit its transform.
              </div>
            }
          }

          <!-- SHADING & MATERIAL TAB -->
          @if (store.inspectorTab() === 'material') {
            @if (store.activeObject(); as obj) {
              <div class="space-y-3.5">
                <!-- Surface Shading Mode -->
                <div class="space-y-1.5 pb-2.5 border-b border-[#262b35]">
                  <span class="block text-[11px] text-[#8c95a6]">Surface Normals</span>
                  <div class="grid grid-cols-2 gap-1 bg-[#14161b] p-0.5 border border-[#2c3240] rounded">
                    <button
                      type="button"
                      (click)="store.updateMaterial(obj.id, { flatShading: true }, true)"
                      [class.bg-[#4f7cff]]="isFlat(obj)"
                      [class.text-white]="isFlat(obj)"
                      [class.text-[#8c95a6]]="!isFlat(obj)"
                      class="py-1 rounded-sm text-[11px] font-medium cursor-pointer"
                    >
                      Flat Shade
                    </button>
                    <button
                      type="button"
                      (click)="store.updateMaterial(obj.id, { flatShading: false }, true)"
                      [class.bg-[#4f7cff]]="!isFlat(obj)"
                      [class.text-white]="!isFlat(obj)"
                      [class.text-[#8c95a6]]="isFlat(obj)"
                      class="py-1 rounded-sm text-[11px] font-medium cursor-pointer"
                    >
                      Smooth Shade
                    </button>
                  </div>
                  <label class="flex items-center justify-between text-[11.5px] text-[#c5ccd8] pt-1 cursor-pointer">
                    <span>Double-sided faces</span>
                    <input
                      type="checkbox"
                      [checked]="obj.material.doubleSided !== false"
                      (change)="store.updateMaterial(obj.id, { doubleSided: obj.material.doubleSided === false }, true)"
                      class="accent-[#4f7cff] cursor-pointer"
                    />
                  </label>
                </div>

                <!-- Base Color -->
                <div class="space-y-1.5">
                  <label for="mf-base-color" class="block text-[11px] text-[#8c95a6]">Base Color</label>
                  <div class="flex items-center gap-2">
                    <input
                      id="mf-base-color"
                      type="color"
                      [value]="obj.material.color"
                      (input)="onColorInput(obj.id, $event)"
                      (change)="onColorCommit(obj.id, $event)"
                      class="w-9 h-7 p-0 bg-transparent border border-[#323846] rounded cursor-pointer"
                    />
                    <input
                      type="text"
                      [value]="obj.material.color.toUpperCase()"
                      (change)="onHexChange(obj.id, $event)"
                      class="flex-1 px-2 py-1 bg-[#14161b] border border-[#2c3240] rounded font-mono text-[11.5px] text-[#e4e7ee] focus:outline-none focus:border-[#4f7cff]"
                    />
                  </div>
                  <div class="grid grid-cols-8 gap-1 pt-0.5">
                    @for (hex of swatches; track hex) {
                      <button
                        type="button"
                        (click)="applySwatch(obj.id, hex)"
                        [style.background-color]="hex"
                        [class.ring-2]="obj.material.color.toLowerCase() === hex"
                        class="h-5 rounded-sm border border-black/30 ring-[#ffffff] cursor-pointer transition-transform hover:scale-105"
                        [title]="hex"
                      ></button>
                    }
                  </div>
                </div>

                <!-- Texture Slots -->
                <div class="space-y-2 pt-2 border-t border-[#262b35]">
                  <span class="block text-[11px] text-[#8c95a6]">Texture Maps</span>

                  <!-- Albedo Map -->
                  <div class="flex items-center gap-1.5 bg-[#14161b] border border-[#2b303c] rounded p-1.5">
                    @if (obj.material.mapUrl) {
                      <img [src]="obj.material.mapUrl" alt="Albedo preview" class="w-7 h-7 rounded object-cover border border-[#323846] shrink-0" />
                    } @else {
                      <div class="w-7 h-7 rounded bg-[#22262f] border border-[#2e3440] flex items-center justify-center shrink-0">
                        <mat-icon class="mf-icon-xs text-[#697284]">image</mat-icon>
                      </div>
                    }
                    <div class="min-w-0 flex-1">
                      <div class="text-[10.5px] font-medium text-[#d2d7e2] truncate">Albedo / Color</div>
                      <div class="text-[9.5px] text-[#7c8598] truncate">{{ obj.material.mapName || 'None loaded' }}</div>
                    </div>
                    <button type="button" (click)="triggerTex('map')" class="px-2 py-1 bg-[#252a35] hover:bg-[#313847] rounded text-[10px] text-[#e4e7ee] cursor-pointer">Load</button>
                    @if (obj.material.mapUrl) {
                      <button type="button" (click)="store.clearTextureSlot(obj.id, 'map')" class="p-0.5 text-[#8c95a6] hover:text-[#f0a8ad] cursor-pointer" title="Clear map">
                        <mat-icon class="mf-icon-xs">close</mat-icon>
                      </button>
                    }
                  </div>

                  <!-- Normal Map -->
                  <div class="flex items-center gap-1.5 bg-[#14161b] border border-[#2b303c] rounded p-1.5">
                    @if (obj.material.normalMapUrl) {
                      <img [src]="obj.material.normalMapUrl" alt="Normal preview" class="w-7 h-7 rounded object-cover border border-[#323846] shrink-0" />
                    } @else {
                      <div class="w-7 h-7 rounded bg-[#22262f] border border-[#2e3440] flex items-center justify-center shrink-0">
                        <mat-icon class="mf-icon-xs text-[#697284]">waves</mat-icon>
                      </div>
                    }
                    <div class="min-w-0 flex-1">
                      <div class="text-[10.5px] font-medium text-[#d2d7e2] truncate">Normal Map</div>
                      <div class="text-[9.5px] text-[#7c8598] truncate">{{ obj.material.normalMapName || 'None loaded' }}</div>
                    </div>
                    <button type="button" (click)="triggerTex('normalMap')" class="px-2 py-1 bg-[#252a35] hover:bg-[#313847] rounded text-[10px] text-[#e4e7ee] cursor-pointer">Load</button>
                    @if (obj.material.normalMapUrl) {
                      <button type="button" (click)="store.clearTextureSlot(obj.id, 'normalMap')" class="p-0.5 text-[#8c95a6] hover:text-[#f0a8ad] cursor-pointer" title="Clear normal map">
                        <mat-icon class="mf-icon-xs">close</mat-icon>
                      </button>
                    }
                  </div>

                  @if (obj.material.normalMapUrl) {
                    <div class="space-y-0.5 px-0.5">
                      <div class="flex justify-between text-[10px] text-[#8c95a6]">
                        <span>Normal Strength</span>
                        <span class="font-mono tabular-nums">{{ fmt(obj.material.normalScale ?? 1) }}</span>
                      </div>
                      <input type="range" min="0" max="2.5" step="0.05" [value]="obj.material.normalScale ?? 1" (input)="onMatSlider(obj.id, 'normalScale', $event)" class="w-full mf-slider" />
                    </div>
                  }

                  <!-- Roughness Map -->
                  <div class="flex items-center gap-1.5 bg-[#14161b] border border-[#2b303c] rounded p-1.5">
                    @if (obj.material.roughnessMapUrl) {
                      <img [src]="obj.material.roughnessMapUrl" alt="Roughness preview" class="w-7 h-7 rounded object-cover border border-[#323846] shrink-0" />
                    } @else {
                      <div class="w-7 h-7 rounded bg-[#22262f] border border-[#2e3440] flex items-center justify-center shrink-0">
                        <mat-icon class="mf-icon-xs text-[#697284]">grain</mat-icon>
                      </div>
                    }
                    <div class="min-w-0 flex-1">
                      <div class="text-[10.5px] font-medium text-[#d2d7e2] truncate">Roughness Map</div>
                      <div class="text-[9.5px] text-[#7c8598] truncate">{{ obj.material.roughnessMapName || 'None loaded' }}</div>
                    </div>
                    <button type="button" (click)="triggerTex('roughnessMap')" class="px-2 py-1 bg-[#252a35] hover:bg-[#313847] rounded text-[10px] text-[#e4e7ee] cursor-pointer">Load</button>
                    @if (obj.material.roughnessMapUrl) {
                      <button type="button" (click)="store.clearTextureSlot(obj.id, 'roughnessMap')" class="p-0.5 text-[#8c95a6] hover:text-[#f0a8ad] cursor-pointer" title="Clear roughness map">
                        <mat-icon class="mf-icon-xs">close</mat-icon>
                      </button>
                    }
                  </div>
                </div>

                <!-- PBR Sliders -->
                <div class="space-y-2.5 pt-2 border-t border-[#262b35]">
                  <div class="space-y-1">
                    <div class="flex items-center justify-between text-[11px]">
                      <span class="text-[#8c95a6]">Roughness</span>
                      <span class="font-mono tabular-nums text-[#d2d7e2]">{{ fmt(obj.material.roughness) }}</span>
                    </div>
                    <input type="range" min="0" max="1" step="0.01" [value]="obj.material.roughness" (input)="onMatSlider(obj.id, 'roughness', $event)" class="w-full mf-slider" />
                  </div>

                  <div class="space-y-1">
                    <div class="flex items-center justify-between text-[11px]">
                      <span class="text-[#8c95a6]">Metallic</span>
                      <span class="font-mono tabular-nums text-[#d2d7e2]">{{ fmt(obj.material.metalness) }}</span>
                    </div>
                    <input type="range" min="0" max="1" step="0.01" [value]="obj.material.metalness" (input)="onMatSlider(obj.id, 'metalness', $event)" class="w-full mf-slider" />
                  </div>

                  <div class="space-y-1">
                    <div class="flex items-center justify-between text-[11px]">
                      <span class="text-[#8c95a6]">Opacity</span>
                      <span class="font-mono tabular-nums text-[#d2d7e2]">{{ fmt(obj.material.opacity) }}</span>
                    </div>
                    <input type="range" min="0.05" max="1" step="0.01" [value]="obj.material.opacity" (input)="onMatSlider(obj.id, 'opacity', $event)" class="w-full mf-slider" />
                  </div>

                  <!-- Emissive -->
                  <div class="space-y-1">
                    <div class="flex items-center justify-between text-[11px]">
                      <span class="text-[#8c95a6]">Emission</span>
                      <span class="font-mono tabular-nums text-[#d2d7e2]">{{ fmt(obj.material.emissiveIntensity ?? 0) }}</span>
                    </div>
                    <div class="flex items-center gap-2">
                      <input
                        type="color"
                        [value]="obj.material.emissive || '#000000'"
                        (input)="onEmissiveColor(obj.id, $event)"
                        class="w-7 h-5 p-0 bg-transparent border border-[#323846] rounded cursor-pointer shrink-0"
                        aria-label="Emission color"
                      />
                      <input type="range" min="0" max="2" step="0.05" [value]="obj.material.emissiveIntensity ?? 0" (input)="onMatSlider(obj.id, 'emissiveIntensity', $event)" class="flex-1 mf-slider" />
                    </div>
                  </div>
                </div>

                <!-- Quick Presets -->
                <div class="pt-2 border-t border-[#262b35] space-y-1.5">
                  <span class="block text-[11px] text-[#8c95a6]">Surface Presets</span>
                  <div class="grid grid-cols-2 gap-1.5">
                    <button type="button" (click)="applyPreset(obj.id, 0.78, 0.0, 1)" class="px-2 py-1 bg-[#22262f] hover:bg-[#2c3240] border border-[#2e3440] rounded text-[10.5px] text-[#cfd5e1] cursor-pointer">Matte Clay</button>
                    <button type="button" (click)="applyPreset(obj.id, 0.2, 0.92, 1)" class="px-2 py-1 bg-[#22262f] hover:bg-[#2c3240] border border-[#2e3440] rounded text-[10.5px] text-[#cfd5e1] cursor-pointer">Car Chrome</button>
                    <button type="button" (click)="applyPreset(obj.id, 0.14, 0.35, 1)" class="px-2 py-1 bg-[#22262f] hover:bg-[#2c3240] border border-[#2e3440] rounded text-[10.5px] text-[#cfd5e1] cursor-pointer">Gloss Paint</button>
                    <button type="button" (click)="applyPreset(obj.id, 0.08, 0.12, 0.38)" class="px-2 py-1 bg-[#22262f] hover:bg-[#2c3240] border border-[#2e3440] rounded text-[10.5px] text-[#cfd5e1] cursor-pointer">Tinted Glass</button>
                  </div>
                </div>
              </div>
            } @else {
              <div class="py-10 text-center text-[11.5px] text-[#767f92]">
                Select an object to edit shading &amp; textures.
              </div>
            }
          }

          <!-- DEDICATED UV EDITOR TAB -->
          @if (store.inspectorTab() === 'uv') {
            @if (store.activeObject(); as obj) {
              <div class="space-y-3.5">
                <!-- Live 2D UV Layout Preview Canvas -->
                <div class="space-y-1.5">
                  <div class="flex items-center justify-between text-[11px]">
                    <span class="text-[#8c95a6]">2D UV Layout (0–1)</span>
                    <span class="font-mono text-[10px] text-[#7c8598]">
                      {{ obj.mesh.faces.length }} tris
                    </span>
                  </div>
                  <div class="relative w-full aspect-square bg-[#12141a] border border-[#2e3442] rounded overflow-hidden">
                    <canvas #uvCanvas width="260" height="260" class="w-full h-full block"></canvas>
                  </div>
                  <div class="flex items-center justify-between gap-2 pt-0.5">
                    <label class="flex items-center gap-1.5 text-[11px] text-[#c5ccd8] cursor-pointer">
                      <input
                        type="checkbox"
                        [checked]="!!obj.material.showUvChecker"
                        (change)="store.updateMaterial(obj.id, { showUvChecker: !obj.material.showUvChecker }, false)"
                        class="accent-[#4f7cff] cursor-pointer"
                      />
                      <span>3D UV Checker</span>
                    </label>
                    <button
                      type="button"
                      (click)="triggerTex('map')"
                      class="text-[10.5px] text-[#7aa2ff] hover:underline cursor-pointer"
                    >
                      {{ obj.material.mapUrl ? 'Replace Texture' : 'Load Texture' }}
                    </button>
                  </div>
                </div>

                <!-- One-Click UV Unwrap / Projection -->
                <div class="space-y-1.5 pt-2 border-t border-[#262b35]">
                  <span class="block text-[11px] text-[#8c95a6]">Auto Unwrap / Projection</span>
                  <div class="grid grid-cols-2 gap-1">
                    @for (proj of uvProjections; track proj.type) {
                      <button
                        type="button"
                        (click)="store.applyUvProjection(obj.id, proj.type)"
                        [disabled]="obj.locked"
                        class="px-2 py-1.5 bg-[#22262f] hover:bg-[#2d3442] disabled:opacity-35 border border-[#303645] rounded text-[11px] text-[#d5dbe6] flex items-center gap-1.5 cursor-pointer"
                      >
                        <mat-icon class="mf-icon-xs text-[#7aa2ff]">{{ proj.icon }}</mat-icon>
                        <span>{{ proj.label }}</span>
                      </button>
                    }
                  </div>
                  <div class="grid grid-cols-2 gap-1 pt-0.5">
                    <button
                      type="button"
                      (click)="store.flipObjectUvs(obj.id, 'u')"
                      [disabled]="obj.locked"
                      class="px-2 py-1 bg-[#1e222b] hover:bg-[#2a303d] disabled:opacity-35 border border-[#303645] rounded text-[11px] text-[#c5ccd8] flex items-center justify-center gap-1 cursor-pointer"
                      title="Mirror UVs horizontally (1 - U)"
                    >
                      <mat-icon class="mf-icon-xs text-[#9aa3b4]">swap_horiz</mat-icon>
                      <span>Flip U</span>
                    </button>
                    <button
                      type="button"
                      (click)="store.flipObjectUvs(obj.id, 'v')"
                      [disabled]="obj.locked"
                      class="px-2 py-1 bg-[#1e222b] hover:bg-[#2a303d] disabled:opacity-35 border border-[#303645] rounded text-[11px] text-[#c5ccd8] flex items-center justify-center gap-1 cursor-pointer"
                      title="Flip UVs vertically (1 - V)"
                    >
                      <mat-icon class="mf-icon-xs text-[#9aa3b4]">swap_vert</mat-icon>
                      <span>Flip V</span>
                    </button>
                  </div>
                </div>

                <!-- UV Mapping Transform -->
                <div class="space-y-2 pt-2 border-t border-[#262b35]">
                  <div class="flex items-center justify-between text-[11px] text-[#8c95a6]">
                    <span>UV Transform</span>
                    <button
                      type="button"
                      (click)="store.resetUvTransform(obj.id)"
                      class="text-[10.5px] text-[#7aa2ff] hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>

                  <div class="grid grid-cols-2 gap-1.5">
                    <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden">
                      <span class="px-1.5 text-[10px] font-mono text-[#8c95a6]">Tile U</span>
                      <input type="number" step="0.1" min="0.05" [value]="fmt(uvScale(obj)[0])" (change)="onUvScaleChange(obj, 0, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11px] text-[#e4e7ee] text-right focus:outline-none" />
                    </div>
                    <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden">
                      <span class="px-1.5 text-[10px] font-mono text-[#8c95a6]">Tile V</span>
                      <input type="number" step="0.1" min="0.05" [value]="fmt(uvScale(obj)[1])" (change)="onUvScaleChange(obj, 1, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11px] text-[#e4e7ee] text-right focus:outline-none" />
                    </div>
                    <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden">
                      <span class="px-1.5 text-[10px] font-mono text-[#8c95a6]">Off U</span>
                      <input type="number" step="0.05" [value]="fmt(uvOffset(obj)[0])" (change)="onUvOffsetChange(obj, 0, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11px] text-[#e4e7ee] text-right focus:outline-none" />
                    </div>
                    <div class="flex items-center bg-[#14161b] border border-[#2c3240] rounded overflow-hidden">
                      <span class="px-1.5 text-[10px] font-mono text-[#8c95a6]">Off V</span>
                      <input type="number" step="0.05" [value]="fmt(uvOffset(obj)[1])" (change)="onUvOffsetChange(obj, 1, $event)" class="w-full py-1 pr-1.5 bg-transparent font-mono tabular-nums text-[11px] text-[#e4e7ee] text-right focus:outline-none" />
                    </div>
                  </div>

                  <div class="space-y-1">
                    <div class="flex justify-between text-[11px]">
                      <span class="text-[#8c95a6]">UV Rotation</span>
                      <span class="font-mono tabular-nums text-[#d2d7e2]">{{ (obj.material.uvRotation ?? 0).toFixed(0) }}°</span>
                    </div>
                    <input type="range" min="-180" max="180" step="1" [value]="obj.material.uvRotation ?? 0" (input)="onMatSlider(obj.id, 'uvRotation', $event)" class="w-full mf-slider" />
                  </div>
                </div>
              </div>
            } @else {
              <div class="py-10 text-center text-[11.5px] text-[#767f92]">
                Select an object to inspect &amp; unwrap its UVs.
              </div>
            }
          }

          <!-- SCENE & PERFORMANCE TAB -->
          @if (store.inspectorTab() === 'scene') {
            <div class="space-y-4">
              <div class="space-y-1.5">
                <span class="block text-[11px] text-[#8c95a6]">Viewport Quality</span>
                <div class="grid grid-cols-3 gap-1 bg-[#14161b] p-0.5 border border-[#2c3240] rounded">
                  @for (q of qualities; track q) {
                    <button
                      type="button"
                      (click)="store.quality.set(q)"
                      [class.bg-[#4f7cff]]="store.quality() === q"
                      [class.text-white]="store.quality() === q"
                      [class.text-[#8c95a6]]="store.quality() !== q"
                      class="py-1 rounded-sm text-[11px] font-medium capitalize transition-colors cursor-pointer"
                    >
                      {{ q }}
                    </button>
                  }
                </div>
                <p class="text-[10.5px] text-[#788296] leading-snug">
                  Low disables shadow maps and locks 1x pixel ratio for integrated graphics.
                </p>
              </div>

              <div class="space-y-2 pt-2 border-t border-[#262b35]">
                <span class="block text-[11px] text-[#8c95a6]">Guides &amp; Overlays</span>
                <label class="flex items-center justify-between text-[12px] text-[#cfd5e1] cursor-pointer">
                  <span>Floor Grid</span>
                  <input type="checkbox" [checked]="store.showGrid()" (change)="store.showGrid.set(!store.showGrid())" class="accent-[#4f7cff] cursor-pointer" />
                </label>
                <label class="flex items-center justify-between text-[12px] text-[#cfd5e1] cursor-pointer">
                  <span>World XYZ Axes</span>
                  <input type="checkbox" [checked]="store.showAxes()" (change)="store.showAxes.set(!store.showAxes())" class="accent-[#4f7cff] cursor-pointer" />
                </label>
                <label class="flex items-center justify-between text-[12px] text-[#cfd5e1] cursor-pointer">
                  <span>Wireframe Overlay</span>
                  <input type="checkbox" [checked]="store.showWireframeOverlay()" (change)="store.showWireframeOverlay.set(!store.showWireframeOverlay())" class="accent-[#4f7cff] cursor-pointer" />
                </label>
                <label class="flex items-center justify-between text-[12px] text-[#cfd5e1] cursor-pointer">
                  <span>Edit Mode X-Ray</span>
                  <input type="checkbox" [checked]="store.editXRay()" (change)="store.toggleEditXRay()" class="accent-[#4f7cff] cursor-pointer" />
                </label>
                <label class="flex items-center justify-between text-[12px] text-[#cfd5e1] cursor-pointer">
                  <span>Autosave (25s)</span>
                  <input type="checkbox" [checked]="store.autosaveEnabled()" (change)="store.autosaveEnabled.set(!store.autosaveEnabled())" class="accent-[#4f7cff] cursor-pointer" />
                </label>
              </div>

              <div class="pt-2 border-t border-[#262b35] space-y-1 text-[11.5px]">
                <span class="block text-[11px] text-[#8c95a6] mb-1">Scene Geometry</span>
                <div class="flex justify-between text-[#c7cdd9]">
                  <span>Objects</span>
                  <span class="font-mono tabular-nums">{{ store.sceneStats().objects }}</span>
                </div>
                <div class="flex justify-between text-[#c7cdd9]">
                  <span>Visible Vertices</span>
                  <span class="font-mono tabular-nums">{{ store.sceneStats().vertices }}</span>
                </div>
                <div class="flex justify-between text-[#c7cdd9]">
                  <span>Visible Triangles</span>
                  <span class="font-mono tabular-nums">{{ store.sceneStats().faces }}</span>
                </div>
              </div>
            </div>
          }
        </div>
      </section>
    </aside>
  `,
})
export class Inspector {
  readonly store = inject(SceneStore);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly swatches = MATERIAL_SWATCHES;
  readonly qualities: ViewportQuality[] = ['low', 'medium', 'high'];
  readonly uvProjections: { type: UvProjectionType; label: string; icon: string }[] = [
    { type: 'box', label: 'Box (Triplanar)', icon: 'view_in_ar' },
    { type: 'planar-y', label: 'Planar (Top Y)', icon: 'crop_square' },
    { type: 'planar-z', label: 'Planar (Front Z)', icon: 'crop_landscape' },
    { type: 'spherical', label: 'Spherical', icon: 'language' },
    { type: 'cylindrical', label: 'Cylindrical', icon: 'battery_full' },
  ];

  readonly renamingId = signal<string | null>(null);
  readonly renameDraft = signal<string>('');

  private readonly uvCanvas = viewChild<ElementRef<HTMLCanvasElement>>('uvCanvas');
  private readonly mapInput = viewChild<ElementRef<HTMLInputElement>>('mapInput');
  private readonly normalInput = viewChild<ElementRef<HTMLInputElement>>('normalInput');
  private readonly roughInput = viewChild<ElementRef<HTMLInputElement>>('roughInput');

  private cachedBgUrl: string | null = null;
  private cachedBgImg: HTMLImageElement | null = null;

  constructor() {
    effect(() => {
      const tab = this.store.inspectorTab();
      const obj = this.store.activeObject();
      const canvasRef = this.uvCanvas();
      const editMode = this.store.editorMode();
      const editSelMode = this.store.editSelectionMode();
      const selFaces = this.store.selectedSubIndices();
      if (!this.isBrowser || tab !== 'uv' || !obj || !canvasRef) return;
      this.drawUvCanvas(
        canvasRef.nativeElement,
        obj,
        editMode === 'edit' && editSelMode === 'face' ? selFaces : [],
      );
    });
  }

  private drawUvCanvas(
    canvas: HTMLCanvasElement,
    obj: SceneObjectData,
    selectedFaces: number[],
  ): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    const renderOverlay = () => {
      // Subtle 4x4 grid lines
      ctx.strokeStyle = 'rgba(255,255,255,0.09)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const p = (w / 4) * i;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(w, p);
        ctx.stroke();
      }

      const uvs = obj.mesh.uvs;
      if (!uvs || uvs.length < 6) return;

      const faceCount = Math.floor(uvs.length / 6);
      const step = faceCount > 4500 ? Math.ceil(faceCount / 4500) : 1;
      ctx.strokeStyle = obj.material.mapUrl
        ? 'rgba(255, 255, 255, 0.55)'
        : 'rgba(122, 162, 255, 0.72)';
      ctx.lineWidth = faceCount > 1200 ? 0.55 : 0.9;
      ctx.beginPath();

      const scale = obj.material.uvScale ?? [1, 1];
      const off = obj.material.uvOffset ?? [0, 0];
      const rad = ((obj.material.uvRotation ?? 0) * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);

      const xform = (u: number, v: number): [number, number] => {
        const du = (u - 0.5) * scale[0];
        const dv = (v - 0.5) * scale[1];
        const ru = du * cos - dv * sin + 0.5 + off[0];
        const rv = du * sin + dv * cos + 0.5 + off[1];
        return [ru * w, (1 - rv) * h];
      };

      for (let f = 0; f < faceCount; f += step) {
        const b = f * 6;
        const [x0, y0] = xform(uvs[b], uvs[b + 1]);
        const [x1, y1] = xform(uvs[b + 2], uvs[b + 3]);
        const [x2, y2] = xform(uvs[b + 4], uvs[b + 5]);
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x0, y0);
      }
      ctx.stroke();

      if (selectedFaces.length > 0) {
        ctx.fillStyle = 'rgba(255, 155, 61, 0.45)';
        ctx.strokeStyle = '#ff9b3d';
        ctx.lineWidth = 1.2;
        for (const fi of selectedFaces) {
          const b = fi * 6;
          if (b + 5 >= uvs.length) continue;
          const [x0, y0] = xform(uvs[b], uvs[b + 1]);
          const [x1, y1] = xform(uvs[b + 2], uvs[b + 3]);
          const [x2, y2] = xform(uvs[b + 4], uvs[b + 5]);
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    };

    // Checkerboard background
    const drawChecker = () => {
      const cells = 8;
      const cs = w / cells;
      for (let y = 0; y < cells; y++) {
        for (let x = 0; x < cells; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#1b1f28' : '#14171f';
          ctx.fillRect(x * cs, y * cs, cs, cs);
        }
      }
    };

    drawChecker();
    const bgUrl = obj.material.mapUrl;
    if (bgUrl) {
      if (this.cachedBgUrl === bgUrl && this.cachedBgImg?.complete) {
        ctx.drawImage(this.cachedBgImg, 0, 0, w, h);
        renderOverlay();
      } else {
        const img = new Image();
        img.onload = () => {
          this.cachedBgUrl = bgUrl;
          this.cachedBgImg = img;
          ctx.drawImage(img, 0, 0, w, h);
          renderOverlay();
        };
        img.src = bgUrl;
        renderOverlay();
      }
    } else {
      renderOverlay();
    }
  }

  isFlat(obj: SceneObjectData): boolean {
    return obj.material.flatShading ?? (obj.primitive === 'cube' || obj.primitive === 'plane');
  }

  uvScale(obj: SceneObjectData): [number, number] {
    return obj.material.uvScale ?? [1, 1];
  }

  uvOffset(obj: SceneObjectData): [number, number] {
    return obj.material.uvOffset ?? [0, 0];
  }

  triggerTex(slot: 'map' | 'normalMap' | 'roughnessMap'): void {
    if (slot === 'map') this.mapInput()?.nativeElement.click();
    else if (slot === 'normalMap') this.normalInput()?.nativeElement.click();
    else this.roughInput()?.nativeElement.click();
  }

  async onTextureSelected(
    slot: 'map' | 'normalMap' | 'roughnessMap',
    event: Event,
  ): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const active = this.store.activeObject();
    if (file && active) {
      await this.store.attachTextureFile(active.id, slot, file);
    }
    input.value = '';
  }

  iconForPrimitive(primitive: SceneObjectData['primitive']): string {
    switch (primitive) {
      case 'cube':
        return 'view_in_ar';
      case 'sphere':
        return 'language';
      case 'cylinder':
        return 'battery_full';
      case 'cone':
        return 'change_history';
      case 'plane':
        return 'crop_square';
      case 'torus':
        return 'donut_large';
      case 'circle':
        return 'radio_button_unchecked';
      case 'joined':
        return 'merge_type';
      default:
        return 'deployed_code';
    }
  }

  onRowClick(id: string, event: MouseEvent): void {
    this.store.selectObject(id, event.shiftKey || event.ctrlKey || event.metaKey);
  }

  startRename(obj: SceneObjectData): void {
    this.renamingId.set(obj.id);
    this.renameDraft.set(obj.name);
  }

  onRenameInput(event: Event): void {
    this.renameDraft.set((event.target as HTMLInputElement).value);
  }

  commitRename(id: string): void {
    if (this.renamingId() !== id) return;
    const draft = this.renameDraft().trim();
    this.renamingId.set(null);
    if (draft) this.store.renameObject(id, draft);
  }

  cancelRename(): void {
    this.renamingId.set(null);
  }

  toggleVisible(id: string, event: MouseEvent): void {
    event.stopPropagation();
    this.store.toggleVisibility(id);
  }

  toggleLock(id: string, event: MouseEvent): void {
    event.stopPropagation();
    this.store.toggleLock(id);
  }

  deleteObj(id: string, event: MouseEvent): void {
    event.stopPropagation();
    this.store.deleteObjectById(id);
  }

  onObjectNameChange(id: string, event: Event): void {
    const val = (event.target as HTMLInputElement).value.trim();
    if (val) this.store.renameObject(id, val);
  }

  fmt(n: number): string {
    return n.toFixed(2);
  }

  fmtDeg(rad: number): string {
    return ((rad * 180) / Math.PI).toFixed(1);
  }

  onPosChange(obj: SceneObjectData, axis: 0 | 1 | 2, event: Event): void {
    const val = parseFloat((event.target as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    const next: [number, number, number] = [...obj.position] as [number, number, number];
    next[axis] = val;
    this.store.updateTransform(obj.id, { position: next }, true);
  }

  onRotChange(obj: SceneObjectData, axis: 0 | 1 | 2, event: Event): void {
    const deg = parseFloat((event.target as HTMLInputElement).value);
    if (Number.isNaN(deg)) return;
    const next: [number, number, number] = [...obj.rotation] as [number, number, number];
    next[axis] = (deg * Math.PI) / 180;
    this.store.updateTransform(obj.id, { rotation: next }, true);
  }

  onScaleChange(obj: SceneObjectData, axis: 0 | 1 | 2, event: Event): void {
    const val = parseFloat((event.target as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    const clamped = Math.max(0.01, val);
    if (this.store.uniformScale()) {
      const ratio = clamped / (obj.scale[axis] || 1);
      const next: [number, number, number] = [
        Math.max(0.01, Number((obj.scale[0] * ratio).toFixed(4))),
        Math.max(0.01, Number((obj.scale[1] * ratio).toFixed(4))),
        Math.max(0.01, Number((obj.scale[2] * ratio).toFixed(4))),
      ];
      this.store.updateTransform(obj.id, { scale: next }, true);
      return;
    }
    const next: [number, number, number] = [...obj.scale] as [number, number, number];
    next[axis] = clamped;
    this.store.updateTransform(obj.id, { scale: next }, true);
  }

  onUvScaleChange(obj: SceneObjectData, axis: 0 | 1, event: Event): void {
    const val = parseFloat((event.target as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    const cur = this.uvScale(obj);
    const next: [number, number] = [cur[0], cur[1]];
    next[axis] = Math.max(0.05, val);
    this.store.updateMaterial(obj.id, { uvScale: next }, false);
  }

  onUvOffsetChange(obj: SceneObjectData, axis: 0 | 1, event: Event): void {
    const val = parseFloat((event.target as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    const cur = this.uvOffset(obj);
    const next: [number, number] = [cur[0], cur[1]];
    next[axis] = val;
    this.store.updateMaterial(obj.id, { uvOffset: next }, false);
  }

  onColorInput(id: string, event: Event): void {
    const color = (event.target as HTMLInputElement).value;
    this.store.updateMaterial(id, { color }, false);
  }

  onColorCommit(id: string, event: Event): void {
    const color = (event.target as HTMLInputElement).value;
    this.store.updateMaterial(id, { color }, true);
  }

  onEmissiveColor(id: string, event: Event): void {
    const emissive = (event.target as HTMLInputElement).value;
    this.store.updateMaterial(id, { emissive }, false);
  }

  onHexChange(id: string, event: Event): void {
    const raw = (event.target as HTMLInputElement).value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(raw)) {
      this.store.updateMaterial(id, { color: raw.toLowerCase() }, true);
    }
  }

  applySwatch(id: string, hex: string): void {
    this.store.updateMaterial(id, { color: hex }, true);
  }

  onMatSlider(
    id: string,
    field: 'roughness' | 'metalness' | 'opacity' | 'normalScale' | 'emissiveIntensity' | 'uvRotation',
    event: Event,
  ): void {
    const val = parseFloat((event.target as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    this.store.updateMaterial(id, { [field]: val }, false);
  }

  applyPreset(id: string, roughness: number, metalness: number, opacity: number): void {
    this.store.updateMaterial(id, { roughness, metalness, opacity }, true);
  }
}
