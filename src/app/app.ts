import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Dialogs } from './components/dialogs';
import { Inspector } from './components/inspector';
import { TimelineBar } from './components/timeline-bar';
import { ToolShelf } from './components/tool-shelf';
import { TopBar } from './components/top-bar';
import { Viewport } from './components/viewport';
import { SceneStore } from './engine/scene-store';

@Component({
  selector: 'app-root',
  imports: [TopBar, ToolShelf, Viewport, Inspector, TimelineBar, Dialogs],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:keydown)': 'onKeyDown($event)',
  },
})
export class App {
  readonly store = inject(SceneStore);

  onKeyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const isTyping =
      target !== null &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable);

    if (event.key === 'Escape') {
      if (this.store.activeDialog() !== null) {
        this.store.activeDialog.set(null);
        event.preventDefault();
      } else if (this.store.boxSelectMode()) {
        this.store.boxSelectMode.set(false);
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'F3') {
      event.preventDefault();
      this.store.activeDialog.update((curr) =>
        curr === 'command-palette' ? null : 'command-palette',
      );
      return;
    }

    const mod = event.ctrlKey || event.metaKey;

    if (mod && event.key.toLowerCase() === 's') {
      event.preventDefault();
      this.store.saveProject(true);
      return;
    }

    if (mod && event.key.toLowerCase() === 'z' && !isTyping) {
      event.preventDefault();
      if (event.shiftKey) {
        this.store.redo();
      } else {
        this.store.undo();
      }
      return;
    }

    if (mod && event.key.toLowerCase() === 'y' && !isTyping) {
      event.preventDefault();
      this.store.redo();
      return;
    }

    if (isTyping || this.store.activeDialog() !== null) {
      return;
    }

    if (mod && event.key.toLowerCase() === 'j') {
      event.preventDefault();
      this.store.joinSelected();
      return;
    }

    if (event.shiftKey && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      this.store.activeDialog.set('add-menu');
      return;
    }

    if (event.shiftKey && event.key.toLowerCase() === 'd') {
      event.preventDefault();
      this.store.duplicateSelected();
      return;
    }

    // Numpad camera views
    switch (event.code) {
      case 'Numpad1':
        event.preventDefault();
        this.store.requestCameraPreset(event.ctrlKey ? 'back' : 'front');
        return;
      case 'Numpad3':
        event.preventDefault();
        this.store.requestCameraPreset(event.ctrlKey ? 'left' : 'right');
        return;
      case 'Numpad7':
        event.preventDefault();
        this.store.requestCameraPreset(event.ctrlKey ? 'bottom' : 'top');
        return;
      case 'Numpad5':
        event.preventDefault();
        this.store.toggleOrtho();
        return;
    }

    if (event.key === 'Tab') {
      event.preventDefault();
      this.store.toggleEditMode();
      return;
    }

    if (event.key === ' ') {
      event.preventDefault();
      this.store.togglePlayback();
      return;
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.store.stepFrame(-1);
      return;
    }

    if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.store.stepFrame(1);
      return;
    }

    if (event.altKey && event.key.toLowerCase() === 'a') {
      event.preventDefault();
      this.store.deselectAll();
      return;
    }

    if (event.altKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      this.store.toggleEditXRay();
      return;
    }

    if (event.altKey && event.key.toLowerCase() === 'i' && this.store.editorMode() === 'object') {
      event.preventDefault();
      this.store.deleteKeyframeAtCurrent();
      return;
    }

    const lower = event.key.toLowerCase();

    if (this.store.editorMode() === 'edit') {
      if (mod && lower === 'b') {
        event.preventDefault();
        this.store.bevelSelectedFaces();
        return;
      }
      if (mod && lower === 'r') {
        event.preventDefault();
        this.store.loopCutActive();
        return;
      }
      if (mod && lower === 'i') {
        event.preventDefault();
        this.store.invertSubSelection();
        return;
      }
      if (mod && (event.key === '=' || event.key === '+')) {
        event.preventDefault();
        this.store.growSelection();
        return;
      }
      if (mod && event.key === '-') {
        event.preventDefault();
        this.store.shrinkSelection();
        return;
      }
      if (mod && lower === 'l') {
        event.preventDefault();
        this.store.selectLinked();
        return;
      }
      if (event.altKey && lower === 'm') {
        event.preventDefault();
        this.store.splitInPlaceActive();
        return;
      }
      if (event.altKey && event.shiftKey && lower === 's') {
        event.preventDefault();
        this.store.toSphereSelection();
        return;
      }
      if (event.altKey && lower === 's') {
        event.preventDefault();
        this.store.shrinkFattenActive(1);
        return;
      }
      if (event.shiftKey && lower === 'n') {
        event.preventDefault();
        this.store.recalculateNormalsActive();
        return;
      }
    }

    if (lower === 'g') {
      this.store.transformMode.set('translate');
    } else if (lower === 'r') {
      this.store.transformMode.set('rotate');
    } else if (lower === 's') {
      this.store.transformMode.set('scale');
    } else if (lower === 'q') {
      this.store.transformMode.set('select');
    } else if (lower === 'b' && !mod && !event.altKey) {
      event.preventDefault();
      this.store.boxSelectMode.set(!this.store.boxSelectMode());
      if (this.store.boxSelectMode()) {
        this.store.notify('Box Select armed — drag in viewport (Shift to add)');
      }
    } else if (lower === 'x' || event.key === 'Delete') {
      event.preventDefault();
      this.store.deleteSelected();
    } else if (lower === 'n') {
      this.store.sidebarVisible.update((v) => !v);
    } else if (lower === 'a') {
      event.preventDefault();
      this.store.selectAll();
    } else if (this.store.editorMode() === 'object' && lower === 'i') {
      event.preventDefault();
      this.store.insertKeyframe();
    } else if (this.store.editorMode() === 'edit') {
      if (event.key === '1') this.store.setEditSelectionMode('vertex');
      else if (event.key === '2') this.store.setEditSelectionMode('edge');
      else if (event.key === '3') this.store.setEditSelectionMode('face');
      else if (lower === 'e') {
        event.preventDefault();
        this.store.extrudeSelectedSubElements();
      } else if (lower === 'i') {
        event.preventDefault();
        this.store.insetSelectedFaces();
      } else if (lower === 'm') {
        event.preventDefault();
        this.store.mergeSelectedToCenter();
      } else if (lower === 'l') {
        event.preventDefault();
        this.store.selectLinked();
      } else if (lower === 'f') {
        event.preventDefault();
        this.store.fillSelection();
      } else if (lower === 'p') {
        event.preventDefault();
        this.store.separateSelected();
      } else if (lower === 'u') {
        event.preventDefault();
        this.store.unwrapActiveQuick();
      }
    }
  }
}
