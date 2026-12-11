<script lang="ts">
  import { onMount } from 'svelte';
  import { project } from './state/project.svelte';
  import TopBar from './components/TopBar.svelte';
  import IconRail from './components/IconRail.svelte';
  import SidePanel from './components/SidePanel.svelte';
  import TrackHeaders from './components/TrackHeaders.svelte';
  import TimelineCanvas from './components/TimelineCanvas.svelte';
  import BottomDock from './components/BottomDock.svelte';

  onMount(() => {
    // Ableton Computer MIDI Keyboard mapping (A-K = C..C octave)
    const QWERTY_NOTE_MAP: Record<string, number> = {
      a: 0,
      w: 1,
      s: 2,
      e: 3,
      d: 4,
      f: 5,
      t: 6,
      g: 7,
      y: 8,
      h: 9,
      u: 10,
      j: 11,
      k: 12,
    };
    const heldQwertyPitches = new Map<string, number>();

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (isEditing) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Computer MIDI Keyboard (QWERTY) when no Ctrl/Alt modifier
      if (!mod && !e.altKey && project.computerMidiEnabled) {
        if (key === 'z') {
          project.qwertyOctave = Math.max(1, project.qwertyOctave - 1);
          project.showToast(`Keyboard Octave: C${project.qwertyOctave}`);
          return;
        }
        if (key === 'x') {
          project.qwertyOctave = Math.min(7, project.qwertyOctave + 1);
          project.showToast(`Keyboard Octave: C${project.qwertyOctave}`);
          return;
        }
        if (key in QWERTY_NOTE_MAP && !e.repeat && !heldQwertyPitches.has(key)) {
          const pitch = (project.qwertyOctave + 1) * 12 + QWERTY_NOTE_MAP[key];
          heldQwertyPitches.set(key, pitch);
          void project.playLiveNoteOn(pitch, 0.85);
          return;
        }
      }

      if (e.code === 'Space') {
        e.preventDefault();
        void project.togglePlay();
      } else if (e.key === 'Home') {
        e.preventDefault();
        project.rewind();
      } else if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) project.redo();
        else project.undo();
      } else if (mod && key === 'y') {
        e.preventDefault();
        project.redo();
      } else if (mod && key === 'e') {
        e.preventDefault();
        project.splitSelectedClipAtPlayhead();
      } else if (mod && key === 'd') {
        e.preventDefault();
        project.duplicateSelectedClip();
      } else if (mod && key === 'c') {
        e.preventDefault();
        project.copySelectedClip();
      } else if (mod && key === 'x') {
        e.preventDefault();
        project.cutSelectedClip();
      } else if (mod && key === 'v') {
        e.preventDefault();
        project.pasteClipAtPlayhead();
      } else if (mod && key === 'l') {
        e.preventDefault();
        project.loopSelectedClip();
      } else if (mod && e.key === '1') {
        e.preventDefault();
        project.narrowGrid();
      } else if (mod && e.key === '2') {
        e.preventDefault();
        project.widenGrid();
      } else if (mod && e.key === '4') {
        e.preventDefault();
        project.snapEnabled = !project.snapEnabled;
        project.showToast(project.snapEnabled ? 'Snap to Grid: On' : 'Snap to Grid: Off');
      } else if (mod && key === 't') {
        e.preventDefault();
        if (e.shiftKey) project.addTrack('instrument', 'MIDI Track');
        else project.addTrack('audio');
      } else if (mod && key === 'b') {
        e.preventDefault();
        project.sidebarOpen = !project.sidebarOpen;
      } else if (mod && e.shiftKey && key === 'm') {
        e.preventDefault();
        project.createMidiClip();
      } else if (mod && key === 'u') {
        e.preventDefault();
        project.quantizeMidiClip();
      } else if (!mod && key === 'm') {
        e.preventDefault();
        project.computerMidiEnabled = !project.computerMidiEnabled;
        project.showToast(
          project.computerMidiEnabled
            ? `QWERTY MIDI: On (Oct C${project.qwertyOctave})`
            : 'QWERTY MIDI: Off',
        );
      } else if (!mod && key === 'l') {
        e.preventDefault();
        project.toggleLoop();
      } else if (!mod && e.key === '0') {
        e.preventDefault();
        project.toggleClipDisabled();
      } else if (!mod && key === 'r') {
        e.preventDefault();
        project.toggleClipReverse();
      } else if (!mod && key === 'b') {
        e.preventDefault();
        project.activeTool = project.activeTool === 'split' ? 'select' : 'split';
        project.showToast(project.activeTool === 'split' ? 'Split Tool' : 'Select Tool');
      } else if (!mod && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        project.zoomIn();
      } else if (!mod && e.key === '-') {
        e.preventDefault();
        project.zoomOut();
      } else if (e.shiftKey && e.key === 'Tab') {
        e.preventDefault();
        project.toggleBottomPanel();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (project.bottomPanelOpen && project.bottomPanelTab === 'pianoRoll' && project.selectedMidiNoteId) {
          e.preventDefault();
          project.deleteSelectedMidiNote();
        } else if (project.selectedClipId || project.selectedMidiClipId) {
          e.preventDefault();
          project.deleteSelectedClip();
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const pitch = heldQwertyPitches.get(key);
      if (pitch !== undefined) {
        heldQwertyPitches.delete(key);
        project.playLiveNoteOff(pitch);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  });
</script>

<div class="studio-shell">
  <TopBar />

  <div class="workspace">
    <IconRail />
    <SidePanel />

    <main class="main-area">
      <div class="arrangement">
        <TrackHeaders />
        <TimelineCanvas />
      </div>
      <BottomDock />
    </main>
  </div>

  {#if project.toastMessage}
    <div class="toast" role="status" aria-live="polite">
      {project.toastMessage}
    </div>
  {/if}
</div>

<style>
  .studio-shell {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--bg-root);
    position: relative;
  }

  .workspace {
    flex: 1;
    min-height: 0;
    display: flex;
  }

  .main-area {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .arrangement {
    flex: 1;
    min-height: 0;
    display: flex;
  }

  .toast {
    position: fixed;
    bottom: 18px;
    right: 18px;
    padding: 8px 14px;
    border-radius: var(--radius-sm);
    background: #f4f4f6;
    color: #111113;
    font-size: 12px;
    font-weight: 600;
    box-shadow: var(--shadow-popover);
    z-index: 100;
    pointer-events: none;
  }
</style>
