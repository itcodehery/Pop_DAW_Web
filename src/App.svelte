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
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (isEditing) return;

      const mod = e.ctrlKey || e.metaKey;

      if (e.code === 'Space') {
        e.preventDefault();
        void project.togglePlay();
      } else if (e.key === 'Home') {
        e.preventDefault();
        project.rewind();
      } else if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) project.redo();
        else project.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        project.redo();
      } else if (!mod && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        project.toggleLoop();
      } else if (e.shiftKey && e.key === 'Tab') {
        e.preventDefault();
        project.toggleBottomPanel();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (project.selectedClipId) {
          e.preventDefault();
          project.deleteSelectedClip();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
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
