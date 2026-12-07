import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { PRIMITIVE_CATALOG } from '../engine/primitive-factory';
import { SceneStore } from '../engine/scene-store';

@Component({
  selector: 'app-tool-shelf',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside
      class="w-[196px] shrink-0 bg-[#1a1d24] border-r border-[#2d323d] flex flex-col overflow-y-auto select-none"
      aria-label="Tools and Object Creation"
    >
      <!-- Transform & Box Select Header -->
      <section class="p-2 border-b border-[#272c37]">
        <div class="flex items-center justify-between mb-1.5 px-0.5">
          <span class="text-[10.5px] font-semibold tracking-wide text-[#9aa3b4]">Transform</span>
          <span class="text-[9.5px] font-mono text-[#687183]">G R S</span>
        </div>
        <div class="grid grid-cols-2 gap-1">
          <button
            type="button"
            (click)="store.transformMode.set('select'); store.boxSelectMode.set(false)"
            [class.bg-[#4f7cff]]="store.transformMode() === 'select' && !store.boxSelectMode()"
            [class.text-white]="store.transformMode() === 'select' && !store.boxSelectMode()"
            [class.border-[#6e95ff]]="store.transformMode() === 'select' && !store.boxSelectMode()"
            [class.bg-[#222630]]="!(store.transformMode() === 'select' && !store.boxSelectMode())"
            [class.text-[#c4cad6]]="!(store.transformMode() === 'select' && !store.boxSelectMode())"
            [class.border-[#2f3543]]="!(store.transformMode() === 'select' && !store.boxSelectMode())"
            class="px-2 py-1.5 rounded border text-[11px] font-medium flex items-center gap-1.5 hover:border-[#4b5568] transition-colors cursor-pointer"
            title="Select (Q)"
          >
            <mat-icon class="mf-icon-xs">near_me</mat-icon>
            <span>Select</span>
          </button>
          <button
            type="button"
            (click)="store.boxSelectMode.set(!store.boxSelectMode())"
            [class.bg-[#4f7cff]]="store.boxSelectMode()"
            [class.text-white]="store.boxSelectMode()"
            [class.border-[#6e95ff]]="store.boxSelectMode()"
            [class.bg-[#222630]]="!store.boxSelectMode()"
            [class.text-[#c4cad6]]="!store.boxSelectMode()"
            [class.border-[#2f3543]]="!store.boxSelectMode()"
            class="px-2 py-1.5 rounded border text-[11px] font-medium flex items-center gap-1.5 hover:border-[#4b5568] transition-colors cursor-pointer"
            title="Area / Box Select (B, or hold Ctrl + Drag anytime)"
          >
            <mat-icon class="mf-icon-xs">highlight_alt</mat-icon>
            <span>Box</span>
          </button>
          <button
            type="button"
            (click)="store.transformMode.set('translate')"
            [class.bg-[#4f7cff]]="store.transformMode() === 'translate'"
            [class.text-white]="store.transformMode() === 'translate'"
            [class.border-[#6e95ff]]="store.transformMode() === 'translate'"
            [class.bg-[#222630]]="store.transformMode() !== 'translate'"
            [class.text-[#c4cad6]]="store.transformMode() !== 'translate'"
            [class.border-[#2f3543]]="store.transformMode() !== 'translate'"
            class="px-2 py-1.5 rounded border text-[11px] font-medium flex items-center gap-1.5 hover:border-[#4b5568] transition-colors cursor-pointer"
            title="Move Gizmo (G)"
          >
            <mat-icon class="mf-icon-xs">open_with</mat-icon>
            <span>Move</span>
          </button>
          <button
            type="button"
            (click)="store.transformMode.set('rotate')"
            [class.bg-[#4f7cff]]="store.transformMode() === 'rotate'"
            [class.text-white]="store.transformMode() === 'rotate'"
            [class.border-[#6e95ff]]="store.transformMode() === 'rotate'"
            [class.bg-[#222630]]="store.transformMode() !== 'rotate'"
            [class.text-[#c4cad6]]="store.transformMode() !== 'rotate'"
            [class.border-[#2f3543]]="store.transformMode() !== 'rotate'"
            class="px-2 py-1.5 rounded border text-[11px] font-medium flex items-center gap-1.5 hover:border-[#4b5568] transition-colors cursor-pointer"
            title="Rotate Gizmo (R)"
          >
            <mat-icon class="mf-icon-xs">360</mat-icon>
            <span>Rotate</span>
          </button>
          <button
            type="button"
            (click)="store.transformMode.set('scale')"
            [class.bg-[#4f7cff]]="store.transformMode() === 'scale'"
            [class.text-white]="store.transformMode() === 'scale'"
            [class.border-[#6e95ff]]="store.transformMode() === 'scale'"
            [class.bg-[#222630]]="store.transformMode() !== 'scale'"
            [class.text-[#c4cad6]]="store.transformMode() !== 'scale'"
            [class.border-[#2f3543]]="store.transformMode() !== 'scale'"
            class="col-span-2 px-2 py-1 rounded border text-[11px] font-medium flex items-center justify-center gap-1.5 hover:border-[#4b5568] transition-colors cursor-pointer"
            title="Scale Gizmo (S)"
          >
            <mat-icon class="mf-icon-xs">aspect_ratio</mat-icon>
            <span>Scale</span>
          </button>
        </div>

        @if (store.transformMode() === 'scale' && store.editorMode() === 'object') {
          <label class="mt-1.5 flex items-center gap-1.5 text-[10.5px] text-[#a7b0c0] cursor-pointer px-0.5">
            <input
              type="checkbox"
              [checked]="store.uniformScale()"
              (change)="store.uniformScale.set(!store.uniformScale())"
              class="accent-[#4f7cff] rounded cursor-pointer"
            />
            <span>Uniform scaling</span>
          </label>
        }
      </section>

      <!-- BLENDER-INSPIRED EDIT MODE SUITE -->
      @if (store.editorMode() === 'edit') {
        <!-- 1. SELECTION (with authentic Blender Vertex / Edge / Face cube icons) -->
        <section class="border-b border-[#272c37]">
          <button
            type="button"
            (click)="openSelect.set(!openSelect())"
            class="w-full px-2.5 py-1.5 bg-[#20242d] hover:bg-[#262b36] flex items-center justify-between text-[10.5px] font-semibold text-[#ff9b3d] cursor-pointer"
          >
            <span class="flex items-center gap-1">
              <mat-icon class="mf-icon-xs">{{ openSelect() ? 'expand_more' : 'chevron_right' }}</mat-icon>
              Selection
            </span>
            <span class="text-[9.5px] font-mono tabular-nums text-[#9aa3b4]">
              {{ store.selectedSubIndices().length }} sel
            </span>
          </button>

          @if (openSelect()) {
            <div class="p-2 space-y-1.5">
              <!-- Iconic Blender Vertex / Edge / Face Selector -->
              <div class="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  (click)="store.setEditSelectionMode('vertex')"
                  [class.bg-[#ff9b3d]]="store.editSelectionMode() === 'vertex'"
                  [class.text-[#14161b]]="store.editSelectionMode() === 'vertex'"
                  [class.border-[#ffad5e]]="store.editSelectionMode() === 'vertex'"
                  [class.bg-[#222630]]="store.editSelectionMode() !== 'vertex'"
                  [class.text-[#c4cad6]]="store.editSelectionMode() !== 'vertex'"
                  [class.border-[#2f3543]]="store.editSelectionMode() !== 'vertex'"
                  class="py-1.5 border rounded flex flex-col items-center gap-0.5 text-[9.5px] font-medium cursor-pointer transition-colors"
                  title="Vertex Select (1)"
                >
                  <svg viewBox="0 0 16 16" class="w-3.5 h-3.5" aria-hidden="true">
                    <rect x="3" y="3" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.3" opacity="0.65" />
                    <rect x="1.5" y="1.5" width="4" height="4" rx="0.5" fill="currentColor" />
                  </svg>
                  <span>Vertex</span>
                </button>
                <button
                  type="button"
                  (click)="store.setEditSelectionMode('edge')"
                  [class.bg-[#ff9b3d]]="store.editSelectionMode() === 'edge'"
                  [class.text-[#14161b]]="store.editSelectionMode() === 'edge'"
                  [class.border-[#ffad5e]]="store.editSelectionMode() === 'edge'"
                  [class.bg-[#222630]]="store.editSelectionMode() !== 'edge'"
                  [class.text-[#c4cad6]]="store.editSelectionMode() !== 'edge'"
                  [class.border-[#2f3543]]="store.editSelectionMode() !== 'edge'"
                  class="py-1.5 border rounded flex flex-col items-center gap-0.5 text-[9.5px] font-medium cursor-pointer transition-colors"
                  title="Edge Select (2)"
                >
                  <svg viewBox="0 0 16 16" class="w-3.5 h-3.5" aria-hidden="true">
                    <rect x="3" y="3" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.2" opacity="0.55" />
                    <line x1="3" y1="2.5" x2="3" y2="13.5" stroke="currentColor" stroke-width="3" stroke-linecap="round" />
                  </svg>
                  <span>Edge</span>
                </button>
                <button
                  type="button"
                  (click)="store.setEditSelectionMode('face')"
                  [class.bg-[#ff9b3d]]="store.editSelectionMode() === 'face'"
                  [class.text-[#14161b]]="store.editSelectionMode() === 'face'"
                  [class.border-[#ffad5e]]="store.editSelectionMode() === 'face'"
                  [class.bg-[#222630]]="store.editSelectionMode() !== 'face'"
                  [class.text-[#c4cad6]]="store.editSelectionMode() !== 'face'"
                  [class.border-[#2f3543]]="store.editSelectionMode() !== 'face'"
                  class="py-1.5 border rounded flex flex-col items-center gap-0.5 text-[9.5px] font-medium cursor-pointer transition-colors"
                  title="Face Select (3)"
                >
                  <svg viewBox="0 0 16 16" class="w-3.5 h-3.5" aria-hidden="true">
                    <rect x="2.5" y="2.5" width="11" height="11" rx="0.8" fill="currentColor" />
                  </svg>
                  <span>Face</span>
                </button>
              </div>

              <div class="grid grid-cols-2 gap-1">
                <button type="button" (click)="store.selectAll()" class="px-1.5 py-1 bg-[#222630] hover:bg-[#2c3240] border border-[#2f3543] rounded text-[10px] text-[#cfd5e1] cursor-pointer" title="Select All (A)">All <span class="font-mono opacity-55">A</span></button>
                <button type="button" (click)="store.deselectAll()" class="px-1.5 py-1 bg-[#222630] hover:bg-[#2c3240] border border-[#2f3543] rounded text-[10px] text-[#cfd5e1] cursor-pointer" title="Deselect All (Alt+A)">None</button>
                <button type="button" (click)="store.invertSubSelection()" class="px-1.5 py-1 bg-[#222630] hover:bg-[#2c3240] border border-[#2f3543] rounded text-[10px] text-[#cfd5e1] cursor-pointer" title="Invert Selection (Ctrl+I)">Invert <span class="font-mono opacity-55">^I</span></button>
                <button type="button" (click)="store.selectLinked()" [disabled]="store.selectedSubIndices().length === 0" class="px-1.5 py-1 bg-[#222630] hover:bg-[#2c3240] disabled:opacity-35 border border-[#2f3543] rounded text-[10px] text-[#cfd5e1] cursor-pointer" title="Select Linked Island (L / Ctrl+L)">Linked <span class="font-mono opacity-55">L</span></button>
                <button type="button" (click)="store.growSelection()" [disabled]="store.selectedSubIndices().length === 0" class="px-1.5 py-1 bg-[#222630] hover:bg-[#2c3240] disabled:opacity-35 border border-[#2f3543] rounded text-[10px] text-[#cfd5e1] cursor-pointer" title="Grow Selection (Ctrl++)">+ Grow</button>
                <button type="button" (click)="store.shrinkSelection()" [disabled]="store.selectedSubIndices().length === 0" class="px-1.5 py-1 bg-[#222630] hover:bg-[#2c3240] disabled:opacity-35 border border-[#2f3543] rounded text-[10px] text-[#cfd5e1] cursor-pointer" title="Shrink Selection (Ctrl+-)">- Shrink</button>
              </div>

              <div class="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  (click)="store.selectCoplanar()"
                  [disabled]="store.selectedSubIndices().length === 0 || store.editSelectionMode() !== 'face'"
                  class="px-1.5 py-1 bg-[#222630] hover:bg-[#2c3240] disabled:opacity-35 border border-[#2f3543] rounded text-[10px] text-[#cfd5e1] cursor-pointer"
                  title="Select Connected Flat / Coplanar Faces"
                >
                  Flat Face
                </button>
                <button
                  type="button"
                  (click)="store.toggleEditXRay()"
                  [class.border-[#4f7cff]]="store.editXRay()"
                  [class.bg-[#242e44]]="store.editXRay()"
                  [class.text-[#98b4ff]]="store.editXRay()"
                  [class.border-[#2f3543]]="!store.editXRay()"
                  [class.bg-[#222630]]="!store.editXRay()"
                  [class.text-[#cfd5e1]]="!store.editXRay()"
                  class="px-1.5 py-1 hover:bg-[#2c3240] border rounded text-[10px] cursor-pointer"
                  title="Toggle X-Ray See-Through Selection (Alt+Z)"
                >
                  X-Ray {{ store.editXRay() ? 'On' : 'Off' }}
                </button>
              </div>
            </div>
          }
        </section>

        <!-- 2. GENERATE (Blender Iconic Green #5ec491 SVG Tool Icons) -->
        <section class="border-b border-[#272c37]">
          <button
            type="button"
            (click)="openGenerate.set(!openGenerate())"
            class="w-full px-2.5 py-1.5 bg-[#20242d] hover:bg-[#262b36] flex items-center justify-between text-[10.5px] font-semibold text-[#5ec491] cursor-pointer"
          >
            <span class="flex items-center gap-1">
              <mat-icon class="mf-icon-xs">{{ openGenerate() ? 'expand_more' : 'chevron_right' }}</mat-icon>
              Generate
            </span>
            <span class="text-[9px] font-mono text-[#687183]">E · I · ^B</span>
          </button>

          @if (openGenerate()) {
            <div class="p-2 space-y-1.5">
              <div class="grid grid-cols-2 gap-1">
                <!-- Extrude Region -->
                <button
                  type="button"
                  (click)="store.extrudeSelectedSubElements()"
                  [disabled]="store.selectedSubIndices().length === 0"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] disabled:opacity-35 border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Extrude Region along normal (E)"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <rect x="2.5" y="7" width="11" height="6.5" fill="none" stroke="#c5ccd8" stroke-width="1.2" />
                    <polygon points="2.5,7 4.5,3 13.5,3 13.5,7" fill="#5ec491" />
                  </svg>
                  <span class="truncate">Extrude</span>
                </button>

                <!-- Extrude Individual -->
                <button
                  type="button"
                  (click)="store.extrudeIndividualActive()"
                  [disabled]="store.selectedSubIndices().length === 0 || store.editSelectionMode() !== 'face'"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] disabled:opacity-35 border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Extrude each selected face individually along its own normal"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <rect x="2" y="3" width="5.5" height="6" fill="#5ec491" />
                    <rect x="8.5" y="5.5" width="5.5" height="4.5" fill="#5ec491" />
                    <path d="M2 9.5V13.5H14V10.5" fill="none" stroke="#c5ccd8" stroke-width="1.2" />
                  </svg>
                  <span class="truncate">Ex Indiv</span>
                </button>

                <!-- Inset Faces -->
                <button
                  type="button"
                  (click)="store.insetSelectedFaces()"
                  [disabled]="store.selectedSubIndices().length === 0 || store.editSelectionMode() !== 'face'"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] disabled:opacity-35 border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Inset Faces (I)"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <rect x="2" y="2" width="12" height="12" fill="#5ec491" />
                    <rect x="5" y="5" width="6" height="6" fill="#222731" stroke="#c5ccd8" stroke-width="1" />
                  </svg>
                  <span class="truncate">Inset</span>
                </button>

                <!-- Bevel Faces -->
                <button
                  type="button"
                  (click)="store.bevelSelectedFaces()"
                  [disabled]="store.selectedSubIndices().length === 0 || store.editSelectionMode() !== 'face'"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] disabled:opacity-35 border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Bevel / Chamfer Faces (Ctrl+B)"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <polygon points="2,7.5 5,3 11,3 14,7.5" fill="#5ec491" />
                    <path d="M2 7.5V13.5H14V7.5" fill="none" stroke="#c5ccd8" stroke-width="1.2" />
                  </svg>
                  <span class="truncate">Bevel</span>
                </button>

                <!-- Subdivide -->
                <button
                  type="button"
                  (click)="store.subdivideActive()"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Subdivide selected faces (or entire mesh)"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <rect x="2" y="2" width="5.2" height="5.2" fill="#5ec491" />
                    <rect x="8.8" y="2" width="5.2" height="5.2" fill="#5ec491" />
                    <rect x="2" y="8.8" width="5.2" height="5.2" fill="#5ec491" />
                    <rect x="8.8" y="8.8" width="5.2" height="5.2" fill="#5ec491" />
                  </svg>
                  <span class="truncate">Subdiv</span>
                </button>

                <!-- Fill Face -->
                <button
                  type="button"
                  (click)="store.fillSelection()"
                  [disabled]="store.selectedSubIndices().length === 0"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] disabled:opacity-35 border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Fill Face across 3+ vertices or 2+ edges (F)"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <polygon points="3,12 4,4 11,3 13,11" fill="#5ec491" opacity="0.85" />
                    <circle cx="3" cy="12" r="1.4" fill="#e4e7ee" />
                    <circle cx="4" cy="4" r="1.4" fill="#e4e7ee" />
                    <circle cx="11" cy="3" r="1.4" fill="#e4e7ee" />
                    <circle cx="13" cy="11" r="1.4" fill="#e4e7ee" />
                  </svg>
                  <span class="truncate">Fill <span class="font-mono text-[8.5px] opacity-60">F</span></span>
                </button>

                <!-- Poke Faces -->
                <button
                  type="button"
                  (click)="store.pokeSelectedFaces()"
                  [disabled]="store.selectedSubIndices().length === 0 || store.editSelectionMode() !== 'face'"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] disabled:opacity-35 border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Poke selected face(s) to center vertex"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <rect x="2.5" y="2.5" width="11" height="11" fill="none" stroke="#c5ccd8" stroke-width="1.1" />
                    <line x1="2.5" y1="2.5" x2="13.5" y2="13.5" stroke="#5ec491" stroke-width="1.2" />
                    <line x1="13.5" y1="2.5" x2="2.5" y2="13.5" stroke="#5ec491" stroke-width="1.2" />
                    <circle cx="8" cy="8" r="1.6" fill="#5ec491" />
                  </svg>
                  <span class="truncate">Poke</span>
                </button>

                <!-- Solidify -->
                <button
                  type="button"
                  (click)="store.solidifyActive()"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Add shell thickness (Solidify)"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <rect x="2" y="4" width="10" height="4" fill="#5ec491" />
                    <rect x="4" y="8" width="10" height="4" fill="none" stroke="#c5ccd8" stroke-width="1.2" />
                  </svg>
                  <span class="truncate">Solidify</span>
                </button>
              </div>

              <!-- Loop Cut / Bisect Plane (Ctrl+R) -->
              <div class="pt-0.5 space-y-1">
                <div class="flex items-center justify-between text-[9.5px] text-[#8c95a6] px-0.5">
                  <span class="flex items-center gap-1">
                    <svg viewBox="0 0 16 16" class="w-3 h-3" aria-hidden="true">
                      <rect x="2" y="2.5" width="12" height="11" fill="none" stroke="#c5ccd8" stroke-width="1.3" />
                      <line x1="8" y1="2" x2="8" y2="14" stroke="#5ec491" stroke-width="2" />
                    </svg>
                    Loop Cut
                  </span>
                  <span class="font-mono text-[9px] text-[#687183]">^R</span>
                </div>
                <div class="grid grid-cols-3 gap-1">
                  <button type="button" (click)="store.loopCutActive('x')" class="py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[10px] font-mono text-[#e06c68] cursor-pointer" title="Bisect cut along X axis">Cut X</button>
                  <button type="button" (click)="store.loopCutActive('y')" class="py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[10px] font-mono text-[#5ec491] cursor-pointer" title="Bisect cut along Y axis">Cut Y</button>
                  <button type="button" (click)="store.loopCutActive('z')" class="py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[10px] font-mono text-[#6e95ff] cursor-pointer" title="Bisect cut along Z axis">Cut Z</button>
                </div>
              </div>

              <!-- Split (Alt+M) & Separate (P) -->
              <div class="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  (click)="store.splitInPlaceActive()"
                  [disabled]="store.selectedSubIndices().length === 0 || store.editSelectionMode() !== 'face'"
                  class="px-1.5 py-1 bg-[#222630] hover:bg-[#2d3442] disabled:opacity-35 border border-[#303645] rounded text-[10px] text-[#d5dbe6] cursor-pointer"
                  title="Split / detach selected faces inside same mesh (Alt+M)"
                >
                  Split <span class="font-mono text-[8.5px] opacity-55">⌥M</span>
                </button>
                <button
                  type="button"
                  (click)="store.separateSelected()"
                  [disabled]="store.selectedSubIndices().length === 0 || store.editSelectionMode() !== 'face'"
                  class="px-1.5 py-1 bg-[#222630] hover:bg-[#2d3442] disabled:opacity-35 border border-[#303645] rounded text-[10px] text-[#d5dbe6] cursor-pointer"
                  title="Separate selected faces to new object (P)"
                >
                  Separate <span class="font-mono text-[8.5px] opacity-55">P</span>
                </button>
              </div>
            </div>
          }
        </section>

        <!-- 3. DEFORM (Blender Iconic Purple #b591e0 SVG Tool Icons) -->
        <section class="border-b border-[#272c37]">
          <button
            type="button"
            (click)="openDeform.set(!openDeform())"
            class="w-full px-2.5 py-1.5 bg-[#20242d] hover:bg-[#262b36] flex items-center justify-between text-[10.5px] font-semibold text-[#b591e0] cursor-pointer"
          >
            <span class="flex items-center gap-1">
              <mat-icon class="mf-icon-xs">{{ openDeform() ? 'expand_more' : 'chevron_right' }}</mat-icon>
              Deform
            </span>
            <span class="text-[9px] font-mono text-[#687183]">Alt+S</span>
          </button>

          @if (openDeform()) {
            <div class="p-2 space-y-1.5">
              <div class="grid grid-cols-2 gap-1">
                <!-- Smooth -->
                <button
                  type="button"
                  (click)="store.smoothActiveVertices()"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Smooth selected vertices (Laplacian)"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <polygon points="5,2 11,2 14,5.5 13,12 8,14 3,12 2,5.5" fill="#b591e0" opacity="0.85" />
                    <path d="M5 2L8 14M2 6H14" stroke="#222731" stroke-width="0.9" />
                  </svg>
                  <span class="truncate">Smooth</span>
                </button>

                <!-- Randomize / Jitter -->
                <button
                  type="button"
                  (click)="store.randomizeSelection()"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Randomize vertex positions"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <polygon points="2,4 7,2 14,5 12,13 7,11 3,14" fill="#b591e0" opacity="0.85" />
                    <path d="M7 2L7 11M2 4L12 13" stroke="#222731" stroke-width="0.9" />
                  </svg>
                  <span class="truncate">Jitter</span>
                </button>

                <!-- To Sphere -->
                <button
                  type="button"
                  (click)="store.toSphereSelection()"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Morph selection toward sphere (Shift+Alt+S)"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <circle cx="8" cy="8" r="5.8" fill="none" stroke="#c5ccd8" stroke-width="1.2" stroke-dasharray="2.2 1.5" />
                    <path d="M8 4.2V11.8M4.2 8H11.8" stroke="#b591e0" stroke-width="1.8" stroke-linecap="round" />
                  </svg>
                  <span class="truncate">Sphere</span>
                </button>

                <!-- Shear -->
                <button
                  type="button"
                  (click)="store.shearSelection(1, 'x')"
                  class="px-1.5 py-1.5 bg-[#222731] hover:bg-[#2c3342] border border-[#313847] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1.5 cursor-pointer"
                  title="Shear selection horizontally"
                >
                  <svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true">
                    <polygon points="2,4 10,4 14,13 6,13" fill="#b591e0" opacity="0.85" />
                  </svg>
                  <span class="truncate">Shear</span>
                </button>

                <!-- Edge / Vertex Slide -->
                <button
                  type="button"
                  (click)="store.slideSelection(1)"
                  [disabled]="store.selectedSubIndices().length === 0"
                  class="px-1.5 py-1 bg-[#222630] hover:bg-[#2d3442] disabled:opacity-35 border border-[#303645] rounded text-[10px] text-[#d5dbe6] cursor-pointer"
                  title="Slide selected vertices toward neighbors"
                >
                  Slide In
                </button>
                <button
                  type="button"
                  (click)="store.slideSelection(-1)"
                  [disabled]="store.selectedSubIndices().length === 0"
                  class="px-1.5 py-1 bg-[#222630] hover:bg-[#2d3442] disabled:opacity-35 border border-[#303645] rounded text-[10px] text-[#d5dbe6] cursor-pointer"
                  title="Slide selected vertices outward"
                >
                  Slide Out
                </button>

                <!-- Shrink / Fatten -->
                <button
                  type="button"
                  (click)="store.shrinkFattenActive(1)"
                  class="px-1.5 py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[10px] text-[#d5dbe6] cursor-pointer"
                  title="Fatten outward along normals (Alt+S)"
                >
                  + Fatten
                </button>
                <button
                  type="button"
                  (click)="store.shrinkFattenActive(-1)"
                  class="px-1.5 py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[10px] text-[#d5dbe6] cursor-pointer"
                  title="Shrink inward along normals"
                >
                  - Shrink
                </button>
              </div>

              <!-- Flatten Axis -->
              <div class="grid grid-cols-3 gap-1">
                <button type="button" (click)="store.flattenSelection('x')" [disabled]="store.selectedSubIndices().length === 0" class="py-1 bg-[#222630] hover:bg-[#2d3442] disabled:opacity-35 border border-[#303645] rounded text-[9.5px] font-mono text-[#e06c68] cursor-pointer" title="Flatten X (S → X → 0)">Flat X</button>
                <button type="button" (click)="store.flattenSelection('y')" [disabled]="store.selectedSubIndices().length === 0" class="py-1 bg-[#222630] hover:bg-[#2d3442] disabled:opacity-35 border border-[#303645] rounded text-[9.5px] font-mono text-[#5ec491] cursor-pointer" title="Flatten Y (S → Y → 0)">Flat Y</button>
                <button type="button" (click)="store.flattenSelection('z')" [disabled]="store.selectedSubIndices().length === 0" class="py-1 bg-[#222630] hover:bg-[#2d3442] disabled:opacity-35 border border-[#303645] rounded text-[9.5px] font-mono text-[#6e95ff] cursor-pointer" title="Flatten Z (S → Z → 0)">Flat Z</button>
              </div>
            </div>
          }
        </section>

        <!-- 4. CLEANUP, NORMALS & UV -->
        <section class="border-b border-[#272c37]">
          <button
            type="button"
            (click)="openCleanup.set(!openCleanup())"
            class="w-full px-2.5 py-1.5 bg-[#20242d] hover:bg-[#262b36] flex items-center justify-between text-[10.5px] font-semibold text-[#9aa3b4] cursor-pointer"
          >
            <span class="flex items-center gap-1">
              <mat-icon class="mf-icon-xs">{{ openCleanup() ? 'expand_more' : 'chevron_right' }}</mat-icon>
              Cleanup &amp; UV
            </span>
          </button>

          @if (openCleanup()) {
            <div class="p-2 space-y-1">
              <div class="grid grid-cols-2 gap-1">
                <button type="button" (click)="store.mergeSelectedToCenter()" [disabled]="store.selectedSubIndices().length === 0" class="px-1.5 py-1 bg-[#222630] hover:bg-[#2d3442] disabled:opacity-35 border border-[#303645] rounded text-[10px] text-[#d5dbe6] cursor-pointer" title="Merge to Center (M)">Merge <span class="font-mono opacity-55">M</span></button>
                <button type="button" (click)="store.mergeByDistanceActive()" class="px-1.5 py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[10px] text-[#d5dbe6] cursor-pointer" title="Remove Doubles / Merge by Distance">By Dist</button>
                <button type="button" (click)="store.recalculateNormalsActive()" class="px-1.5 py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[10px] text-[#d5dbe6] cursor-pointer" title="Recalculate Normals Outside (Shift+N)">Recalc ⇧N</button>
                <button type="button" (click)="store.flipActiveNormals()" class="px-1.5 py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[10px] text-[#d5dbe6] cursor-pointer" title="Flip Face Normals">Flip Norm</button>
              </div>
              <div class="grid grid-cols-3 gap-1">
                <button type="button" (click)="store.mirrorActiveMesh('x')" class="py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[9.5px] font-mono text-[#e06c68] cursor-pointer" title="Mirror X">Mir X</button>
                <button type="button" (click)="store.mirrorActiveMesh('y')" class="py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[9.5px] font-mono text-[#5ec491] cursor-pointer" title="Mirror Y">Mir Y</button>
                <button type="button" (click)="store.mirrorActiveMesh('z')" class="py-1 bg-[#222630] hover:bg-[#2d3442] border border-[#303645] rounded text-[9.5px] font-mono text-[#6e95ff] cursor-pointer" title="Mirror Z">Mir Z</button>
              </div>
              <button
                type="button"
                (click)="store.unwrapActiveQuick()"
                class="w-full px-2 py-1 bg-[#21293a] hover:bg-[#2a3449] border border-[#364463] rounded text-[10px] text-[#b9ceff] flex items-center justify-between cursor-pointer"
                title="Box UV Unwrap and open UV tab (U)"
              >
                <span class="flex items-center gap-1"><mat-icon class="mf-icon-xs">texture</mat-icon>UV Unwrap</span>
                <span class="font-mono text-[9px] opacity-75">U</span>
              </button>
              <button
                type="button"
                (click)="store.deleteSelectedSubElements()"
                [disabled]="store.selectedSubIndices().length === 0"
                class="w-full px-2 py-1.5 bg-[#2a2024] hover:bg-[#42282d] disabled:opacity-35 border border-[#4a3036] rounded text-[10.5px] font-medium text-[#f0a8ad] flex items-center justify-between cursor-pointer"
                title="Delete selected elements (X)"
              >
                <span class="flex items-center gap-1.5"><mat-icon class="mf-icon-xs">delete_outline</mat-icon>Delete</span>
                <span class="font-mono text-[9px] opacity-75">X</span>
              </button>
            </div>
          }
        </section>

        <!-- 5. OPERATOR PARAMETERS (Blender-style bottom settings drawer) -->
        <section>
          <button
            type="button"
            (click)="openOperator.set(!openOperator())"
            class="w-full px-2.5 py-1.5 bg-[#20242d] hover:bg-[#262b36] flex items-center justify-between text-[10.5px] font-semibold text-[#7aa2ff] cursor-pointer"
          >
            <span class="flex items-center gap-1">
              <mat-icon class="mf-icon-xs">{{ openOperator() ? 'expand_more' : 'chevron_right' }}</mat-icon>
              Tool Settings
            </span>
          </button>

          @if (openOperator()) {
            <div class="p-2 grid grid-cols-2 gap-1.5 text-[9.5px] text-[#8c95a6]">
              <label class="flex flex-col gap-0.5">
                <span>Extrude</span>
                <input type="number" step="0.05" [value]="store.extrudeDistance()" (change)="onNumberChange('extrude', $event)" class="w-full px-1 py-0.5 bg-[#13151b] border border-[#2c3240] rounded font-mono tabular-nums text-[10px] text-[#e4e7ee] text-right focus:outline-none focus:border-[#4f7cff]" />
              </label>
              <label class="flex flex-col gap-0.5">
                <span>Inset</span>
                <input type="number" step="0.05" min="0.05" max="0.85" [value]="store.insetAmount()" (change)="onNumberChange('inset', $event)" class="w-full px-1 py-0.5 bg-[#13151b] border border-[#2c3240] rounded font-mono tabular-nums text-[10px] text-[#e4e7ee] text-right focus:outline-none focus:border-[#4f7cff]" />
              </label>
              <label class="flex flex-col gap-0.5">
                <span>Bevel Z</span>
                <input type="number" step="0.04" [value]="store.bevelDepth()" (change)="onNumberChange('bevel', $event)" class="w-full px-1 py-0.5 bg-[#13151b] border border-[#2c3240] rounded font-mono tabular-nums text-[10px] text-[#e4e7ee] text-right focus:outline-none focus:border-[#4f7cff]" />
              </label>
              <label class="flex flex-col gap-0.5">
                <span>Solidify</span>
                <input type="number" step="0.02" min="0.005" max="2" [value]="store.solidifyThickness()" (change)="onNumberChange('solidify', $event)" class="w-full px-1 py-0.5 bg-[#13151b] border border-[#2c3240] rounded font-mono tabular-nums text-[10px] text-[#e4e7ee] text-right focus:outline-none focus:border-[#4f7cff]" />
              </label>
              <label class="flex flex-col gap-0.5">
                <span>Shear</span>
                <input type="number" step="0.05" [value]="store.shearAmount()" (change)="onNumberChange('shear', $event)" class="w-full px-1 py-0.5 bg-[#13151b] border border-[#2c3240] rounded font-mono tabular-nums text-[10px] text-[#e4e7ee] text-right focus:outline-none focus:border-[#4f7cff]" />
              </label>
              <label class="flex flex-col gap-0.5">
                <span>Merge Dist</span>
                <input type="number" step="0.005" min="0.0005" max="1" [value]="store.mergeDistance()" (change)="onNumberChange('mergeDist', $event)" class="w-full px-1 py-0.5 bg-[#13151b] border border-[#2c3240] rounded font-mono tabular-nums text-[10px] text-[#e4e7ee] text-right focus:outline-none focus:border-[#4f7cff]" />
              </label>
            </div>
          }
        </section>
      } @else {
        <!-- Add Primitives -->
        <section class="p-2.5 border-b border-[#272c37]">
          <div class="flex items-center justify-between mb-1.5">
            <h2 class="text-[10.5px] font-semibold text-[#9aa3b4]">Add Mesh</h2>
            <span class="text-[9.5px] font-mono text-[#626b7d]">⇧A</span>
          </div>
          <div class="flex flex-col gap-1">
            @for (prim of primitives; track prim.type) {
              <button
                type="button"
                (click)="store.addPrimitive(prim.type)"
                class="w-full px-2 py-1.5 bg-[#222630] hover:bg-[#2c3240] border border-[#2e3442] hover:border-[#444e63] rounded text-[11px] text-[#d2d7e2] hover:text-white flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                <mat-icon class="mf-icon-xs text-[#7a89a6]">{{ prim.icon }}</mat-icon>
                <span>{{ prim.label }}</span>
              </button>
            }
          </div>
        </section>

        <!-- Object Operations -->
        <section class="p-2.5 space-y-1">
          <h2 class="text-[10.5px] font-semibold text-[#9aa3b4] mb-1.5">Object</h2>
          <button
            type="button"
            (click)="store.toggleEditMode()"
            [disabled]="!store.activeObject()"
            class="w-full px-2 py-1.5 bg-[#252c3b] hover:bg-[#2f394e] disabled:opacity-35 border border-[#3a4864] rounded text-[11px] text-[#d6e2ff] flex items-center justify-between transition-colors cursor-pointer"
          >
            <span class="flex items-center gap-1.5">
              <mat-icon class="mf-icon-xs text-[#6e95ff]">polyline</mat-icon>
              Edit Mesh
            </span>
            <span class="font-mono text-[9.5px] text-[#8ba4d6]">Tab</span>
          </button>
          <button
            type="button"
            (click)="store.duplicateSelected()"
            [disabled]="store.selectedIds().length === 0"
            class="w-full px-2 py-1.5 bg-[#222630] hover:bg-[#2c3240] disabled:opacity-35 border border-[#2e3442] rounded text-[11px] text-[#d2d7e2] flex items-center justify-between transition-colors cursor-pointer"
          >
            <span class="flex items-center gap-1.5">
              <mat-icon class="mf-icon-xs text-[#8c95a6]">content_copy</mat-icon>
              Duplicate
            </span>
            <span class="font-mono text-[9.5px] text-[#6a7386]">⇧D</span>
          </button>
          <button
            type="button"
            (click)="store.joinSelected()"
            [disabled]="!store.canJoin()"
            class="w-full px-2 py-1.5 bg-[#222630] hover:bg-[#2c3240] disabled:opacity-35 border border-[#2e3442] rounded text-[11px] text-[#d2d7e2] flex items-center justify-between transition-colors cursor-pointer"
            title="Select 2+ objects with Shift+Click or Ctrl+Drag to join"
          >
            <span class="flex items-center gap-1.5">
              <mat-icon class="mf-icon-xs text-[#8c95a6]">merge_type</mat-icon>
              Join
            </span>
            <span class="font-mono text-[9.5px] text-[#6a7386]">^J</span>
          </button>
          <div class="grid grid-cols-3 gap-1 pt-0.5">
            <button type="button" (click)="store.mirrorActiveMesh('x')" [disabled]="!store.activeObject()" class="py-1 bg-[#222630] hover:bg-[#2c3240] disabled:opacity-35 border border-[#2e3442] rounded text-[9.5px] font-mono text-[#e06c68] cursor-pointer" title="Mirror mesh X">Mir X</button>
            <button type="button" (click)="store.mirrorActiveMesh('y')" [disabled]="!store.activeObject()" class="py-1 bg-[#222630] hover:bg-[#2c3240] disabled:opacity-35 border border-[#2e3442] rounded text-[9.5px] font-mono text-[#5ec491] cursor-pointer" title="Mirror mesh Y">Mir Y</button>
            <button type="button" (click)="store.mirrorActiveMesh('z')" [disabled]="!store.activeObject()" class="py-1 bg-[#222630] hover:bg-[#2c3240] disabled:opacity-35 border border-[#2e3442] rounded text-[9.5px] font-mono text-[#6e95ff] cursor-pointer" title="Mirror mesh Z">Mir Z</button>
          </div>
          <button
            type="button"
            (click)="store.deleteSelected()"
            [disabled]="store.selectedIds().length === 0"
            class="w-full px-2 py-1.5 bg-[#271e22] hover:bg-[#3d262b] disabled:opacity-35 border border-[#442d33] rounded text-[11px] text-[#efa6ac] flex items-center justify-between transition-colors cursor-pointer"
          >
            <span class="flex items-center gap-1.5">
              <mat-icon class="mf-icon-xs">delete_outline</mat-icon>
              Delete
            </span>
            <span class="font-mono text-[9.5px] opacity-75">X</span>
          </button>
        </section>
      }
    </aside>
  `,
})
export class ToolShelf {
  readonly store = inject(SceneStore);
  readonly primitives = PRIMITIVE_CATALOG;

  readonly openSelect = signal(true);
  readonly openGenerate = signal(true);
  readonly openDeform = signal(true);
  readonly openCleanup = signal(true);
  readonly openOperator = signal(false);

  onNumberChange(
    kind: 'extrude' | 'inset' | 'bevel' | 'solidify' | 'shear' | 'mergeDist',
    event: Event,
  ): void {
    const val = parseFloat((event.target as HTMLInputElement).value);
    if (Number.isNaN(val)) return;
    if (kind === 'extrude') {
      this.store.extrudeDistance.set(Math.max(-5, Math.min(5, val)));
    } else if (kind === 'inset') {
      this.store.insetAmount.set(Math.max(0.05, Math.min(0.85, val)));
    } else if (kind === 'bevel') {
      this.store.bevelDepth.set(Math.max(-3, Math.min(3, val)));
    } else if (kind === 'solidify') {
      this.store.solidifyThickness.set(Math.max(0.005, Math.min(2, val)));
    } else if (kind === 'shear') {
      this.store.shearAmount.set(Math.max(-3, Math.min(3, val)));
    } else {
      this.store.mergeDistance.set(Math.max(0.0005, Math.min(1, val)));
    }
  }
}
