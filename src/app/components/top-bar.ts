import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { PRIMITIVE_CATALOG } from '../engine/primitive-factory';
import { SceneStore } from '../engine/scene-store';
import { PrimitiveType } from '../engine/types';

type MenuKey = 'file' | 'edit' | 'add' | 'object' | 'view' | 'help' | null;

@Component({
  selector: 'app-top-bar',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'onDocumentClick($event)',
  },
  template: `
    <!-- Hidden File Inputs -->
    <input
      #projectInput
      type="file"
      accept=".json,.mf3d.json"
      class="hidden"
      (change)="onOpenProjectFile($event)"
    />
    <input
      #modelInput
      type="file"
      multiple
      accept=".obj,.mtl,.stl,.gltf,.glb,.fbx,.ply,.bin,.png,.jpg,.jpeg,.webp"
      class="hidden"
      (change)="onImportModelFile($event)"
    />

    <header class="w-full shrink-0 bg-[#16181d] border-b border-[#2d323d] select-none z-30">
      <!-- Row 1: Compact CAD Menu Bar -->
      <div class="h-8 px-3 flex items-center justify-between gap-4 border-b border-[#252933]">
        <div class="flex items-center gap-1 min-w-0">
          <!-- Brand Wordmark -->
          <div class="flex items-center gap-1.5 pr-3 mr-1 border-r border-[#2d323d] whitespace-nowrap shrink-0">
            <svg viewBox="0 0 20 20" class="w-4 h-4 shrink-0" aria-hidden="true">
              <polygon points="10,2 18,6.5 18,13.5 10,18 2,13.5 2,6.5" fill="none" stroke="#4f7cff" stroke-width="1.8" />
              <polyline points="2,6.5 10,11 18,6.5" fill="none" stroke="#4f7cff" stroke-width="1.5" />
              <line x1="10" y1="11" x2="10" y2="18" stroke="#82a3ff" stroke-width="1.5" />
            </svg>
            <span class="text-[12.5px] font-semibold tracking-tight text-[#eef1f7]">MiniForge 3D</span>
          </div>

          <!-- Menus -->
          <nav class="flex items-center gap-0.5 text-[12px] text-[#c2c8d4]" aria-label="Main Menu">
            <!-- FILE -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleMenu('file', $event)"
                [class.bg-[#262a33]]="openMenu() === 'file'"
                [class.text-white]="openMenu() === 'file'"
                class="px-2 py-1 rounded hover:bg-[#262a33] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                File
              </button>
              @if (openMenu() === 'file') {
                <div class="absolute left-0 top-full mt-0.5 w-60 bg-[#1e2128] border border-[#323846] rounded-md shadow-xl py-1 z-50 text-[12px]">
                  <button type="button" (click)="run(newProject)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">note_add</mat-icon>New Project</span>
                  </button>
                  <button type="button" (click)="triggerOpenProject()" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">folder_open</mat-icon>Open Project (.mf3d.json)</span>
                  </button>
                  <button type="button" (click)="openDialog('recent-projects')" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">history</mat-icon>Recent Projects</span>
                  </button>
                  <button type="button" (click)="run(restoreAutosave)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">restore</mat-icon>Recover Autosave</span>
                  </button>
                  <div class="my-1 border-t border-[#2d323d]"></div>
                  <button type="button" (click)="run(saveProject)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">save</mat-icon>Save Project</span>
                    <span class="text-[10px] font-mono opacity-70">Ctrl+S</span>
                  </button>
                  <button type="button" (click)="openDialog('save-as')" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">save_as</mat-icon>Save As...</span>
                  </button>
                  <div class="my-1 border-t border-[#2d323d]"></div>
                  <button type="button" (click)="triggerImportModel()" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">file_upload</mat-icon>Import Model + Textures...</span>
                  </button>
                  <button type="button" (click)="openDialog('export-model')" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left text-[#c5d6ff] cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">tune</mat-icon>Export Model (Options)...</span>
                  </button>
                  <button type="button" (click)="run(exportGlb)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">file_download</mat-icon>Export GLB 2.0 (.glb)</span>
                  </button>
                  <button type="button" (click)="run(exportGltf)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">file_download</mat-icon>Export glTF 2.0 (.gltf)</span>
                  </button>
                  <button type="button" (click)="run(exportObj)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">file_download</mat-icon>Export Wavefront (.obj)</span>
                  </button>
                  <button type="button" (click)="run(exportStl)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">file_download</mat-icon>Export STL (.stl)</span>
                  </button>
                  <button type="button" (click)="run(exportPly)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">file_download</mat-icon>Export PLY (.ply)</span>
                  </button>
                  <div class="my-1 border-t border-[#2d323d]"></div>
                  <button type="button" (click)="openDialog('wpf-export')" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left text-[#8eb0ff] cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">desktop_windows</mat-icon>Export C# WPF Solution (.zip)</span>
                  </button>
                </div>
              }
            </div>

            <!-- EDIT -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleMenu('edit', $event)"
                [class.bg-[#262a33]]="openMenu() === 'edit'"
                [class.text-white]="openMenu() === 'edit'"
                class="px-2 py-1 rounded hover:bg-[#262a33] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Edit
              </button>
              @if (openMenu() === 'edit') {
                <div class="absolute left-0 top-full mt-0.5 w-52 bg-[#1e2128] border border-[#323846] rounded-md shadow-xl py-1 z-50 text-[12px]">
                  <button type="button" (click)="run(undo)" [disabled]="!store.canUndo()" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white disabled:opacity-40 text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">undo</mat-icon>Undo</span>
                    <span class="text-[10px] font-mono opacity-70">Ctrl+Z</span>
                  </button>
                  <button type="button" (click)="run(redo)" [disabled]="!store.canRedo()" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white disabled:opacity-40 text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">redo</mat-icon>Redo</span>
                    <span class="text-[10px] font-mono opacity-70">Ctrl+Shift+Z</span>
                  </button>
                  <div class="my-1 border-t border-[#2d323d]"></div>
                  <button type="button" (click)="run(selectAll)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">select_all</mat-icon>Select All</span>
                    <span class="text-[10px] font-mono opacity-70">A</span>
                  </button>
                  <button type="button" (click)="openDialog('command-palette')" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">search</mat-icon>Search Commands</span>
                    <span class="text-[10px] font-mono opacity-70">F3</span>
                  </button>
                </div>
              }
            </div>

            <!-- ADD -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleMenu('add', $event)"
                [class.bg-[#262a33]]="openMenu() === 'add'"
                [class.text-white]="openMenu() === 'add'"
                class="px-2 py-1 rounded hover:bg-[#262a33] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Add
              </button>
              @if (openMenu() === 'add') {
                <div class="absolute left-0 top-full mt-0.5 w-48 bg-[#1e2128] border border-[#323846] rounded-md shadow-xl py-1 z-50 text-[12px]">
                  @for (prim of primitives; track prim.type) {
                    <button
                      type="button"
                      (click)="addPrimitive(prim.type)"
                      class="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer"
                    >
                      <mat-icon class="mf-icon-xs">{{ prim.icon }}</mat-icon>
                      <span>{{ prim.label }}</span>
                    </button>
                  }
                </div>
              }
            </div>

            <!-- OBJECT / MESH -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleMenu('object', $event)"
                [class.bg-[#262a33]]="openMenu() === 'object'"
                [class.text-white]="openMenu() === 'object'"
                class="px-2 py-1 rounded hover:bg-[#262a33] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {{ store.editorMode() === 'edit' ? 'Mesh' : 'Object' }}
              </button>
              @if (openMenu() === 'object') {
                <div class="absolute left-0 top-full mt-0.5 w-52 bg-[#1e2128] border border-[#323846] rounded-md shadow-xl py-1 z-50 text-[12px]">
                  <button type="button" (click)="run(toggleEditMode)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">edit</mat-icon>Toggle Edit Mode</span>
                    <span class="text-[10px] font-mono opacity-70">Tab</span>
                  </button>
                  <div class="my-1 border-t border-[#2d323d]"></div>
                  @if (store.editorMode() === 'object') {
                    <button type="button" (click)="run(duplicate)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">content_copy</mat-icon>Duplicate</span>
                      <span class="text-[10px] font-mono opacity-70">Shift+D</span>
                    </button>
                    <button type="button" (click)="run(join)" [disabled]="!store.canJoin()" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white disabled:opacity-40 text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">merge_type</mat-icon>Join Selected</span>
                      <span class="text-[10px] font-mono opacity-70">Ctrl+J</span>
                    </button>
                  } @else {
                    <button type="button" (click)="run(extrude)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#5ec491]">open_in_full</mat-icon>Extrude Region</span>
                      <span class="text-[10px] font-mono opacity-70">E</span>
                    </button>
                    <button type="button" (click)="run(extrudeIndiv)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#5ec491]">view_quilt</mat-icon>Extrude Individual</span>
                    </button>
                    <button type="button" (click)="run(inset)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#5ec491]">filter_center_focus</mat-icon>Inset Faces</span>
                      <span class="text-[10px] font-mono opacity-70">I</span>
                    </button>
                    <button type="button" (click)="run(bevel)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#5ec491]">rounded_corner</mat-icon>Bevel Faces</span>
                      <span class="text-[10px] font-mono opacity-70">Ctrl+B</span>
                    </button>
                    <button type="button" (click)="run(loopCut)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#5ec491]">content_cut</mat-icon>Loop Cut (Bisect)</span>
                      <span class="text-[10px] font-mono opacity-70">Ctrl+R</span>
                    </button>
                    <button type="button" (click)="run(subdivide)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#5ec491]">grid_view</mat-icon>Subdivide</span>
                    </button>
                    <button type="button" (click)="run(fillFace)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#5ec491]">format_color_fill</mat-icon>Fill Face</span>
                      <span class="text-[10px] font-mono opacity-70">F</span>
                    </button>
                    <button type="button" (click)="run(solidify)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#5ec491]">view_in_ar</mat-icon>Solidify Shell</span>
                    </button>
                    <button type="button" (click)="run(splitInPlace)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#b591e0]">content_paste_go</mat-icon>Split (Detach)</span>
                      <span class="text-[10px] font-mono opacity-70">Alt+M</span>
                    </button>
                    <button type="button" (click)="run(separate)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#ff9b3d]">call_split</mat-icon>Separate Selection</span>
                      <span class="text-[10px] font-mono opacity-70">P</span>
                    </button>
                    <div class="my-1 border-t border-[#2d323d]"></div>
                    <button type="button" (click)="run(smooth)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#b591e0]">blur_on</mat-icon>Smooth Vertices</span>
                    </button>
                    <button type="button" (click)="run(shear)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#b591e0]">transform</mat-icon>Shear Selection</span>
                    </button>
                    <button type="button" (click)="run(toSphere)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#b591e0]">language</mat-icon>To Sphere</span>
                      <span class="text-[10px] font-mono opacity-70">⇧Alt+S</span>
                    </button>
                    <button type="button" (click)="run(unwrapUv)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs text-[#7aa2ff]">texture</mat-icon>UV Unwrap (Box)</span>
                      <span class="text-[10px] font-mono opacity-70">U</span>
                    </button>
                    <div class="my-1 border-t border-[#2d323d]"></div>
                    <button type="button" (click)="run(mergeCenter)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">compress</mat-icon>Merge to Center</span>
                      <span class="text-[10px] font-mono opacity-70">M</span>
                    </button>
                    <button type="button" (click)="run(mergeByDistance)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">cleaning_services</mat-icon>Merge by Distance</span>
                    </button>
                    <button type="button" (click)="run(recalcNormals)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">autorenew</mat-icon>Recalc Normals</span>
                      <span class="text-[10px] font-mono opacity-70">Shift+N</span>
                    </button>
                    <button type="button" (click)="run(flipNormals)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                      <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">flip</mat-icon>Flip Normals</span>
                    </button>
                  }
                  <button type="button" (click)="run(deleteSel)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#c94a4a] hover:text-white text-left cursor-pointer">
                    <span class="flex items-center gap-2"><mat-icon class="mf-icon-xs">delete</mat-icon>Delete</span>
                    <span class="text-[10px] font-mono opacity-70">X</span>
                  </button>
                </div>
              }
            </div>

            <!-- VIEW -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleMenu('view', $event)"
                [class.bg-[#262a33]]="openMenu() === 'view'"
                [class.text-white]="openMenu() === 'view'"
                class="px-2 py-1 rounded hover:bg-[#262a33] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                View
              </button>
              @if (openMenu() === 'view') {
                <div class="absolute left-0 top-full mt-0.5 w-52 bg-[#1e2128] border border-[#323846] rounded-md shadow-xl py-1 z-50 text-[12px]">
                  <button type="button" (click)="setCam('front')" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span>Front View</span><span class="text-[10px] font-mono opacity-70">Num 1</span>
                  </button>
                  <button type="button" (click)="setCam('right')" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span>Side View (Right)</span><span class="text-[10px] font-mono opacity-70">Num 3</span>
                  </button>
                  <button type="button" (click)="setCam('top')" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span>Top View</span><span class="text-[10px] font-mono opacity-70">Num 7</span>
                  </button>
                  <button type="button" (click)="setCam('perspective')" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span>Reset Camera</span>
                  </button>
                  <div class="my-1 border-t border-[#2d323d]"></div>
                  <button type="button" (click)="run(toggleOrtho)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span>Persp / Orthographic</span><span class="text-[10px] font-mono opacity-70">Num 5</span>
                  </button>
                  <button type="button" (click)="run(toggleSidebar)" class="w-full px-3 py-1.5 flex items-center justify-between hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <span>Toggle Inspector</span><span class="text-[10px] font-mono opacity-70">N</span>
                  </button>
                </div>
              }
            </div>

            <!-- HELP -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleMenu('help', $event)"
                [class.bg-[#262a33]]="openMenu() === 'help'"
                [class.text-white]="openMenu() === 'help'"
                class="px-2 py-1 rounded hover:bg-[#262a33] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Help
              </button>
              @if (openMenu() === 'help') {
                <div class="absolute left-0 top-full mt-0.5 w-52 bg-[#1e2128] border border-[#323846] rounded-md shadow-xl py-1 z-50 text-[12px]">
                  <button type="button" (click)="openDialog('shortcuts')" class="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <mat-icon class="mf-icon-xs">keyboard</mat-icon>Keyboard Shortcuts
                  </button>
                  <button type="button" (click)="openDialog('wpf-export')" class="w-full px-3 py-1.5 flex items-center gap-2 hover:bg-[#4f7cff] hover:text-white text-left cursor-pointer">
                    <mat-icon class="mf-icon-xs">build</mat-icon>Build Windows .exe Guide
                  </button>
                </div>
              }
            </div>
          </nav>
        </div>

        <!-- Center Blender-Style Workspace Tabs -->
        <div class="hidden lg:flex items-center gap-0.5 self-end h-7" role="tablist" aria-label="Workspaces">
          @for (ws of workspaces; track ws.id) {
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="store.activeWorkspace() === ws.id"
              (click)="store.setWorkspace(ws.id)"
              [class.bg-[#242833]]="store.activeWorkspace() === ws.id"
              [class.text-white]="store.activeWorkspace() === ws.id"
              [class.border-[#3a4152]]="store.activeWorkspace() === ws.id"
              [class.border-b-[#242833]]="store.activeWorkspace() === ws.id"
              [class.text-[#8c95a6]]="store.activeWorkspace() !== ws.id"
              [class.border-transparent]="store.activeWorkspace() !== ws.id"
              class="px-2.5 h-full text-[11px] font-medium rounded-t border border-b-0 hover:text-[#e4e7ee] hover:bg-[#1e222b] transition-colors whitespace-nowrap cursor-pointer"
            >
              {{ ws.label }}
            </button>
          }
        </div>

        <!-- Compact Project Title (visible on wide screens) -->
        <div class="hidden 2xl:flex items-center gap-1.5 text-[11px] text-[#8c95a6] truncate max-w-[180px]">
          <span class="truncate text-[#d5dbe6]">{{ store.projectName() }}</span>
          @if (store.isDirty()) {
            <span class="text-[#ff9b3d]" title="Unsaved changes">*</span>
          }
        </div>

        <!-- Right Quick Action: Windows C# WPF Export -->
        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            (click)="openDialog('command-palette')"
            class="px-2 py-0.5 text-[11px] text-[#9aa3b4] hover:text-white hover:bg-[#262a33] rounded flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Search Commands (F3)"
          >
            <mat-icon class="mf-icon-xs">search</mat-icon>
            <span class="hidden sm:inline">Search</span>
            <span class="font-mono text-[10px] text-[#6d7688]">F3</span>
          </button>
          <button
            type="button"
            (click)="openDialog('wpf-export')"
            class="px-2.5 py-1 text-[11px] font-medium bg-[#4f7cff] hover:bg-[#3f6df5] text-white rounded flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <mat-icon class="mf-icon-xs">desktop_windows</mat-icon>
            <span>Export C# WPF</span>
          </button>
        </div>
      </div>

      <!-- Row 2: Main Viewport Toolbar -->
      <div class="h-9 px-3 bg-[#1b1e25] flex items-center justify-between gap-2 overflow-x-auto">
        <!-- Left: Mode Switch + Edit Sub-Selection + Space -->
        <div class="flex items-center gap-2 shrink-0">
          <div class="flex items-center bg-[#14161b] border border-[#2b303c] rounded p-0.5">
            <button
              type="button"
              (click)="setEditorMode('object')"
              [class.bg-[#2c3342]]="store.editorMode() === 'object'"
              [class.text-white]="store.editorMode() === 'object'"
              [class.text-[#8c95a6]]="store.editorMode() !== 'object'"
              class="px-2.5 py-0.5 text-[11.5px] font-medium rounded-sm flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              title="Object Mode (Tab)"
            >
              <mat-icon class="mf-icon-xs">category</mat-icon>
              <span>Object</span>
            </button>
            <button
              type="button"
              (click)="setEditorMode('edit')"
              [class.bg-[#4f7cff]]="store.editorMode() === 'edit'"
              [class.text-white]="store.editorMode() === 'edit'"
              [class.text-[#8c95a6]]="store.editorMode() !== 'edit'"
              class="px-2.5 py-0.5 text-[11.5px] font-medium rounded-sm flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              title="Edit Mode (Tab)"
            >
              <mat-icon class="mf-icon-xs">polyline</mat-icon>
              <span>Edit</span>
            </button>
          </div>

          @if (store.editorMode() === 'edit') {
            <div class="flex items-center bg-[#14161b] border border-[#2b303c] rounded p-0.5">
              <button
                type="button"
                (click)="store.setEditSelectionMode('vertex')"
                [class.bg-[#ff9b3d]]="store.editSelectionMode() === 'vertex'"
                [class.text-[#14161b]]="store.editSelectionMode() === 'vertex'"
                [class.text-[#9aa3b4]]="store.editSelectionMode() !== 'vertex'"
                class="px-2 py-0.5 text-[11px] font-medium rounded-sm flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                title="Vertex Select (1)"
              >
                <mat-icon class="mf-icon-xs">grain</mat-icon>
                <span>Vertex</span>
              </button>
              <button
                type="button"
                (click)="store.setEditSelectionMode('edge')"
                [class.bg-[#ff9b3d]]="store.editSelectionMode() === 'edge'"
                [class.text-[#14161b]]="store.editSelectionMode() === 'edge'"
                [class.text-[#9aa3b4]]="store.editSelectionMode() !== 'edge'"
                class="px-2 py-0.5 text-[11px] font-medium rounded-sm flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                title="Edge Select (2)"
              >
                <mat-icon class="mf-icon-xs">show_chart</mat-icon>
                <span>Edge</span>
              </button>
              <button
                type="button"
                (click)="store.setEditSelectionMode('face')"
                [class.bg-[#ff9b3d]]="store.editSelectionMode() === 'face'"
                [class.text-[#14161b]]="store.editSelectionMode() === 'face'"
                [class.text-[#9aa3b4]]="store.editSelectionMode() !== 'face'"
                class="px-2 py-0.5 text-[11px] font-medium rounded-sm flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                title="Face Select (3)"
              >
                <mat-icon class="mf-icon-xs">square</mat-icon>
                <span>Face</span>
              </button>
            </div>

            <button
              type="button"
              (click)="store.toggleEditXRay()"
              [class.bg-[#2c3852]]="store.editXRay()"
              [class.text-[#98b4ff]]="store.editXRay()"
              [class.border-[#4f7cff]]="store.editXRay()"
              [class.bg-[#232731]]="!store.editXRay()"
              [class.text-[#9aa3b4]]="!store.editXRay()"
              [class.border-[#303645]]="!store.editXRay()"
              class="px-2 py-0.5 text-[11px] border rounded flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              title="Toggle Edit X-Ray see-through selection (Alt+Z)"
            >
              <mat-icon class="mf-icon-xs">layers</mat-icon>
              <span>X-Ray</span>
            </button>
          }

          <div class="h-4 w-px bg-[#2d323d]"></div>

          <!-- Undo / Redo -->
          <div class="flex items-center gap-0.5">
            <button
              type="button"
              (click)="store.undo()"
              [disabled]="!store.canUndo()"
              class="p-1 rounded text-[#b5bcc9] hover:text-white hover:bg-[#2a2f3c] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
              title="Undo (Ctrl+Z)"
            >
              <mat-icon class="mf-icon-sm">undo</mat-icon>
            </button>
            <button
              type="button"
              (click)="store.redo()"
              [disabled]="!store.canRedo()"
              class="p-1 rounded text-[#b5bcc9] hover:text-white hover:bg-[#2a2f3c] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
              title="Redo (Ctrl+Shift+Z)"
            >
              <mat-icon class="mf-icon-sm">redo</mat-icon>
            </button>
          </div>

          <div class="h-4 w-px bg-[#2d323d]"></div>

          <!-- Transform Orientation -->
          <button
            type="button"
            (click)="toggleSpace()"
            class="px-2 py-0.5 text-[11px] text-[#c2c8d4] bg-[#232731] hover:bg-[#2c313e] border border-[#303645] rounded flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
            title="Toggle Transform Orientation (World / Local)"
          >
            <mat-icon class="mf-icon-xs">public</mat-icon>
            <span>{{ store.transformSpace() === 'world' ? 'Global' : 'Local' }}</span>
          </button>

          <!-- Area / Box Select Toggle -->
          <button
            type="button"
            (click)="store.boxSelectMode.set(!store.boxSelectMode())"
            [class.bg-[#2c3852]]="store.boxSelectMode()"
            [class.text-[#98b4ff]]="store.boxSelectMode()"
            [class.border-[#4f7cff]]="store.boxSelectMode()"
            [class.bg-[#232731]]="!store.boxSelectMode()"
            [class.text-[#c2c8d4]]="!store.boxSelectMode()"
            [class.border-[#303645]]="!store.boxSelectMode()"
            class="px-2 py-0.5 text-[11px] hover:bg-[#2c313e] border rounded flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
            title="Area / Box Select (B, or hold Ctrl + Drag anytime · Shift adds)"
          >
            <mat-icon class="mf-icon-xs">highlight_alt</mat-icon>
            <span class="hidden sm:inline">Box</span>
          </button>
        </div>

        <!-- Right: Viewport Shading + Quality + Sidebar Toggle -->
        <div class="flex items-center gap-2 shrink-0">
          <!-- Shading Mode Switch -->
          <div class="flex items-center bg-[#14161b] border border-[#2b303c] rounded p-0.5" role="group" aria-label="Viewport Shading">
            <button
              type="button"
              (click)="store.shadingMode.set('wireframe')"
              [class.bg-[#2c3342]]="store.shadingMode() === 'wireframe'"
              [class.text-white]="store.shadingMode() === 'wireframe'"
              [class.text-[#8c95a6]]="store.shadingMode() !== 'wireframe'"
              class="px-2 py-0.5 text-[11px] rounded-sm flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              title="Wireframe Shading"
            >
              <mat-icon class="mf-icon-xs">grid_4x4</mat-icon>
              <span class="hidden lg:inline">Wireframe</span>
            </button>
            <button
              type="button"
              (click)="store.shadingMode.set('solid')"
              [class.bg-[#2c3342]]="store.shadingMode() === 'solid'"
              [class.text-white]="store.shadingMode() === 'solid'"
              [class.text-[#8c95a6]]="store.shadingMode() !== 'solid'"
              class="px-2 py-0.5 text-[11px] rounded-sm flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              title="Solid Clay Shading"
            >
              <mat-icon class="mf-icon-xs">circle</mat-icon>
              <span class="hidden lg:inline">Solid</span>
            </button>
            <button
              type="button"
              (click)="store.shadingMode.set('material')"
              [class.bg-[#4f7cff]]="store.shadingMode() === 'material'"
              [class.text-white]="store.shadingMode() === 'material'"
              [class.text-[#8c95a6]]="store.shadingMode() !== 'material'"
              class="px-2 py-0.5 text-[11px] rounded-sm flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              title="Material Preview (PBR)"
            >
              <mat-icon class="mf-icon-xs">contrast</mat-icon>
              <span class="hidden lg:inline">Material</span>
            </button>
          </div>

          <!-- Quick Import & Export Model -->
          <div class="flex items-center gap-1">
            <button
              type="button"
              (click)="triggerImportModel()"
              class="px-2 py-0.5 text-[11px] text-[#c5ccd8] bg-[#232731] hover:bg-[#2d3340] border border-[#303645] rounded flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              title="Import GLB, GLTF, FBX, PLY, OBJ + MTL + Textures, or STL"
            >
              <mat-icon class="mf-icon-xs text-[#7aa2ff]">file_upload</mat-icon>
              <span class="hidden xl:inline">Import</span>
            </button>
            <button
              type="button"
              (click)="openDialog('export-model')"
              class="px-2 py-0.5 text-[11px] text-[#c5ccd8] bg-[#232731] hover:bg-[#2d3340] border border-[#303645] rounded flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              title="Export 3D Model with Options (GLB 2.0, glTF 2.0, OBJ, STL, PLY)"
            >
              <mat-icon class="mf-icon-xs text-[#7aa2ff]">file_download</mat-icon>
              <span class="hidden xl:inline">Export</span>
            </button>
          </div>

          <!-- Wireframe Overlay Toggle -->
          <button
            type="button"
            (click)="store.showWireframeOverlay.set(!store.showWireframeOverlay())"
            [class.text-[#7aa2ff]]="store.showWireframeOverlay()"
            [class.text-[#687183]]="!store.showWireframeOverlay()"
            class="p-1 rounded hover:bg-[#2a2f3c] transition-colors cursor-pointer"
            title="Toggle Wireframe Overlay"
          >
            <mat-icon class="mf-icon-sm">texture</mat-icon>
          </button>

          <!-- Grid Toggle -->
          <button
            type="button"
            (click)="store.showGrid.set(!store.showGrid())"
            [class.text-[#7aa2ff]]="store.showGrid()"
            [class.text-[#687183]]="!store.showGrid()"
            class="p-1 rounded hover:bg-[#2a2f3c] transition-colors cursor-pointer"
            title="Toggle Grid Floor"
          >
            <mat-icon class="mf-icon-sm">grid_on</mat-icon>
          </button>

          <button
            type="button"
            (click)="store.sidebarVisible.set(!store.sidebarVisible())"
            [class.text-[#7aa2ff]]="store.sidebarVisible()"
            [class.text-[#687183]]="!store.sidebarVisible()"
            class="p-1 rounded hover:bg-[#2a2f3c] transition-colors cursor-pointer"
            title="Toggle Inspector Sidebar (N)"
          >
            <mat-icon class="mf-icon-sm">view_sidebar</mat-icon>
          </button>
        </div>
      </div>
    </header>
  `,
})
export class TopBar {
  readonly store = inject(SceneStore);
  readonly primitives = PRIMITIVE_CATALOG;
  readonly openMenu = signal<MenuKey>(null);
  readonly workspaces: { id: 'layout' | 'modeling' | 'uv' | 'shading' | 'animation'; label: string }[] = [
    { id: 'layout', label: 'Layout' },
    { id: 'modeling', label: 'Modeling' },
    { id: 'uv', label: 'UV Editing' },
    { id: 'shading', label: 'Shading' },
    { id: 'animation', label: 'Animation' },
  ];

  private readonly projectInput = viewChild<ElementRef<HTMLInputElement>>('projectInput');
  private readonly modelInput = viewChild<ElementRef<HTMLInputElement>>('modelInput');

  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target?.closest('nav')) {
      this.openMenu.set(null);
    }
  }

  toggleMenu(key: MenuKey, event: MouseEvent): void {
    event.stopPropagation();
    this.openMenu.update((curr) => (curr === key ? null : key));
  }

  run(fn: () => void): void {
    this.openMenu.set(null);
    fn();
  }

  openDialog(dialog: 'command-palette' | 'add-menu' | 'recent-projects' | 'save-as' | 'wpf-export' | 'export-model' | 'shortcuts'): void {
    this.openMenu.set(null);
    this.store.activeDialog.set(dialog);
  }

  addPrimitive(type: PrimitiveType): void {
    this.openMenu.set(null);
    this.store.addPrimitive(type);
  }

  setEditorMode(mode: 'object' | 'edit'): void {
    if (mode === this.store.editorMode()) return;
    this.store.toggleEditMode();
  }

  toggleSpace(): void {
    this.store.transformSpace.update((s) => (s === 'world' ? 'local' : 'world'));
  }

  setCam(preset: 'front' | 'right' | 'top' | 'perspective'): void {
    this.openMenu.set(null);
    this.store.requestCameraPreset(preset);
  }

  triggerOpenProject(): void {
    this.openMenu.set(null);
    this.projectInput()?.nativeElement.click();
  }

  triggerImportModel(): void {
    this.openMenu.set(null);
    this.modelInput()?.nativeElement.click();
  }

  async onOpenProjectFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      await this.store.openProjectFile(file);
      input.value = '';
    }
  }

  async onImportModelFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (files.length > 0) {
      await this.store.import3DFiles(files);
      input.value = '';
    }
  }

  readonly newProject = () => this.store.newProject();
  readonly restoreAutosave = () => this.store.restoreAutosave();
  readonly saveProject = () => this.store.saveProject(true);
  readonly exportObj = () => this.store.exportOBJ();
  readonly exportStl = () => this.store.exportSTL();
  readonly exportPly = () => void this.store.exportPLY();
  readonly exportGltf = () => void this.store.exportGLTF(false);
  readonly exportGlb = () => void this.store.exportGLTF(true);
  readonly undo = () => this.store.undo();
  readonly redo = () => this.store.redo();
  readonly selectAll = () => this.store.selectAll();
  readonly toggleEditMode = () => this.store.toggleEditMode();
  readonly duplicate = () => this.store.duplicateSelected();
  readonly join = () => this.store.joinSelected();
  readonly extrude = () => this.store.extrudeSelectedSubElements();
  readonly extrudeIndiv = () => this.store.extrudeIndividualActive();
  readonly inset = () => this.store.insetSelectedFaces();
  readonly bevel = () => this.store.bevelSelectedFaces();
  readonly loopCut = () => this.store.loopCutActive();
  readonly subdivide = () => this.store.subdivideActive();
  readonly fillFace = () => this.store.fillSelection();
  readonly solidify = () => this.store.solidifyActive();
  readonly splitInPlace = () => this.store.splitInPlaceActive();
  readonly separate = () => this.store.separateSelected();
  readonly smooth = () => this.store.smoothActiveVertices();
  readonly shear = () => this.store.shearSelection(1, 'x');
  readonly toSphere = () => this.store.toSphereSelection();
  readonly unwrapUv = () => this.store.unwrapActiveQuick();
  readonly mergeCenter = () => this.store.mergeSelectedToCenter();
  readonly mergeByDistance = () => this.store.mergeByDistanceActive();
  readonly recalcNormals = () => this.store.recalculateNormalsActive();
  readonly flipNormals = () => this.store.flipActiveNormals();
  readonly deleteSel = () => this.store.deleteSelected();
  readonly toggleOrtho = () => this.store.toggleOrtho();
  readonly toggleSidebar = () => this.store.sidebarVisible.update((v) => !v);
}
