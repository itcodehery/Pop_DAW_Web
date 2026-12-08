<script lang="ts">
  import { project } from '../state/project.svelte';
  import Icons from './Icons.svelte';
</script>

{#if project.bottomPanelOpen}
  <section class="bottom-dock">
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
          <span>Piano Roll</span>
        </button>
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
        <div class="mini-mixer">
          {#each project.tracks as track (track.id)}
            <div class="strip">
              <div class="strip-meter">
                <div
                  class="strip-meter-fill"
                  style:height={`${Math.round(track.level * 100)}%`}
                  style:background={track.level > 0.85 ? 'var(--accent-red)' : track.color}
                ></div>
              </div>
              <div class="strip-db mono">{track.volumeDb.toFixed(0)}dB</div>
              <div class="strip-name">{track.name}</div>
            </div>
          {/each}
          <div class="strip master">
            <div class="strip-meter">
              <div
                class="strip-meter-fill"
                style:height={`${Math.round(project.masterLevel * 100)}%`}
                style:background={project.masterLevel > 0.85 ? 'var(--accent-red)' : 'var(--accent-green)'}
              ></div>
            </div>
            <div class="strip-db mono">{project.masterVolumeDb.toFixed(0)}dB</div>
            <div class="strip-name">Master</div>
          </div>
          <div class="dock-note">Full interactive mixer faders & FX slots arrive in Phase 3.</div>
        </div>
      {:else}
        <div class="dock-placeholder">
          <span>Interactive MIDI Piano Roll & Drum Step Sequencer arrive in Phase 4.</span>
        </div>
      {/if}
    </div>
  </section>
{/if}

<style>
  .bottom-dock {
    height: 200px;
    background: var(--bg-surface);
    border-top: 1px solid var(--border-subtle);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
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
    overflow-x: auto;
    padding: 12px 16px;
    display: flex;
    align-items: center;
  }

  .mini-mixer {
    display: flex;
    align-items: stretch;
    gap: 10px;
    height: 100%;
  }

  .strip {
    width: 72px;
    background: var(--bg-panel);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    padding: 8px 6px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .strip.master {
    border-color: var(--border-default);
    background: var(--bg-elevated);
  }

  .strip-meter {
    width: 8px;
    flex: 1;
    border-radius: var(--radius-pill);
    background: var(--bg-root);
    display: flex;
    align-items: flex-end;
    overflow: hidden;
  }

  .strip-meter-fill {
    width: 100%;
    transition: height 0.04s linear;
  }

  .strip-db {
    font-size: 10px;
    color: var(--text-muted);
  }

  .strip-name {
    font-size: 11px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }

  .dock-note,
  .dock-placeholder {
    font-size: 12px;
    color: var(--text-muted);
    padding: 0 14px;
  }
</style>
