<script lang="ts">
  import { project } from '../state/project.svelte';
  import Icons from './Icons.svelte';

  let listEl = $state<HTMLDivElement | null>(null);

  $effect(() => {
    if (listEl && Math.abs(listEl.scrollTop - project.scrollTop) > 1) {
      listEl.scrollTop = project.scrollTop;
    }
  });

  function onScroll() {
    if (listEl) {
      project.scrollTop = listEl.scrollTop;
    }
  }
</script>

<div class="headers-col">
  <div class="headers-top">
    <span class="col-label">Tracks</span>
    <button
      class="add-btn"
      onclick={() => project.addTrack('audio')}
      title="Add Audio Track"
    >
      <Icons name="plus" size={14} />
    </button>
  </div>

  <div class="headers-list" bind:this={listEl} onscroll={onScroll}>
    {#each project.tracks as track (track.id)}
      {@const selected = project.selectedTrackId === track.id}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="track-header"
        class:selected
        onclick={() => project.selectTrack(track.id)}
      >
        <div class="color-bar" style:background={track.color}></div>

        <div class="track-main">
          <div class="row-top">
            <div class="name-wrap">
              <span class="type-tag mono" class:midi={track.type !== 'audio'}>
                {track.type === 'audio' ? 'AUD' : track.type === 'drums' ? 'DRM' : 'MIDI'}
              </span>
              <span class="track-name" title={track.name}>{track.name}</span>
            </div>
            <button
              class="del-btn"
              onclick={(e) => {
                e.stopPropagation();
                project.removeTrack(track.id);
              }}
              title="Remove Track"
            >
              <Icons name="close" size={12} />
            </button>
          </div>

          <div class="row-controls">
            <div class="msr-group">
              <button
                class="msr-btn"
                class:mute-on={track.mute}
                onclick={(e) => {
                  e.stopPropagation();
                  project.toggleTrackMute(track.id);
                }}
                title="Mute"
              >
                M
              </button>
              <button
                class="msr-btn"
                class:solo-on={track.solo}
                onclick={(e) => {
                  e.stopPropagation();
                  project.toggleTrackSolo(track.id);
                }}
                title="Solo"
              >
                S
              </button>
              <button
                class="msr-btn"
                class:arm-on={track.armed}
                onclick={(e) => {
                  e.stopPropagation();
                  project.toggleTrackArm(track.id);
                }}
                title="Arm for Recording"
              >
                R
              </button>
            </div>

            <input
              class="mini-fader"
              type="range"
              min="-48"
              max="6"
              step="0.5"
              value={track.volumeDb}
              onclick={(e) => e.stopPropagation()}
              oninput={(e) =>
                project.setTrackVolumeDb(track.id, Number((e.target as HTMLInputElement).value))}
              title={`Volume: ${track.volumeDb.toFixed(1)} dB`}
            />
          </div>

          <div class="meter-bar">
            <div
              class="meter-fill"
              style:width={`${Math.round(track.level * 100)}%`}
              style:background={track.level > 0.85 ? 'var(--accent-red)' : track.color}
            ></div>
          </div>
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .headers-col {
    width: var(--track-header-width);
    background: var(--bg-surface);
    border-right: 1px solid var(--border-subtle);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    overflow: hidden;
  }

  .headers-top {
    height: var(--ruler-height);
    padding: 0 12px;
    border-bottom: 1px solid var(--border-subtle);
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
  }

  .col-label {
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-muted);
  }

  .add-btn {
    width: 22px;
    height: 22px;
    border-radius: var(--radius-xs);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
  }

  .add-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .headers-list {
    flex: 1;
    overflow-y: auto;
    overflow-x: hidden;
  }

  .track-header {
    height: var(--track-row-height);
    border-bottom: 1px solid var(--border-subtle);
    display: flex;
    position: relative;
    background: var(--bg-surface);
    transition: background 0.12s ease;
    cursor: pointer;
  }

  .track-header:hover {
    background: var(--bg-panel);
  }

  .track-header.selected {
    background: var(--bg-elevated);
  }

  .color-bar {
    width: 3px;
    flex-shrink: 0;
    opacity: 0.85;
  }

  .track-main {
    flex: 1;
    min-width: 0;
    padding: 9px 10px 8px 10px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .row-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .name-wrap {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    flex: 1;
  }

  .type-tag {
    font-size: 8.5px;
    font-weight: 700;
    letter-spacing: 0.04em;
    padding: 1px 4px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.07);
    color: var(--text-muted);
    flex-shrink: 0;
  }

  .type-tag.midi {
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
  }

  .track-name {
    font-size: 12px;
    font-weight: 600;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .del-btn {
    opacity: 0;
    width: 18px;
    height: 18px;
    border-radius: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-muted);
    transition: opacity 0.12s ease, background 0.12s ease;
  }

  .track-header:hover .del-btn {
    opacity: 1;
  }

  .del-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .row-controls {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .msr-group {
    display: flex;
    gap: 3px;
  }

  .msr-btn {
    width: 21px;
    height: 20px;
    border-radius: 5px;
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    font-size: 10px;
    font-weight: 700;
    color: var(--text-muted);
    transition: background 0.12s ease, color 0.12s ease;
  }

  .msr-btn:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .msr-btn.mute-on {
    background: var(--accent-amber);
    color: var(--text-inverse);
    border-color: transparent;
  }

  .msr-btn.solo-on {
    background: var(--accent-blue);
    color: var(--text-inverse);
    border-color: transparent;
  }

  .msr-btn.arm-on {
    background: var(--accent-red);
    color: #fff;
    border-color: transparent;
  }

  .mini-fader {
    flex: 1;
    min-width: 0;
  }

  .meter-bar {
    height: 3px;
    width: 100%;
    border-radius: var(--radius-pill);
    background: var(--bg-root);
    overflow: hidden;
  }

  .meter-fill {
    height: 100%;
    transition: width 0.04s linear;
  }
</style>
