<script lang="ts">
  import { project } from '../state/project.svelte';
  import MixerConsole from './MixerConsole.svelte';
  import PianoRoll from './PianoRoll.svelte';
  import BeatMaker from './BeatMaker.svelte';
  import Icons from './Icons.svelte';

  let midiSubView = $state<'piano' | 'beats'>('piano');
  let dockHeight = $state(320);
  let resizing = $state(false);

  $effect(() => {
    if (project.selectedTrack?.type === 'drums') {
      midiSubView = 'beats';
    } else if (project.selectedTrack?.type === 'instrument') {
      midiSubView = 'piano';
    }
  });

  function startResize(e: PointerEvent) {
    if (e.button !== 0) return;
    resizing = true;
    const startY = e.clientY;
    const startH = dockHeight;

    const onMove = (ev: PointerEvent) => {
      const dy = startY - ev.clientY;
      const maxH = Math.floor(window.innerHeight * 0.76);
      dockHeight = Math.max(180, Math.min(maxH, startH + dy));
    };

    const onUp = () => {
      resizing = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }
</script>

{#if project.bottomPanelOpen}
  <section class="bottom-dock" style:height={`${dockHeight}px`}>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="resize-handle"
      class:active={resizing}
      onpointerdown={startResize}
      title="Drag to resize panel"
    >
      <div class="resize-pill"></div>
    </div>

    <div class="dock-header">
      <div class="tabs">
        <button
          class="tab"
          class:active={project.bottomPanelTab === 'mixer'}
          onclick={() => (project.bottomPanelTab = 'mixer')}
        >
          <Icons name="mixer" size={14} />
          <span>Mixer</span>
        </button>
        <button
          class="tab"
          class:active={project.bottomPanelTab === 'pianoRoll'}
          onclick={() => (project.bottomPanelTab = 'pianoRoll')}
        >
          <Icons name="piano" size={14} />
          <span>MIDI Editor</span>
        </button>

        {#if project.bottomPanelTab === 'pianoRoll'}
          <div class="sub-toggle">
            <button
              class="sub-btn"
              class:active={midiSubView === 'piano'}
              onclick={() => (midiSubView = 'piano')}
            >
              Piano Roll
            </button>
            <button
              class="sub-btn"
              class:active={midiSubView === 'beats'}
              onclick={() => (midiSubView = 'beats')}
            >
              Beat Maker
            </button>
          </div>
        {/if}
      </div>

      <button
        class="close-btn"
        onclick={() => (project.bottomPanelOpen = false)}
        title="Close Bottom Panel (Shift+Tab)"
      >
        <Icons name="close" size={14} />
      </button>
    </div>

    <div class="dock-body">
      {#if project.bottomPanelTab === 'mixer'}
        <MixerConsole />
      {:else if midiSubView === 'beats'}
        <BeatMaker />
      {:else}
        <PianoRoll />
      {/if}
    </div>
  </section>
{/if}

<style>
  .bottom-dock {
    background: var(--bg-surface);
    border-top: 1px solid var(--border-subtle);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    position: relative;
  }

  .resize-handle {
    position: absolute;
    top: -4px;
    left: 0;
    right: 0;
    height: 9px;
    cursor: ns-resize;
    z-index: 20;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .resize-pill {
    width: 40px;
    height: 3px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    transition: background 0.12s ease, width 0.12s ease;
  }

  .resize-handle:hover .resize-pill,
  .resize-handle.active .resize-pill {
    background: var(--accent-blue);
    width: 64px;
  }

  .dock-header {
    height: 36px;
    padding: 0 12px;
    border-bottom: 1px solid var(--border-subtle);
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .tabs {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .tab {
    height: 26px;
    padding: 0 10px;
    border-radius: var(--radius-xs);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .tab:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .tab.active {
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-weight: 500;
  }

  .sub-toggle {
    display: inline-flex;
    background: var(--bg-root);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    padding: 2px;
    margin-left: 8px;
  }

  .sub-btn {
    height: 20px;
    padding: 0 9px;
    border-radius: var(--radius-pill);
    font-size: 11px;
    color: var(--text-muted);
  }

  .sub-btn.active {
    background: var(--accent-blue);
    color: var(--text-inverse);
    font-weight: 600;
  }

  .close-btn {
    width: 24px;
    height: 24px;
    border-radius: var(--radius-xs);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-muted);
  }

  .close-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .dock-body {
    flex: 1;
    min-height: 0;
    padding: 10px 14px;
    display: flex;
    align-items: stretch;
  }
</style>
