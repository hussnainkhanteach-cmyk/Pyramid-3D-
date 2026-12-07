import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { SceneStore } from '../engine/scene-store';
import { KeyframeInterpolation } from '../engine/types';

interface DopeTrack {
  objectId: string;
  name: string;
  isActive: boolean;
  frames: { frame: number; interpolation: KeyframeInterpolation }[];
}

interface ActiveKeyDrag {
  objectId: string | null;
  currentFrame: number;
  startX: number;
  moved: boolean;
  undoRecorded: boolean;
  trackEl: HTMLElement;
}

@Component({
  selector: 'app-timeline-bar',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <footer class="shrink-0 bg-[#17191f] border-t border-[#2d323d] select-none z-20 flex flex-col">
      <!-- Top Drag-to-Resize Handle (always draggable to expand/collapse timeline) -->
      <div
        class="h-1.5 bg-[#1b1e26] hover:bg-[#4f7cff]/70 cursor-ns-resize flex items-center justify-center transition-colors border-b border-[#252a34]"
        (pointerdown)="onResizePointerDown($event)"
        (pointermove)="onResizePointerMove($event)"
        (pointerup)="onResizePointerUp($event)"
        (pointercancel)="onResizePointerUp($event)"
        title="Drag up/down to resize Timeline & Dope Sheet"
      >
        <span class="w-10 h-0.5 rounded-full bg-[#3f4657]"></span>
      </div>

      <!-- Blender-Style Timeline Header Bar (Left: Tools · Center: Transport · Right: Range & FPS) -->
      <div class="h-8 px-2.5 bg-[#1e2129] border-b border-[#2a2f3b] flex items-center justify-between gap-2 overflow-x-auto">
        <!-- Left: Mode Toggle + Auto-Key + Keyframe Actions -->
        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            (click)="store.dopeSheetOpen.set(!store.dopeSheetOpen())"
            [class.bg-[#2c3852]]="store.dopeSheetOpen()"
            [class.text-[#98b4ff]]="store.dopeSheetOpen()"
            [class.border-[#4f7cff]]="store.dopeSheetOpen()"
            [class.bg-[#242832]]="!store.dopeSheetOpen()"
            [class.text-[#b5bcc9]]="!store.dopeSheetOpen()"
            [class.border-[#343b4a]]="!store.dopeSheetOpen()"
            class="px-2 py-0.5 border rounded text-[10.5px] font-medium flex items-center gap-1 cursor-pointer hover:text-white transition-colors"
            title="Expand / Collapse Dope Sheet Channels"
          >
            <mat-icon class="mf-icon-xs">{{ store.dopeSheetOpen() ? 'view_timeline' : 'schedule' }}</mat-icon>
            <span>{{ store.dopeSheetOpen() ? 'Dope Sheet' : 'Timeline' }}</span>
            <mat-icon class="mf-icon-xs opacity-70">{{ store.dopeSheetOpen() ? 'expand_more' : 'expand_less' }}</mat-icon>
          </button>

          <button
            type="button"
            (click)="toggleAutoKey()"
            [class.bg-[#4d1f26]]="store.autoKeying()"
            [class.border-[#e05260]]="store.autoKeying()"
            [class.text-[#ff6b78]]="store.autoKeying()"
            [class.bg-[#242832]]="!store.autoKeying()"
            [class.border-[#343b4a]]="!store.autoKeying()"
            [class.text-[#8c95a6]]="!store.autoKeying()"
            class="p-0.5 px-1 border rounded cursor-pointer hover:text-white flex items-center gap-1 text-[10px]"
            title="Auto Keying: record keyframes automatically on transform"
          >
            <mat-icon class="mf-icon-xs">fiber_manual_record</mat-icon>
            <span class="hidden xl:inline">Auto</span>
          </button>

          <div class="h-3.5 w-px bg-[#303645]"></div>

          <button
            type="button"
            (click)="store.insertKeyframe()"
            [disabled]="!store.activeObject()"
            class="px-2 py-0.5 bg-[#252a35] hover:bg-[#303746] disabled:opacity-35 border border-[#343b4a] rounded text-[10px] font-medium text-[#e4e7ee] flex items-center gap-1 cursor-pointer"
            title="Insert LocRotScale keyframe (I in Object mode)"
          >
            <mat-icon class="mf-icon-xs text-[#ff9b3d]">diamond</mat-icon>
            <span>Key</span>
          </button>

          <button
            type="button"
            (click)="store.deleteKeyframeAtCurrent()"
            [disabled]="!hasActiveKeyframe()"
            class="p-0.5 rounded text-[#8c95a6] hover:text-[#f0a8ad] hover:bg-[#3a252a] disabled:opacity-25 cursor-pointer"
            title="Delete keyframe at current frame (Alt+I)"
          >
            <mat-icon class="mf-icon-xs">delete_outline</mat-icon>
          </button>

          <select
            [value]="store.keyframeInterpolation()"
            (change)="onInterpChange($event)"
            aria-label="Keyframe interpolation"
            title="Keyframe Interpolation Mode"
            class="hidden lg:block px-1.5 py-0.5 bg-[#15181f] border border-[#303645] rounded text-[10px] text-[#cfd5e1] focus:outline-none focus:border-[#4f7cff] cursor-pointer"
          >
            <option value="bezier">Smooth</option>
            <option value="linear">Linear</option>
            <option value="constant">Step</option>
          </select>
        </div>

        <!-- Center: Iconic Blender Transport Cluster -->
        <div class="flex items-center gap-0.5 shrink-0 bg-[#14171d] border border-[#2d3340] rounded px-1 py-0.5">
          <button type="button" (click)="store.setFrame(store.startFrame())" class="p-0.5 rounded text-[#9aa3b4] hover:text-white hover:bg-[#2a303d] cursor-pointer" title="Jump to Start Frame">
            <mat-icon class="mf-icon-xs">first_page</mat-icon>
          </button>
          <button type="button" (click)="store.jumpKeyframe(-1)" class="p-0.5 rounded text-[#9aa3b4] hover:text-white hover:bg-[#2a303d] cursor-pointer" title="Previous Keyframe">
            <mat-icon class="mf-icon-xs">skip_previous</mat-icon>
          </button>
          <button
            type="button"
            (click)="store.toggleReversePlayback()"
            [class.bg-[#4f7cff]]="store.isPlaying() && store.playDirection() === -1"
            [class.text-white]="store.isPlaying() && store.playDirection() === -1"
            [class.text-[#c5ccd8]]="!(store.isPlaying() && store.playDirection() === -1)"
            class="p-0.5 rounded hover:bg-[#2a303d] cursor-pointer"
            title="Play Reverse"
          >
            <mat-icon class="mf-icon-xs rotate-180">play_arrow</mat-icon>
          </button>
          <button
            type="button"
            (click)="store.togglePlayback()"
            [class.bg-[#4f7cff]]="store.isPlaying() && store.playDirection() === 1"
            [class.text-white]="store.isPlaying() && store.playDirection() === 1"
            [class.text-[#e4e7ee]]="!(store.isPlaying() && store.playDirection() === 1)"
            class="p-0.5 rounded hover:bg-[#2a303d] cursor-pointer"
            title="Play / Pause (Space)"
          >
            <mat-icon class="mf-icon-xs">{{ store.isPlaying() && store.playDirection() === 1 ? 'pause' : 'play_arrow' }}</mat-icon>
          </button>
          <button type="button" (click)="store.jumpKeyframe(1)" class="p-0.5 rounded text-[#9aa3b4] hover:text-white hover:bg-[#2a303d] cursor-pointer" title="Next Keyframe">
            <mat-icon class="mf-icon-xs">skip_next</mat-icon>
          </button>
          <button type="button" (click)="store.setFrame(store.totalFrames())" class="p-0.5 rounded text-[#9aa3b4] hover:text-white hover:bg-[#2a303d] cursor-pointer" title="Jump to End Frame">
            <mat-icon class="mf-icon-xs">last_page</mat-icon>
          </button>
          <div class="h-3 w-px bg-[#2d3340] mx-0.5"></div>
          <button
            type="button"
            (click)="store.loopPlayback.set(!store.loopPlayback())"
            [class.text-[#7aa2ff]]="store.loopPlayback()"
            [class.text-[#5d6678]]="!store.loopPlayback()"
            class="p-0.5 rounded hover:bg-[#2a303d] cursor-pointer"
            title="Toggle Loop Playback"
          >
            <mat-icon class="mf-icon-xs">repeat</mat-icon>
          </button>
        </div>

        <!-- Right: Connected Blender Frame / Start / End / FPS Pill Inputs -->
        <div class="flex items-center gap-1.5 text-[10px] font-mono tabular-nums text-[#9aa3b4] shrink-0">
          <span class="hidden xl:inline text-[#6e7789]">{{ timecode() }}</span>
          <div class="flex items-center bg-[#14171d] border border-[#4f7cff]/65 rounded overflow-hidden">
            <span class="px-1.5 text-[9.5px] font-sans text-[#8faef7] bg-[#1e2638] border-r border-[#2e3a54]">F</span>
            <input
              type="number"
              [min]="store.startFrame()"
              [max]="store.totalFrames()"
              [value]="store.currentFrame()"
              (change)="onFrameInput($event)"
              class="w-11 px-1 py-0.5 bg-transparent text-center text-[#f0f3f9] focus:outline-none"
              title="Current Frame"
              aria-label="Current Frame"
            />
          </div>

          <div class="hidden md:flex items-center bg-[#14171d] border border-[#2f3543] rounded overflow-hidden">
            <span class="px-1 text-[9px] font-sans text-[#7c8598]">Start</span>
            <input
              type="number"
              min="1"
              max="9998"
              [value]="store.startFrame()"
              (change)="onRangeInput('start', $event)"
              class="w-10 py-0.5 bg-transparent text-center text-[#d2d7e2] focus:outline-none border-r border-[#2a303d]"
              title="Start Frame"
              aria-label="Start Frame"
            />
            <span class="px-1 text-[9px] font-sans text-[#7c8598]">End</span>
            <input
              type="number"
              min="2"
              max="9999"
              [value]="store.totalFrames()"
              (change)="onRangeInput('end', $event)"
              class="w-10 py-0.5 bg-transparent text-center text-[#d2d7e2] focus:outline-none"
              title="End Frame"
              aria-label="End Frame"
            />
          </div>

          <select
            [value]="store.fps()"
            (change)="onFpsChange($event)"
            aria-label="Frames per second"
            title="Playback FPS"
            class="hidden sm:block px-1.5 py-0.5 bg-[#14171d] border border-[#2f3543] rounded text-[10px] text-[#cfd5e1] focus:outline-none focus:border-[#4f7cff] cursor-pointer"
          >
            <option value="12">12 fps</option>
            <option value="24">24 fps</option>
            <option value="30">30 fps</option>
            <option value="60">60 fps</option>
          </select>
        </div>
      </div>

      <!-- Unified Blender Frame Ruler + Summary Lane + Optional Dope Sheet Tracks -->
      <div class="flex flex-col bg-[#14171d]">
        <!-- Row A: Frame Ruler (Click & Drag anywhere to scrub) -->
        <div class="h-5 flex items-center bg-[#191c24] border-b border-[#2a2f3b]">
          <div class="w-36 sm:w-40 shrink-0 h-full px-2.5 flex items-center justify-between border-r border-[#2a2f3b] text-[9.5px] font-medium text-[#7e879a]">
            <span>{{ store.dopeSheetOpen() ? 'Channels' : 'Summary' }}</span>
            <span class="font-mono tabular-nums text-[#656e82]">{{ store.startFrame() }}–{{ store.totalFrames() }}</span>
          </div>
          <div
            #rulerTrack
            class="relative flex-1 h-full mx-3 cursor-ew-resize touch-none"
            (pointerdown)="onScrubPointerDown($event, rulerTrack)"
            (pointermove)="onScrubPointerMove($event)"
            (pointerup)="onScrubPointerUp($event)"
            (pointercancel)="onScrubPointerUp($event)"
            title="Click and drag to scrub playhead"
          >
            <!-- Minor & Major tick marks -->
            @for (tick of minorTicks(); track tick) {
              <span
                class="absolute bottom-0 w-px h-1 bg-[#2c3240] pointer-events-none"
                [style.left.%]="framePercent(tick)"
              ></span>
            }
            @for (tick of rulerTicks(); track tick) {
              <span
                class="absolute inset-y-0 -translate-x-1/2 flex flex-col items-center justify-between pt-0.5 pointer-events-none text-[8.5px] font-mono tabular-nums text-[#838ca0]"
                [style.left.%]="framePercent(tick)"
              >
                <span class="leading-none">{{ tick }}</span>
                <span class="w-px h-1.5 bg-[#464e61]"></span>
              </span>
            }

            <!-- Draggable Blue Blender Playhead Cap -->
            <span
              class="absolute top-0 bottom-0 -translate-x-1/2 flex flex-col items-center pointer-events-none z-20"
              [style.left.%]="framePercent(store.currentFrame())"
            >
              <span class="px-1.5 py-px rounded-sm bg-[#4f7cff] text-[8.5px] font-mono font-bold text-white leading-tight shadow">
                {{ store.currentFrame() }}
              </span>
              <span class="w-0.5 flex-1 bg-[#4f7cff]"></span>
            </span>

            <!-- Floating badge while dragging a keyframe -->
            @if (draggedKeyBadge(); as badge) {
              <span
                class="absolute top-0 -translate-x-1/2 px-1.5 py-px rounded-sm bg-[#ff9b3d] text-[#14161b] text-[8.5px] font-mono font-bold leading-tight pointer-events-none z-30 shadow"
                [style.left.%]="framePercent(badge)"
              >
                F{{ badge }}
              </span>
            }
          </div>
        </div>

        <!-- Row B: Always-visible Shaded Timeline Summary Lane (or expanded Dope Sheet) -->
        @if (!store.dopeSheetOpen()) {
          <div class="h-7 flex items-center bg-[#171a22] border-b border-[#242934]">
            <div class="w-36 sm:w-40 shrink-0 h-full px-2.5 flex items-center gap-1.5 border-r border-[#2a2f3b] text-[10px] text-[#aeb6c6] truncate">
              <mat-icon class="mf-icon-xs text-[#ff9b3d] shrink-0">diamond</mat-icon>
              <span class="truncate">{{ store.activeObject()?.name ?? 'All Objects' }}</span>
            </div>
            <div
              #summaryTrack
              class="relative flex-1 h-full mx-3 bg-[#1d212b] border-x border-[#2c3240] cursor-ew-resize touch-none"
              (pointerdown)="onScrubPointerDown($event, summaryTrack)"
              (pointermove)="onScrubPointerMove($event)"
              (pointerup)="onScrubPointerUp($event)"
              (pointercancel)="onScrubPointerUp($event)"
              title="Drag background to scrub · Drag orange diamonds to move keyframes"
            >
              <!-- Vertical grid lines matching ruler -->
              @for (tick of rulerTicks(); track tick) {
                <span
                  class="absolute inset-y-0 w-px bg-[#262c38] pointer-events-none"
                  [style.left.%]="framePercent(tick)"
                ></span>
              }
              <!-- Shaded elapsed bar -->
              <div
                class="absolute inset-y-0 left-0 bg-[#4f7cff]/12 pointer-events-none"
                [style.width.%]="framePercent(store.currentFrame())"
              ></div>
              <!-- Playhead vertical needle -->
              <span
                class="absolute inset-y-0 w-0.5 bg-[#4f7cff] -translate-x-1/2 pointer-events-none z-10"
                [style.left.%]="framePercent(store.currentFrame())"
              ></span>

              <!-- Draggable keyframe diamonds -->
              @for (kf of uniqueKeyframeFrames(); track kf) {
                <button
                  type="button"
                  (pointerdown)="onKeyframePointerDown($event, store.activeId(), kf, summaryTrack)"
                  (pointermove)="onKeyframePointerMove($event)"
                  (pointerup)="onKeyframePointerUp($event)"
                  (pointercancel)="onKeyframePointerUp($event)"
                  [class.bg-[#4f7cff]]="kf === store.currentFrame()"
                  [class.bg-[#ff9b3d]]="kf !== store.currentFrame()"
                  [class.scale-125]="isDraggingKey(store.activeId(), kf)"
                  [class.ring-1]="isDraggingKey(store.activeId(), kf)"
                  [class.ring-white]="isDraggingKey(store.activeId(), kf)"
                  class="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 border border-[#12141a] hover:scale-125 transition-transform cursor-grab active:cursor-grabbing z-20 touch-none"
                  [style.left.%]="framePercent(kf)"
                  [title]="'Frame ' + kf + ' — Drag left/right to move keyframe'"
                  [attr.aria-label]="'Drag keyframe at frame ' + kf"
                ></button>
              }
            </div>
          </div>
        } @else {
          <!-- Expanded Per-Object Dope Sheet Tracks -->
          <div
            class="bg-[#15181f] border-b border-[#272c38] overflow-y-auto"
            [style.height.px]="dopeSheetHeight()"
          >
            @for (track of dopeTracks(); track track.objectId) {
              <div
                class="h-6 flex items-center border-b border-[#222732] text-[10.5px]"
                [class.bg-[#1e2431]]="track.isActive"
              >
                <div class="w-36 sm:w-40 shrink-0 px-2 flex items-center justify-between gap-1 border-r border-[#2a2f3b]">
                  <button
                    type="button"
                    (click)="store.selectObject(track.objectId, false)"
                    class="truncate text-left cursor-pointer hover:text-white flex items-center gap-1"
                    [class.text-[#98b4ff]]="track.isActive"
                    [class.text-[#b5bcc9]]="!track.isActive"
                    [title]="track.name"
                  >
                    <mat-icon class="mf-icon-xs opacity-65 shrink-0">view_in_ar</mat-icon>
                    <span class="truncate">{{ track.name }}</span>
                  </button>
                  <div class="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      (click)="store.insertKeyframe(track.objectId)"
                      class="p-0.5 text-[#8c95a6] hover:text-[#ff9b3d] cursor-pointer"
                      title="Insert keyframe on current frame"
                    >
                      <mat-icon class="mf-icon-xs">add</mat-icon>
                    </button>
                    <button
                      type="button"
                      (click)="store.clearObjectKeyframes(track.objectId)"
                      [disabled]="track.frames.length === 0"
                      class="p-0.5 text-[#6e7789] hover:text-[#f0a8ad] disabled:opacity-20 cursor-pointer"
                      title="Clear all keyframes for this object"
                    >
                      <mat-icon class="mf-icon-xs">close</mat-icon>
                    </button>
                  </div>
                </div>

                <div
                  #laneEl
                  class="relative flex-1 h-full mx-3 bg-[#1a1e27]/70 border-x border-[#262c38] cursor-ew-resize touch-none"
                  (pointerdown)="onScrubPointerDown($event, laneEl)"
                  (pointermove)="onScrubPointerMove($event)"
                  (pointerup)="onScrubPointerUp($event)"
                  (pointercancel)="onScrubPointerUp($event)"
                >
                  @for (tick of rulerTicks(); track tick) {
                    <span
                      class="absolute inset-y-0 w-px bg-[#242a36] pointer-events-none"
                      [style.left.%]="framePercent(tick)"
                    ></span>
                  }
                  <span
                    class="absolute inset-y-0 w-0.5 bg-[#4f7cff]/85 -translate-x-1/2 pointer-events-none z-10"
                    [style.left.%]="framePercent(store.currentFrame())"
                  ></span>
                  @for (kf of track.frames; track kf.frame) {
                    <button
                      type="button"
                      (pointerdown)="onKeyframePointerDown($event, track.objectId, kf.frame, laneEl)"
                      (pointermove)="onKeyframePointerMove($event)"
                      (pointerup)="onKeyframePointerUp($event)"
                      (pointercancel)="onKeyframePointerUp($event)"
                      [class.bg-[#4f7cff]]="kf.frame === store.currentFrame()"
                      [class.bg-[#ff9b3d]]="kf.frame !== store.currentFrame() && kf.interpolation === 'bezier'"
                      [class.bg-[#5ec491]]="kf.frame !== store.currentFrame() && kf.interpolation === 'linear'"
                      [class.bg-[#b591e0]]="kf.frame !== store.currentFrame() && kf.interpolation === 'constant'"
                      [class.scale-125]="isDraggingKey(track.objectId, kf.frame)"
                      [class.ring-1]="isDraggingKey(track.objectId, kf.frame)"
                      [class.ring-white]="isDraggingKey(track.objectId, kf.frame)"
                      class="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rotate-45 border border-[#12141a] hover:scale-125 transition-transform cursor-grab active:cursor-grabbing z-20 touch-none"
                      [style.left.%]="framePercent(kf.frame)"
                      [title]="track.name + ' · Frame ' + kf.frame + ' (' + kf.interpolation + ') — Drag to move'"
                      [attr.aria-label]="'Drag keyframe at frame ' + kf.frame"
                    ></button>
                  }
                </div>
              </div>
            } @empty {
              <div class="px-3 py-6 text-[11px] text-[#7c8598] text-center">
                No animated objects yet. Select an object and press <span class="font-mono text-[#c5ccd8]">I</span> or click <span class="text-[#ff9b3d]">Key</span>.
              </div>
            }
          </div>
        }
      </div>

      <!-- Quiet Blender-Style Status Bar -->
      <div class="h-5 px-3 bg-[#15171c] flex items-center justify-between gap-4 text-[10.5px] text-[#838ca0]">
        <div class="flex items-center gap-2 truncate">
          @if (store.editorMode() === 'edit') {
            <span class="hidden md:inline">Ctrl+Drag / B Box · Alt+A None · E Extrude · I Inset · ^B Bevel · ^R Cut · F Fill · ⌥M Split · P Separate · U Unwrap · ⌥S Fatten</span>
            <span class="md:hidden">Ctrl+Drag Box · E Extrude · ^B Bevel · F Fill</span>
          } @else {
            <span class="hidden md:inline">Ctrl+Drag / B Box · G Move · R Rotate · S Scale · Tab Edit · ⇧A Add · I Key · Drag Ruler/Keys · F3 Search</span>
            <span class="md:hidden">Ctrl+Drag Box · Tab Edit · I Key · F3 Search</span>
          }
        </div>

        <div class="flex items-center gap-2 font-mono tabular-nums shrink-0 text-[10px]">
          <span>{{ store.sceneStats().objects }} obj</span>
          <span aria-hidden="true">·</span>
          <span>{{ store.sceneStats().vertices }} verts</span>
          <span aria-hidden="true">·</span>
          <span>{{ store.sceneStats().faces }} tris</span>
          @if (store.keyframes().length > 0) {
            <span aria-hidden="true" class="hidden sm:inline">·</span>
            <span class="hidden sm:inline text-[#ff9b3d]">{{ store.keyframes().length }} keys</span>
          }
          @if (store.activeObject(); as active) {
            <span aria-hidden="true" class="hidden sm:inline">·</span>
            <span class="hidden sm:inline font-sans text-[#c5ccd8] max-w-[120px] truncate">{{ active.name }}</span>
          }
        </div>
      </div>
    </footer>
  `,
})
export class TimelineBar {
  readonly store = inject(SceneStore);

  readonly dopeSheetHeight = signal(124);
  readonly draggedKeyBadge = signal<number | null>(null);
  private readonly activeKeyDragState = signal<{ objectId: string | null; frame: number } | null>(null);

  private scrubTrackEl: HTMLElement | null = null;
  private activeKeyDrag: ActiveKeyDrag | null = null;
  private resizeStartY = 0;
  private resizeStartHeight = 124;
  private isResizingDope = false;

  readonly uniqueKeyframeFrames = computed(() => {
    const activeId = this.store.activeId();
    const list = this.store.keyframes();
    const filtered = activeId ? list.filter((k) => k.objectId === activeId) : list;
    return Array.from(new Set(filtered.map((k) => k.frame))).sort((a, b) => a - b);
  });

  readonly hasActiveKeyframe = computed(() => {
    const activeId = this.store.activeId();
    if (!activeId) return false;
    const frame = this.store.currentFrame();
    return this.store.keyframes().some((k) => k.objectId === activeId && k.frame === frame);
  });

  readonly rulerStep = computed(() => {
    const span = Math.max(1, this.store.totalFrames() - this.store.startFrame());
    return span <= 30 ? 5 : span <= 80 ? 10 : span <= 200 ? 20 : span <= 500 ? 50 : 100;
  });

  readonly rulerTicks = computed<number[]>(() => {
    const start = this.store.startFrame();
    const end = this.store.totalFrames();
    const step = this.rulerStep();
    const ticks: number[] = [start];
    const first = Math.ceil(start / step) * step;
    for (let f = first; f < end; f += step) {
      if (f > start && end - f >= step * 0.35) ticks.push(f);
    }
    if (end > start) ticks.push(end);
    return ticks;
  });

  readonly minorTicks = computed<number[]>(() => {
    const start = this.store.startFrame();
    const end = this.store.totalFrames();
    const step = Math.max(1, Math.floor(this.rulerStep() / 4));
    const ticks: number[] = [];
    const first = Math.ceil(start / step) * step;
    for (let f = first; f < end && ticks.length < 120; f += step) {
      ticks.push(f);
    }
    return ticks;
  });

  readonly timecode = computed(() => {
    const fps = Math.max(1, this.store.fps());
    const rel = Math.max(0, this.store.currentFrame() - this.store.startFrame());
    const totalSec = rel / fps;
    const mins = Math.floor(totalSec / 60);
    const secs = Math.floor(totalSec % 60);
    const remFrames = rel % fps;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(remFrames).padStart(2, '0')}`;
  });

  readonly dopeTracks = computed<DopeTrack[]>(() => {
    const objs = this.store.objects();
    const kfs = this.store.keyframes();
    const activeId = this.store.activeId();
    const defaultInterp = this.store.keyframeInterpolation();

    const byObj = new Map<string, { frame: number; interpolation: KeyframeInterpolation }[]>();
    for (const k of kfs) {
      const arr = byObj.get(k.objectId) ?? [];
      arr.push({ frame: k.frame, interpolation: k.interpolation ?? defaultInterp });
      byObj.set(k.objectId, arr);
    }

    return objs
      .filter((o) => o.id === activeId || byObj.has(o.id))
      .map((o) => ({
        objectId: o.id,
        name: o.name,
        isActive: o.id === activeId,
        frames: (byObj.get(o.id) ?? []).sort((a, b) => a.frame - b.frame),
      }));
  });

  framePercent(frame: number): number {
    const start = this.store.startFrame();
    const end = Math.max(start + 1, this.store.totalFrames());
    const pct = ((frame - start) / (end - start)) * 100;
    return Math.max(0, Math.min(100, pct));
  }

  private clientXToFrame(clientX: number, trackEl: HTMLElement): number {
    const rect = trackEl.getBoundingClientRect();
    if (rect.width <= 0) return this.store.startFrame();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const start = this.store.startFrame();
    const end = this.store.totalFrames();
    return Math.round(start + ratio * (end - start));
  }

  isDraggingKey(objectId: string | null, frame: number): boolean {
    const state = this.activeKeyDragState();
    return state !== null && state.objectId === objectId && state.frame === frame;
  }

  onScrubPointerDown(event: PointerEvent, trackEl: HTMLElement): void {
    if (event.button !== 0) return;
    event.preventDefault();
    this.scrubTrackEl = trackEl;
    trackEl.setPointerCapture(event.pointerId);
    this.store.setFrame(this.clientXToFrame(event.clientX, trackEl));
  }

  onScrubPointerMove(event: PointerEvent): void {
    if (!this.scrubTrackEl) return;
    this.store.setFrame(this.clientXToFrame(event.clientX, this.scrubTrackEl));
  }

  onScrubPointerUp(event: PointerEvent): void {
    if (!this.scrubTrackEl) return;
    if (this.scrubTrackEl.hasPointerCapture(event.pointerId)) {
      this.scrubTrackEl.releasePointerCapture(event.pointerId);
    }
    this.scrubTrackEl = null;
  }

  onKeyframePointerDown(
    event: PointerEvent,
    objectId: string | null,
    frame: number,
    trackEl: HTMLElement,
  ): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    this.activeKeyDrag = {
      objectId,
      currentFrame: frame,
      startX: event.clientX,
      moved: false,
      undoRecorded: false,
      trackEl,
    };
    this.activeKeyDragState.set({ objectId, frame });
  }

  onKeyframePointerMove(event: PointerEvent): void {
    const drag = this.activeKeyDrag;
    if (!drag) return;
    event.stopPropagation();
    if (!drag.moved && Math.abs(event.clientX - drag.startX) < 3) return;
    drag.moved = true;

    const nextFrame = this.clientXToFrame(event.clientX, drag.trackEl);
    this.draggedKeyBadge.set(nextFrame);
    if (nextFrame !== drag.currentFrame) {
      if (!drag.undoRecorded) {
        this.store.beginKeyframeDragUndo();
        drag.undoRecorded = true;
      }
      const movedTo = this.store.moveKeyframe(drag.objectId, drag.currentFrame, nextFrame);
      drag.currentFrame = movedTo;
      this.activeKeyDragState.set({ objectId: drag.objectId, frame: movedTo });
      this.store.setFrame(movedTo);
    }
  }

  onKeyframePointerUp(event: PointerEvent): void {
    const drag = this.activeKeyDrag;
    if (!drag) return;
    event.stopPropagation();
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) {
      target.releasePointerCapture(event.pointerId);
    }
    if (!drag.moved) {
      this.store.setFrame(drag.currentFrame);
    } else if (drag.undoRecorded) {
      this.store.notify(`Moved keyframe to F${drag.currentFrame}`);
    }
    this.activeKeyDrag = null;
    this.activeKeyDragState.set(null);
    this.draggedKeyBadge.set(null);
  }

  onResizePointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    this.isResizingDope = true;
    this.resizeStartY = event.clientY;
    this.resizeStartHeight = this.store.dopeSheetOpen() ? this.dopeSheetHeight() : 28;
  }

  onResizePointerMove(event: PointerEvent): void {
    if (!this.isResizingDope) return;
    const next = Math.round(this.resizeStartHeight + (this.resizeStartY - event.clientY));
    if (next < 54) {
      if (this.store.dopeSheetOpen()) this.store.dopeSheetOpen.set(false);
    } else {
      if (!this.store.dopeSheetOpen()) this.store.dopeSheetOpen.set(true);
      this.dopeSheetHeight.set(Math.max(64, Math.min(340, next)));
    }
  }

  onResizePointerUp(event: PointerEvent): void {
    if (!this.isResizingDope) return;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) {
      target.releasePointerCapture(event.pointerId);
    }
    this.isResizingDope = false;
  }

  toggleAutoKey(): void {
    const next = !this.store.autoKeying();
    this.store.autoKeying.set(next);
    this.store.notify(next ? 'Auto Keying enabled' : 'Auto Keying disabled');
  }

  onFrameInput(event: Event): void {
    const val = parseInt((event.target as HTMLInputElement).value, 10);
    if (!Number.isNaN(val)) {
      this.store.setFrame(val);
    }
  }

  onRangeInput(which: 'start' | 'end', event: Event): void {
    const val = parseInt((event.target as HTMLInputElement).value, 10);
    if (Number.isNaN(val)) return;
    if (which === 'start') {
      this.store.setFrameRange(val, this.store.totalFrames());
    } else {
      this.store.setFrameRange(this.store.startFrame(), val);
    }
  }

  onFpsChange(event: Event): void {
    const val = parseInt((event.target as HTMLSelectElement).value, 10);
    if (!Number.isNaN(val)) {
      this.store.setFps(val);
    }
  }

  onInterpChange(event: Event): void {
    const val = (event.target as HTMLSelectElement).value as KeyframeInterpolation;
    this.store.setInterpolation(val);
  }
}
