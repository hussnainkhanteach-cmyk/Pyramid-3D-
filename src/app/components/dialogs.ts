import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { PRIMITIVE_CATALOG } from '../engine/primitive-factory';
import { SceneStore } from '../engine/scene-store';
import { CommandItem, ExportFormat } from '../engine/types';

interface ShortcutRow {
  keys: string;
  desc: string;
  scope: string;
}

const SHORTCUT_ROWS: ShortcutRow[] = [
  { keys: 'G', desc: 'Move tool gizmo', scope: 'Viewport' },
  { keys: 'R', desc: 'Rotate tool gizmo', scope: 'Viewport' },
  { keys: 'S', desc: 'Scale tool gizmo', scope: 'Viewport' },
  { keys: 'Q', desc: 'Select mode (hide gizmo)', scope: 'Viewport' },
  { keys: 'Ctrl + Drag / B', desc: 'Area / Box select (+ Shift to add)', scope: 'Both' },
  { keys: 'X / Del', desc: 'Delete selected objects or mesh elements', scope: 'Both' },
  { keys: 'Shift + A', desc: 'Open Add Mesh menu', scope: 'Object' },
  { keys: 'Shift + D', desc: 'Duplicate selected object(s)', scope: 'Object' },
  { keys: 'Ctrl + J', desc: 'Join 2+ selected objects', scope: 'Object' },
  { keys: 'Tab', desc: 'Toggle Object / Edit Mode', scope: 'Viewport' },
  { keys: '1 / 2 / 3', desc: 'Vertex / Edge / Face selection', scope: 'Edit' },
  { keys: 'E', desc: 'Extrude selected elements', scope: 'Edit' },
  { keys: 'I', desc: 'Inset faces (Edit) / Insert keyframe (Object)', scope: 'Both' },
  { keys: 'Alt + I', desc: 'Delete keyframe at current frame', scope: 'Object' },
  { keys: 'Ctrl + B', desc: 'Bevel selected faces', scope: 'Edit' },
  { keys: 'Ctrl + R', desc: 'Loop Cut (Bisect mesh)', scope: 'Edit' },
  { keys: 'F', desc: 'Fill hole / create face', scope: 'Edit' },
  { keys: 'Alt + M', desc: 'Split / detach faces in place', scope: 'Edit' },
  { keys: 'P', desc: 'Separate selected faces to new object', scope: 'Edit' },
  { keys: 'L / Ctrl + L', desc: 'Select linked island', scope: 'Edit' },
  { keys: 'Ctrl + I', desc: 'Invert mesh selection', scope: 'Edit' },
  { keys: 'Ctrl + + / -', desc: 'Grow / shrink mesh selection', scope: 'Edit' },
  { keys: 'Alt + S', desc: 'Shrink / Fatten along normals', scope: 'Edit' },
  { keys: 'Shift + Alt + S', desc: 'To Sphere deform', scope: 'Edit' },
  { keys: 'U', desc: 'Quick UV Unwrap (Box projection)', scope: 'Edit' },
  { keys: 'M', desc: 'Merge selected elements to center', scope: 'Edit' },
  { keys: 'Shift + N', desc: 'Recalculate normals outside', scope: 'Edit' },
  { keys: 'Alt + Z', desc: 'Toggle Edit Mode X-Ray', scope: 'Edit' },
  { keys: 'A / Alt + A', desc: 'Select all / Deselect all', scope: 'Both' },
  { keys: 'Ctrl + Z', desc: 'Undo', scope: 'Global' },
  { keys: 'Ctrl + Shift + Z', desc: 'Redo', scope: 'Global' },
  { keys: 'Ctrl + S', desc: 'Save project (.mf3d.json)', scope: 'Global' },
  { keys: 'F3', desc: 'Open Command Search palette', scope: 'Global' },
  { keys: 'N', desc: 'Toggle right Inspector sidebar', scope: 'Viewport' },
  { keys: 'Space', desc: 'Play / Pause timeline', scope: 'Timeline' },
  { keys: '← / →', desc: 'Step backward / forward 1 frame', scope: 'Timeline' },
  { keys: 'Num 1 / 3 / 7', desc: 'Front / Right Side / Top view', scope: 'Camera' },
  { keys: 'Num 5', desc: 'Toggle Perspective / Orthographic', scope: 'Camera' },
];

@Component({
  selector: 'app-dialogs',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.activeDialog(); as dialog) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
      >
        <button
          type="button"
          class="absolute inset-0 bg-black/60 cursor-default"
          aria-label="Close dialog"
          (click)="close()"
        ></button>

        <!-- COMMAND PALETTE (F3) -->
        @if (dialog === 'command-palette') {
          <div class="relative z-10 w-full max-w-md bg-[#1c1f26] border border-[#343b4a] rounded-lg shadow-2xl overflow-hidden">
            <div class="flex items-center gap-2 px-3 py-2.5 border-b border-[#2b313e] bg-[#171a20]">
              <mat-icon class="mf-icon-sm text-[#8c95a6]">search</mat-icon>
              <input
                type="text"
                placeholder="Search commands (e.g. cube, extrude, export, ortho)..."
                aria-label="Search commands"
                [value]="query()"
                (input)="onQueryInput($event)"
                (keydown.enter)="runFirstCommand()"
                class="flex-1 bg-transparent text-[13px] text-white placeholder-[#697284] focus:outline-none"
              />
              <span class="text-[10px] font-mono text-[#697284]">ESC</span>
            </div>
            <div class="max-h-72 overflow-y-auto py-1">
              @for (cmd of filteredCommands(); track cmd.id) {
                <button
                  type="button"
                  (click)="executeCommand(cmd)"
                  class="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[12.5px] text-[#d5dbe6] hover:bg-[#4f7cff] hover:text-white transition-colors cursor-pointer"
                >
                  <span class="flex items-center gap-2 min-w-0">
                    <mat-icon class="mf-icon-xs opacity-80">{{ cmd.icon }}</mat-icon>
                    <span class="truncate">{{ cmd.label }}</span>
                    <span class="text-[10.5px] opacity-55">{{ cmd.category }}</span>
                  </span>
                  @if (cmd.shortcut) {
                    <span class="font-mono text-[10.5px] opacity-75 shrink-0">{{ cmd.shortcut }}</span>
                  }
                </button>
              } @empty {
                <div class="px-4 py-8 text-center text-xs text-[#7c8598]">No matching commands.</div>
              }
            </div>
          </div>
        }

        <!-- ADD OBJECT QUICK MENU (Shift+A) -->
        @if (dialog === 'add-menu') {
          <div class="relative z-10 w-full max-w-xs bg-[#1c1f26] border border-[#343b4a] rounded-lg shadow-2xl overflow-hidden">
            <div class="px-3 py-2 bg-[#171a20] border-b border-[#2b313e] flex items-center justify-between">
              <span class="text-[12px] font-semibold text-[#e4e7ee]">Add Mesh Primitive</span>
              <span class="text-[10px] font-mono text-[#767f92]">Shift+A</span>
            </div>
            <div class="py-1">
              @for (prim of primitives; track prim.type) {
                <button
                  type="button"
                  (click)="store.addPrimitive(prim.type)"
                  class="w-full px-3 py-2 flex items-center gap-2.5 text-[12.5px] text-[#d5dbe6] hover:bg-[#4f7cff] hover:text-white transition-colors cursor-pointer text-left"
                >
                  <mat-icon class="mf-icon-sm">{{ prim.icon }}</mat-icon>
                  <span>{{ prim.label }}</span>
                </button>
              }
            </div>
          </div>
        }

        <!-- SAVE AS DIALOG -->
        @if (dialog === 'save-as') {
          <div class="relative z-10 w-full max-w-sm bg-[#1c1f26] border border-[#343b4a] rounded-lg shadow-2xl overflow-hidden">
            <div class="px-4 py-3 bg-[#171a20] border-b border-[#2b313e] flex items-center justify-between">
              <h3 class="text-[13px] font-semibold text-white">Save Project As</h3>
              <button type="button" (click)="close()" class="text-[#8c95a6] hover:text-white cursor-pointer" aria-label="Close">
                <mat-icon class="mf-icon-sm">close</mat-icon>
              </button>
            </div>
            <div class="p-4 space-y-3">
              <label for="mf-save-name" class="block text-[11.5px] text-[#9aa3b4]">Project Name</label>
              <input
                id="mf-save-name"
                type="text"
                [value]="saveNameDraft()"
                (input)="onSaveNameInput($event)"
                (keydown.enter)="confirmSaveAs(true)"
                class="w-full px-2.5 py-1.5 bg-[#12141a] border border-[#323846] rounded text-[12.5px] text-white focus:outline-none focus:border-[#4f7cff]"
              />
              <p class="text-[11px] text-[#7c8598]">
                Saves a lightweight <span class="font-mono">.mf3d.json</span> scene file and adds it to Recent Projects.
              </p>
              <div class="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  (click)="confirmSaveAs(false)"
                  class="px-3 py-1.5 bg-[#262b36] hover:bg-[#313846] text-[#d5dbe6] rounded text-[12px] cursor-pointer"
                >
                  Save to Recent
                </button>
                <button
                  type="button"
                  (click)="confirmSaveAs(true)"
                  class="px-3 py-1.5 bg-[#4f7cff] hover:bg-[#3f6df5] text-white rounded text-[12px] font-medium cursor-pointer"
                >
                  Download .mf3d.json
                </button>
              </div>
            </div>
          </div>
        }

        <!-- RECENT PROJECTS -->
        @if (dialog === 'recent-projects') {
          <div class="relative z-10 w-full max-w-md bg-[#1c1f26] border border-[#343b4a] rounded-lg shadow-2xl overflow-hidden">
            <div class="px-4 py-3 bg-[#171a20] border-b border-[#2b313e] flex items-center justify-between">
              <h3 class="text-[13px] font-semibold text-white">Recent Projects</h3>
              <button type="button" (click)="close()" class="text-[#8c95a6] hover:text-white cursor-pointer" aria-label="Close">
                <mat-icon class="mf-icon-sm">close</mat-icon>
              </button>
            </div>
            <div class="max-h-72 overflow-y-auto divide-y divide-[#272c37]">
              @for (proj of store.recentProjects(); track proj.id) {
                <div class="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#232833]">
                  <button
                    type="button"
                    (click)="store.loadProjectData(proj.data)"
                    class="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div class="text-[12.5px] font-medium text-[#e4e7ee] truncate">{{ proj.name }}</div>
                    <div class="text-[11px] text-[#7f889b] font-mono tabular-nums">
                      {{ proj.objectCount }} objects · {{ formatDate(proj.savedAt) }}
                    </div>
                  </button>
                  <button
                    type="button"
                    (click)="store.deleteRecent(proj.id)"
                    class="p-1 text-[#767f92] hover:text-[#f0a8ad] cursor-pointer"
                    title="Remove from recent"
                  >
                    <mat-icon class="mf-icon-xs">delete_outline</mat-icon>
                  </button>
                </div>
              } @empty {
                <div class="px-4 py-10 text-center text-xs text-[#7c8598]">
                  No saved recent projects yet. Use File → Save Project to add one.
                </div>
              }
            </div>
          </div>
        }

        <!-- C# WPF WINDOWS EXPORT DIALOG -->
        @if (dialog === 'wpf-export') {
          <div class="relative z-10 w-full max-w-lg bg-[#1c1f26] border border-[#343b4a] rounded-lg shadow-2xl overflow-hidden">
            <div class="px-4 py-3 bg-[#171a20] border-b border-[#2b313e] flex items-center justify-between">
              <div class="flex items-center gap-2">
                <mat-icon class="mf-icon-sm text-[#4f7cff]">desktop_windows</mat-icon>
                <h3 class="text-[13px] font-semibold text-white">Export Windows C# / WPF Solution</h3>
              </div>
              <button type="button" (click)="close()" class="text-[#8c95a6] hover:text-white cursor-pointer" aria-label="Close">
                <mat-icon class="mf-icon-sm">close</mat-icon>
              </button>
            </div>
            <div class="p-4 space-y-3.5 text-[12px] text-[#c5ccd8]">
              <p class="leading-relaxed">
                Download the complete <strong class="text-white">.NET 8 C# WPF</strong> desktop project (<span class="font-mono text-[#9ab4ff]">HelixToolkit.Wpf</span>) with dark CAD styling, primitives, mesh editing, undo/redo, OBJ/STL import-export, <span class="font-mono">.mf3d.json</span> compatibility, and your current live scene snapshot.
              </p>

              <div class="bg-[#12141a] border border-[#2b303c] rounded p-3 space-y-1.5">
                <div class="flex items-center justify-between text-[11px] text-[#8c95a6]">
                  <span>Build standalone Windows .exe command</span>
                  <button
                    type="button"
                    (click)="copyBuildCmd()"
                    class="text-[#7aa2ff] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <mat-icon class="mf-icon-xs">content_copy</mat-icon>
                    <span>{{ copied() ? 'Copied' : 'Copy' }}</span>
                  </button>
                </div>
                <pre class="font-mono text-[11px] text-[#e4e7ee] overflow-x-auto whitespace-pre-wrap select-all">{{ buildCommand }}</pre>
              </div>

              <div class="text-[11px] text-[#8c95a6] flex items-center gap-2">
                <span>Requires Windows 10/11 (64-bit) · .NET 8 SDK · Or run included build.bat</span>
              </div>

              <div class="flex items-center justify-end gap-2 pt-2 border-t border-[#262b35]">
                <button
                  type="button"
                  (click)="close()"
                  class="px-3 py-1.5 bg-[#252a35] hover:bg-[#303645] text-[#cfd5e1] rounded text-[12px] cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  (click)="downloadWpfZip()"
                  [disabled]="packaging()"
                  class="px-3.5 py-1.5 bg-[#4f7cff] hover:bg-[#3f6df5] disabled:opacity-50 text-white rounded text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <mat-icon class="mf-icon-xs">download</mat-icon>
                  <span>{{ packaging() ? 'Packaging...' : 'Download MiniForge3D-WPF.zip' }}</span>
                </button>
              </div>
            </div>
          </div>
        }

        <!-- EXPORT 3D MODEL OPTIONS DIALOG -->
        @if (dialog === 'export-model') {
          <div class="relative z-10 w-full max-w-md bg-[#1c1f26] border border-[#343b4a] rounded-lg shadow-2xl overflow-hidden">
            <div class="px-4 py-3 bg-[#171a20] border-b border-[#2b313e] flex items-center justify-between">
              <div class="flex items-center gap-2">
                <mat-icon class="mf-icon-sm text-[#4f7cff]">file_download</mat-icon>
                <h3 class="text-[13px] font-semibold text-white">Export 3D Model</h3>
              </div>
              <button type="button" (click)="close()" class="text-[#8c95a6] hover:text-white cursor-pointer" aria-label="Close">
                <mat-icon class="mf-icon-sm">close</mat-icon>
              </button>
            </div>
            <div class="p-4 space-y-3.5 text-[12px] text-[#c5ccd8]">
              <!-- Format Selector -->
              <div class="space-y-1.5">
                <span class="block text-[11px] font-medium text-[#9aa3b4]">Format</span>
                <div class="grid grid-cols-5 gap-1">
                  @for (fmt of exportFormats; track fmt.id) {
                    <button
                      type="button"
                      (click)="exportFormat.set(fmt.id)"
                      [class.bg-[#4f7cff]]="exportFormat() === fmt.id"
                      [class.text-white]="exportFormat() === fmt.id"
                      [class.border-[#4f7cff]]="exportFormat() === fmt.id"
                      [class.bg-[#13161c]]="exportFormat() !== fmt.id"
                      [class.text-[#b5bcc9]]="exportFormat() !== fmt.id"
                      [class.border-[#2c3240]]="exportFormat() !== fmt.id"
                      class="py-1.5 px-1 border rounded text-center text-[11px] font-medium hover:text-white cursor-pointer transition-colors"
                    >
                      {{ fmt.label }}
                    </button>
                  }
                </div>
                <p class="text-[10.5px] text-[#7c8598]">{{ activeFormatHint() }}</p>
              </div>

              <!-- Scope & Animation Checkboxes -->
              <div class="space-y-2 pt-1 border-t border-[#262b35]">
                <label class="flex items-center justify-between gap-2 cursor-pointer">
                  <span class="text-[#d2d7e2]">Selected Objects Only</span>
                  <input
                    type="checkbox"
                    [checked]="exportSelectedOnly()"
                    (change)="onSelectedOnlyChange($event)"
                    [disabled]="store.selectedIds().length === 0"
                    class="accent-[#4f7cff] w-3.5 h-3.5 cursor-pointer"
                  />
                </label>

                @if (exportFormat() === 'glb' || exportFormat() === 'gltf') {
                  <label class="flex items-center justify-between gap-2 cursor-pointer">
                    <span class="text-[#d2d7e2]">Include Timeline Animations</span>
                    <input
                      type="checkbox"
                      [checked]="exportAnimations()"
                      (change)="onIncludeAnimChange($event)"
                      [disabled]="store.keyframes().length === 0"
                      class="accent-[#4f7cff] w-3.5 h-3.5 cursor-pointer"
                    />
                  </label>
                }
              </div>

              <!-- Export Scale -->
              <div class="space-y-1.5 pt-1 border-t border-[#262b35]">
                <div class="flex items-center justify-between gap-2">
                  <label for="mf-export-scale" class="text-[11px] font-medium text-[#9aa3b4]">Export Scale</label>
                  <div class="flex items-center gap-1">
                    <button type="button" (click)="exportScale.set(0.01)" class="px-1.5 py-0.5 text-[10px] font-mono bg-[#232731] hover:bg-[#2d3340] border border-[#303645] rounded text-[#c5ccd8] cursor-pointer">0.01×</button>
                    <button type="button" (click)="exportScale.set(1)" class="px-1.5 py-0.5 text-[10px] font-mono bg-[#232731] hover:bg-[#2d3340] border border-[#303645] rounded text-[#c5ccd8] cursor-pointer">1×</button>
                    <button type="button" (click)="exportScale.set(100)" class="px-1.5 py-0.5 text-[10px] font-mono bg-[#232731] hover:bg-[#2d3340] border border-[#303645] rounded text-[#c5ccd8] cursor-pointer">100×</button>
                  </div>
                </div>
                <input
                  id="mf-export-scale"
                  type="number"
                  step="0.01"
                  min="0.0001"
                  max="10000"
                  [value]="exportScale()"
                  (change)="onExportScaleInput($event)"
                  class="w-full px-2.5 py-1.5 bg-[#12141a] border border-[#323846] rounded text-[12px] font-mono tabular-nums text-white focus:outline-none focus:border-[#4f7cff]"
                />
              </div>

              <!-- Live Export Preview Stats -->
              <div class="bg-[#12141a] border border-[#2b303c] rounded px-3 py-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#9aa3b4]">
                <span>{{ exportPreview().objects }} obj</span>
                <span>{{ exportPreview().verts }} verts</span>
                <span>{{ exportPreview().tris }} tris</span>
                @if (exportFormat() === 'glb' || exportFormat() === 'gltf') {
                  <span class="text-[#ff9b3d]">{{ exportPreview().keys }} keys</span>
                }
              </div>

              <div class="flex items-center justify-end gap-2 pt-2 border-t border-[#262b35]">
                <button
                  type="button"
                  (click)="close()"
                  class="px-3 py-1.5 bg-[#252a35] hover:bg-[#303645] text-[#cfd5e1] rounded text-[12px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  (click)="confirmExportModel()"
                  [disabled]="exporting() || exportPreview().objects === 0"
                  class="px-3.5 py-1.5 bg-[#4f7cff] hover:bg-[#3f6df5] disabled:opacity-45 text-white rounded text-[12px] font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <mat-icon class="mf-icon-xs">download</mat-icon>
                  <span>{{ exporting() ? 'Exporting...' : 'Export .' + exportFormat() }}</span>
                </button>
              </div>
            </div>
          </div>
        }

        <!-- KEYBOARD SHORTCUTS REFERENCE -->
        @if (dialog === 'shortcuts') {
          <div class="relative z-10 w-full max-w-lg bg-[#1c1f26] border border-[#343b4a] rounded-lg shadow-2xl overflow-hidden">
            <div class="px-4 py-3 bg-[#171a20] border-b border-[#2b313e] flex items-center justify-between">
              <h3 class="text-[13px] font-semibold text-white">Keyboard Shortcuts</h3>
              <button type="button" (click)="close()" class="text-[#8c95a6] hover:text-white cursor-pointer" aria-label="Close">
                <mat-icon class="mf-icon-sm">close</mat-icon>
              </button>
            </div>
            <div class="max-h-96 overflow-y-auto divide-y divide-[#262b35]">
              @for (row of shortcuts; track row.keys) {
                <div class="px-4 py-2 flex items-center justify-between gap-4 text-[12px]">
                  <span class="text-[#d2d7e2]">{{ row.desc }}</span>
                  <span class="font-mono text-[11px] text-[#98b4ff] shrink-0">{{ row.keys }}</span>
                </div>
              }
            </div>
          </div>
        }
      </div>
    }
  `,
})
export class Dialogs {
  readonly store = inject(SceneStore);
  readonly primitives = PRIMITIVE_CATALOG;
  readonly shortcuts = SHORTCUT_ROWS;
  readonly query = signal('');
  readonly saveNameDraft = signal('');
  readonly copied = signal(false);
  readonly packaging = signal(false);
  readonly exporting = signal(false);
  readonly exportFormat = signal<ExportFormat>('glb');
  readonly exportSelectedOnly = signal(false);
  readonly exportAnimations = signal(true);
  readonly exportScale = signal(1);

  readonly exportFormats: { id: ExportFormat; label: string; hint: string }[] = [
    { id: 'glb', label: 'GLB 2.0', hint: 'Single binary file with PBR materials, embedded textures & animations.' },
    { id: 'gltf', label: 'glTF 2.0', hint: 'Readable JSON glTF 2.0 scene with PBR materials & animations.' },
    { id: 'obj', label: 'OBJ', hint: 'Wavefront OBJ mesh geometry with UVs and normals.' },
    { id: 'stl', label: 'STL', hint: 'Binary STL triangulated mesh for 3D printing & CAD.' },
    { id: 'ply', label: 'PLY', hint: 'Polygon File Format for mesh scanning and point pipelines.' },
  ];

  readonly activeFormatHint = computed(() => {
    const f = this.exportFormat();
    return this.exportFormats.find((item) => item.id === f)?.hint ?? '';
  });

  readonly exportPreview = computed(() => {
    const all = this.store.objects().filter((o) => o.visible);
    const sel = new Set(this.store.selectedIds());
    const targets = this.exportSelectedOnly() && sel.size > 0 ? all.filter((o) => sel.has(o.id)) : all;
    const targetIds = new Set(targets.map((o) => o.id));
    let verts = 0;
    let tris = 0;
    for (const o of targets) {
      verts += Math.floor(o.mesh.vertices.length / 3);
      tris += o.mesh.faces.length;
    }
    const keys = this.exportAnimations()
      ? this.store.keyframes().filter((k) => targetIds.has(k.objectId)).length
      : 0;
    return { objects: targets.length, verts, tris, keys };
  });

  readonly buildCommand =
    'dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o publish';

  readonly allCommands = computed<CommandItem[]>(() => [
    ...PRIMITIVE_CATALOG.map((p) => ({
      id: `add_${p.type}`,
      label: `Add ${p.label}`,
      category: 'Mesh',
      icon: p.icon,
      action: () => this.store.addPrimitive(p.type),
    })),
    { id: 'move', label: 'Move Tool', category: 'Transform', shortcut: 'G', icon: 'open_with', action: () => this.store.transformMode.set('translate') },
    { id: 'rotate', label: 'Rotate Tool', category: 'Transform', shortcut: 'R', icon: '360', action: () => this.store.transformMode.set('rotate') },
    { id: 'scale', label: 'Scale Tool', category: 'Transform', shortcut: 'S', icon: 'aspect_ratio', action: () => this.store.transformMode.set('scale') },
    { id: 'box_select', label: 'Area / Box Select', category: 'Select', shortcut: 'B / Ctrl+Drag', icon: 'highlight_alt', action: () => this.store.boxSelectMode.set(true) },
    { id: 'edit_mode', label: 'Toggle Edit / Object Mode', category: 'Mode', shortcut: 'Tab', icon: 'polyline', action: () => this.store.toggleEditMode() },
    { id: 'extrude', label: 'Extrude Region', category: 'Edit', shortcut: 'E', icon: 'open_in_full', action: () => this.store.extrudeSelectedSubElements() },
    { id: 'extrude_indiv', label: 'Extrude Individual Faces', category: 'Edit', icon: 'view_quilt', action: () => this.store.extrudeIndividualActive() },
    { id: 'inset', label: 'Inset Selected Faces', category: 'Edit', shortcut: 'I', icon: 'filter_center_focus', action: () => this.store.insetSelectedFaces() },
    { id: 'bevel', label: 'Bevel Selected Faces', category: 'Edit', shortcut: 'Ctrl+B', icon: 'rounded_corner', action: () => this.store.bevelSelectedFaces() },
    { id: 'loop_cut', label: 'Loop Cut (Bisect Mesh)', category: 'Edit', shortcut: 'Ctrl+R', icon: 'content_cut', action: () => this.store.loopCutActive() },
    { id: 'subdivide', label: 'Subdivide Mesh', category: 'Edit', icon: 'grid_on', action: () => this.store.subdivideActive() },
    { id: 'poke', label: 'Poke Selected Faces', category: 'Edit', icon: 'grain', action: () => this.store.pokeSelectedFaces() },
    { id: 'fill_face', label: 'Fill Hole / Create Face', category: 'Edit', shortcut: 'F', icon: 'format_color_fill', action: () => this.store.fillSelection() },
    { id: 'solidify', label: 'Solidify Shell Thickness', category: 'Edit', icon: 'view_in_ar', action: () => this.store.solidifyActive() },
    { id: 'split_inplace', label: 'Split / Detach Faces in Place', category: 'Edit', shortcut: 'Alt+M', icon: 'content_paste_go', action: () => this.store.splitInPlaceActive() },
    { id: 'separate', label: 'Separate Selected Faces', category: 'Edit', shortcut: 'P', icon: 'call_split', action: () => this.store.separateSelected() },
    { id: 'select_linked', label: 'Select Linked Island', category: 'Edit', shortcut: 'L', icon: 'hub', action: () => this.store.selectLinked() },
    { id: 'select_coplanar', label: 'Select Coplanar Flat Faces', category: 'Edit', icon: 'crop_square', action: () => this.store.selectCoplanar() },
    { id: 'deselect_all', label: 'Deselect All', category: 'Select', shortcut: 'Alt+A', icon: 'deselect', action: () => this.store.deselectAll() },
    { id: 'invert_sel', label: 'Invert Mesh Selection', category: 'Edit', shortcut: 'Ctrl+I', icon: 'flip_to_back', action: () => this.store.invertSubSelection() },
    { id: 'grow_sel', label: 'Grow Mesh Selection', category: 'Edit', shortcut: 'Ctrl++', icon: 'add_circle_outline', action: () => this.store.growSelection() },
    { id: 'shrink_sel', label: 'Shrink Mesh Selection', category: 'Edit', shortcut: 'Ctrl+-', icon: 'remove_circle_outline', action: () => this.store.shrinkSelection() },
    { id: 'smooth', label: 'Smooth Vertices', category: 'Edit', icon: 'blur_on', action: () => this.store.smoothActiveVertices() },
    { id: 'shear', label: 'Shear Selection', category: 'Edit', icon: 'transform', action: () => this.store.shearSelection(1, 'x') },
    { id: 'to_sphere', label: 'To Sphere Deform', category: 'Edit', shortcut: 'Shift+Alt+S', icon: 'language', action: () => this.store.toSphereSelection() },
    { id: 'slide_in', label: 'Slide Vertices Toward Neighbors', category: 'Edit', icon: 'swap_horiz', action: () => this.store.slideSelection(1) },
    { id: 'randomize', label: 'Randomize Vertices (Jitter)', category: 'Edit', icon: 'scatter_plot', action: () => this.store.randomizeSelection() },
    { id: 'unwrap_quick', label: 'UV Unwrap (Box)', category: 'UV', shortcut: 'U', icon: 'texture', action: () => this.store.unwrapActiveQuick() },
    { id: 'merge_center', label: 'Merge Selection to Center', category: 'Edit', shortcut: 'M', icon: 'compress', action: () => this.store.mergeSelectedToCenter() },
    { id: 'merge_dist', label: 'Merge Vertices by Distance', category: 'Edit', icon: 'cleaning_services', action: () => this.store.mergeByDistanceActive() },
    { id: 'recalc_normals', label: 'Recalculate Normals Outside', category: 'Edit', shortcut: 'Shift+N', icon: 'autorenew', action: () => this.store.recalculateNormalsActive() },
    { id: 'flip_normals', label: 'Flip Face Normals', category: 'Edit', icon: 'flip', action: () => this.store.flipActiveNormals() },
    { id: 'xray', label: 'Toggle Edit X-Ray', category: 'View', shortcut: 'Alt+Z', icon: 'layers', action: () => this.store.toggleEditXRay() },
    { id: 'uv_tab', label: 'Open UV Inspector Tab', category: 'UV', icon: 'texture', action: () => { this.store.sidebarVisible.set(true); this.store.inspectorTab.set('uv'); } },
    { id: 'uv_box', label: 'UV Unwrap: Box Projection', category: 'UV', icon: 'view_in_ar', action: () => { const obj = this.store.activeObject(); if (obj) this.store.applyUvProjection(obj.id, 'box'); } },
    { id: 'insert_kf', label: 'Insert Transform Keyframe', category: 'Timeline', shortcut: 'I', icon: 'diamond', action: () => this.store.insertKeyframe() },
    { id: 'toggle_dope', label: 'Toggle Dope Sheet Drawer', category: 'Timeline', icon: 'view_timeline', action: () => this.store.dopeSheetOpen.set(!this.store.dopeSheetOpen()) },
    { id: 'toggle_autokey', label: 'Toggle Auto Keying', category: 'Timeline', icon: 'fiber_manual_record', action: () => this.store.autoKeying.set(!this.store.autoKeying()) },
    { id: 'duplicate', label: 'Duplicate Selected', category: 'Object', shortcut: 'Shift+D', icon: 'content_copy', action: () => this.store.duplicateSelected() },
    { id: 'join', label: 'Join Selected Objects', category: 'Object', shortcut: 'Ctrl+J', icon: 'merge_type', action: () => this.store.joinSelected() },
    { id: 'delete', label: 'Delete Selected', category: 'Object', shortcut: 'X', icon: 'delete_outline', action: () => this.store.deleteSelected() },
    { id: 'undo', label: 'Undo', category: 'Edit', shortcut: 'Ctrl+Z', icon: 'undo', action: () => this.store.undo() },
    { id: 'redo', label: 'Redo', category: 'Edit', shortcut: 'Ctrl+Shift+Z', icon: 'redo', action: () => this.store.redo() },
    { id: 'shade_wire', label: 'Shading: Wireframe', category: 'View', icon: 'grid_4x4', action: () => this.store.shadingMode.set('wireframe') },
    { id: 'shade_solid', label: 'Shading: Solid', category: 'View', icon: 'circle', action: () => this.store.shadingMode.set('solid') },
    { id: 'shade_mat', label: 'Shading: Material Preview', category: 'View', icon: 'contrast', action: () => this.store.shadingMode.set('material') },
    { id: 'cam_front', label: 'Camera: Front View', category: 'View', shortcut: 'Num 1', icon: 'videocam', action: () => this.store.requestCameraPreset('front') },
    { id: 'cam_side', label: 'Camera: Side View', category: 'View', shortcut: 'Num 3', icon: 'videocam', action: () => this.store.requestCameraPreset('right') },
    { id: 'cam_top', label: 'Camera: Top View', category: 'View', shortcut: 'Num 7', icon: 'videocam', action: () => this.store.requestCameraPreset('top') },
    { id: 'cam_ortho', label: 'Toggle Perspective / Orthographic', category: 'View', shortcut: 'Num 5', icon: 'view_in_ar', action: () => this.store.toggleOrtho() },
    { id: 'focus', label: 'Frame Selected Object', category: 'View', icon: 'center_focus_strong', action: () => this.store.focusSelected() },
    { id: 'sidebar', label: 'Toggle Inspector Sidebar', category: 'View', shortcut: 'N', icon: 'view_sidebar', action: () => this.store.sidebarVisible.update((v) => !v) },
    { id: 'save', label: 'Save Project (.mf3d.json)', category: 'File', shortcut: 'Ctrl+S', icon: 'save', action: () => this.store.saveProject(true) },
    { id: 'exp_dialog', label: 'Export Model with Options...', category: 'Export', icon: 'tune', action: () => this.store.activeDialog.set('export-model') },
    { id: 'exp_glb', label: 'Export GLB 2.0 Binary', category: 'Export', icon: 'file_download', action: () => void this.store.exportGLTF(true) },
    { id: 'exp_gltf', label: 'Export glTF 2.0 JSON', category: 'Export', icon: 'file_download', action: () => void this.store.exportGLTF(false) },
    { id: 'exp_obj', label: 'Export Wavefront OBJ', category: 'Export', icon: 'file_download', action: () => this.store.exportOBJ() },
    { id: 'exp_stl', label: 'Export Binary STL', category: 'Export', icon: 'file_download', action: () => this.store.exportSTL() },
    { id: 'exp_ply', label: 'Export PLY Mesh', category: 'Export', icon: 'file_download', action: () => void this.store.exportPLY() },
    { id: 'exp_wpf', label: 'Export Windows C# WPF Solution (.zip)', category: 'Export', icon: 'desktop_windows', action: () => this.store.activeDialog.set('wpf-export') },
  ]);

  readonly filteredCommands = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return this.allCommands();
    return this.allCommands().filter(
      (c) => c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q),
    );
  });

  constructor() {
    effect(() => {
      const dlg = this.store.activeDialog();
      if (dlg === 'command-palette') {
        this.query.set('');
      } else if (dlg === 'save-as') {
        this.saveNameDraft.set(this.store.projectName());
      } else if (dlg === 'wpf-export') {
        this.copied.set(false);
      }
    });
  }

  close(): void {
    this.store.activeDialog.set(null);
  }

  onQueryInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  runFirstCommand(): void {
    const first = this.filteredCommands()[0];
    if (first) this.executeCommand(first);
  }

  executeCommand(cmd: CommandItem): void {
    this.close();
    cmd.action();
  }

  onSaveNameInput(event: Event): void {
    this.saveNameDraft.set((event.target as HTMLInputElement).value);
  }

  confirmSaveAs(download: boolean): void {
    const name = this.saveNameDraft().trim() || 'Untitled Scene';
    this.store.saveProject(download, name);
    this.close();
  }

  formatDate(iso: string): string {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return iso;
    }
  }

  async copyBuildCmd(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.buildCommand);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1800);
    } catch {
      this.store.notify('Select and copy the command manually');
    }
  }

  onSelectedOnlyChange(event: Event): void {
    this.exportSelectedOnly.set((event.target as HTMLInputElement).checked);
  }

  onIncludeAnimChange(event: Event): void {
    this.exportAnimations.set((event.target as HTMLInputElement).checked);
  }

  onExportScaleInput(event: Event): void {
    const val = parseFloat((event.target as HTMLInputElement).value);
    if (Number.isFinite(val) && val > 0) {
      this.exportScale.set(Math.max(0.0001, Math.min(10000, val)));
    }
  }

  async confirmExportModel(): Promise<void> {
    this.exporting.set(true);
    try {
      await this.store.exportWithOptions({
        format: this.exportFormat(),
        selectedOnly: this.exportSelectedOnly(),
        includeAnimations: this.exportAnimations(),
        scale: this.exportScale(),
      });
      this.close();
    } finally {
      this.exporting.set(false);
    }
  }

  async downloadWpfZip(): Promise<void> {
    this.packaging.set(true);
    try {
      await this.store.exportWpfZip();
    } finally {
      this.packaging.set(false);
    }
  }
}
