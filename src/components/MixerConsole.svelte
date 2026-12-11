<script lang="ts">
  import { project } from '../state/project.svelte';
  import RotaryKnob from './ui/RotaryKnob.svelte';

  function dbToFaderNorm(db: number): number {
    // Map -60..+6 dB to 0..1 with slightly finer resolution near 0 dB
    const clamped = Math.max(-60, Math.min(6, db));
    return (clamped + 60) / 66;
  }

  function faderNormToDb(norm: number): number {
    const clamped = Math.max(0, Math.min(1, norm));
    return Math.round((clamped * 66 - 60) * 2) / 2;
  }

  function formatPan(p: number): string {
    if (Math.abs(p) < 0.02) return 'C';
    return p < 0 ? `${Math.round(Math.abs(p) * 100)}L` : `${Math.round(p * 100)}R`;
  }

  function startVerticalFader(
    e: PointerEvent,
    onChangeDb: (db: number) => void,
  ) {
    if (e.button !== 0) return;
    const trackEl = e.currentTarget as HTMLElement;
    trackEl.setPointerCapture(e.pointerId);

    const update = (clientY: number) => {
      const rect = trackEl.getBoundingClientRect();
      const norm = 1 - (clientY - rect.top) / rect.height;
      onChangeDb(faderNormToDb(norm));
    };

    update(e.clientY);

    const onMove = (ev: PointerEvent) => update(ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }
</script>

<div class="mixer-console">
  <div class="strips-scroll">
    {#each project.tracks as track (track.id)}
      {@const selected = project.selectedTrackId === track.id}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="channel-strip"
        class:selected
        onclick={() => project.selectTrack(track.id)}
      >
        <div class="top-accent" style:background={track.color}></div>

        <div class="strip-header">
          <span class="strip-title" title={track.name}>{track.name}</span>
          <button
            class="fx-badge mono"
            class:has-fx={track.effects.length > 0}
            onclick={(e) => {
              e.stopPropagation();
              project.openTrackFx(track.id);
            }}
            title="Open Track FX Chain"
          >
            {track.effects.length > 0 ? `${track.effects.length} FX` : '+ FX'}
          </button>
        </div>

        <div class="pan-section">
          <RotaryKnob
            value={track.pan}
            min={-1}
            max={1}
            step={0.02}
            defaultValue={0}
            size={30}
            bipolar
            accent={track.color}
            formatValue={formatPan}
            onchange={(v) => project.setTrackPan(track.id, v)}
          />
        </div>

        <div class="fader-meter-row">
          <!-- Custom Vertical Fader -->
          <div
            class="fader-track"
            onpointerdown={(e) => {
              e.stopPropagation();
              startVerticalFader(e, (db) => project.setTrackVolumeDb(track.id, db));
            }}
            ondblclick={(e) => {
              e.stopPropagation();
              project.setTrackVolumeDb(track.id, 0);
            }}
            title="Drag to adjust volume, double-click to reset to 0 dB"
          >
            <div class="fader-zero-mark"></div>
            <div
              class="fader-fill"
              style:height={`${dbToFaderNorm(track.volumeDb) * 100}%`}
              style:background={track.color}
            ></div>
            <div
              class="fader-thumb"
              style:bottom={`calc(${dbToFaderNorm(track.volumeDb) * 100}% - 5px)`}
            ></div>
          </div>

          <!-- Live Level Meter -->
          <div class="meter-track">
            <div
              class="meter-fill"
              style:height={`${Math.round(track.level * 100)}%`}
              class:hot={track.level > 0.85}
            ></div>
          </div>
        </div>

        <div class="db-readout mono">
          {track.volumeDb <= -59.5 ? '-∞' : `${track.volumeDb >= 0 ? '+' : ''}${track.volumeDb.toFixed(1)}`}
        </div>

        <div class="msr-row">
          <button
            class="msr"
            class:mute-on={track.mute}
            onclick={(e) => {
              e.stopPropagation();
              project.toggleTrackMute(track.id);
            }}
          >
            M
          </button>
          <button
            class="msr"
            class:solo-on={track.solo}
            onclick={(e) => {
              e.stopPropagation();
              project.toggleTrackSolo(track.id);
            }}
          >
            S
          </button>
          <button
            class="msr"
            class:arm-on={track.armed}
            onclick={(e) => {
              e.stopPropagation();
              project.toggleTrackArm(track.id);
            }}
          >
            R
          </button>
        </div>
      </div>
    {/each}
  </div>

  <!-- Dedicated Master Channel Strip -->
  <div class="channel-strip master-strip">
    <div class="top-accent master-accent"></div>

    <div class="strip-header">
      <span class="strip-title">Master</span>
      <span class="limiter-badge mono">LIM</span>
    </div>

    <div class="pan-section master-spacer">
      <span class="stereo-tag mono">OUT 1/2</span>
    </div>

    <div class="fader-meter-row">
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="fader-track"
        onpointerdown={(e) =>
          startVerticalFader(e, (db) => project.setMasterVolumeDb(db))}
        ondblclick={() => project.setMasterVolumeDb(0)}
        title="Master Volume (double-click to reset to 0 dB)"
      >
        <div class="fader-zero-mark"></div>
        <div
          class="fader-fill master-fill"
          style:height={`${dbToFaderNorm(project.masterVolumeDb) * 100}%`}
        ></div>
        <div
          class="fader-thumb"
          style:bottom={`calc(${dbToFaderNorm(project.masterVolumeDb) * 100}% - 5px)`}
        ></div>
      </div>

      <div class="meter-track wide">
        <div
          class="meter-fill"
          style:height={`${Math.round(project.masterLevel * 100)}%`}
          class:hot={project.masterLevel > 0.85}
        ></div>
      </div>
    </div>

    <div class="db-readout mono">
      {project.masterVolumeDb <= -59.5
        ? '-∞'
        : `${project.masterVolumeDb >= 0 ? '+' : ''}${project.masterVolumeDb.toFixed(1)}`}
    </div>

    <div class="msr-row">
      <button
        class="msr master-mute"
        class:mute-on={project.masterMute}
        onclick={() => project.toggleMasterMute()}
      >
        {project.masterMute ? 'MUTED' : 'MUTE'}
      </button>
    </div>
  </div>
</div>

<style>
  .mixer-console {
    display: flex;
    width: 100%;
    height: 100%;
    gap: 10px;
    overflow: hidden;
  }

  .strips-scroll {
    flex: 1;
    display: flex;
    gap: 8px;
    overflow-x: auto;
    overflow-y: hidden;
    padding-bottom: 2px;
  }

  .channel-strip {
    width: 96px;
    flex-shrink: 0;
    background: var(--bg-panel);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 0 8px 8px 8px;
    gap: 6px;
    overflow: hidden;
    cursor: pointer;
    transition: border-color 0.12s ease, background 0.12s ease;
  }

  .channel-strip:hover {
    background: var(--bg-elevated);
  }

  .channel-strip.selected {
    border-color: var(--border-strong);
    background: var(--bg-elevated);
  }

  .master-strip {
    width: 104px;
    background: #1e1e24;
    border-color: var(--border-default);
    cursor: default;
  }

  .top-accent {
    width: calc(100% + 16px);
    height: 3px;
    flex-shrink: 0;
  }

  .master-accent {
    background: var(--accent-green);
  }

  .strip-header {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }

  .strip-title {
    font-size: 11px;
    font-weight: 600;
    color: var(--text-primary);
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fx-badge {
    font-size: 9px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    background: var(--bg-input);
    color: var(--text-muted);
    border: 1px solid var(--border-subtle);
  }

  .fx-badge:hover {
    color: var(--text-primary);
    border-color: var(--border-default);
  }

  .fx-badge.has-fx {
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
    border-color: rgba(122, 179, 255, 0.3);
  }

  .limiter-badge {
    font-size: 9px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    background: var(--accent-green-soft);
    color: var(--accent-green);
  }

  .pan-section {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 32px;
  }

  .stereo-tag {
    font-size: 10px;
    color: var(--text-muted);
  }

  .fader-meter-row {
    flex: 1;
    min-height: 64px;
    display: flex;
    align-items: stretch;
    justify-content: center;
    gap: 10px;
    width: 100%;
    padding: 2px 0;
  }

  .fader-track {
    width: 18px;
    position: relative;
    background: var(--bg-root);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    cursor: ns-resize;
    display: flex;
    align-items: flex-end;
    justify-content: center;
  }

  .fader-zero-mark {
    position: absolute;
    left: -3px;
    right: -3px;
    bottom: 90.9%;
    height: 1px;
    background: rgba(255, 255, 255, 0.25);
    pointer-events: none;
  }

  .fader-fill {
    width: 6px;
    border-radius: var(--radius-pill);
    opacity: 0.7;
    pointer-events: none;
  }

  .master-fill {
    background: var(--accent-green);
  }

  .fader-thumb {
    position: absolute;
    left: -3px;
    right: -3px;
    height: 10px;
    border-radius: 4px;
    background: #f4f4f6;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
    pointer-events: none;
  }

  .meter-track {
    width: 7px;
    background: var(--bg-root);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    display: flex;
    align-items: flex-end;
    overflow: hidden;
  }

  .meter-track.wide {
    width: 10px;
  }

  .meter-fill {
    width: 100%;
    background: linear-gradient(to top, #5cd87b 0%, #7ce68f 72%, #f4c45d 90%, #f25f5c 100%);
    transition: height 0.04s linear;
  }

  .meter-fill.hot {
    background: var(--accent-red);
  }

  .db-readout {
    font-size: 10px;
    color: var(--text-secondary);
  }

  .msr-row {
    width: 100%;
    display: flex;
    justify-content: center;
    gap: 3px;
  }

  .msr {
    flex: 1;
    height: 20px;
    border-radius: 5px;
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    font-size: 10px;
    font-weight: 700;
    color: var(--text-muted);
  }

  .msr:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .msr.mute-on {
    background: var(--accent-amber);
    color: var(--text-inverse);
    border-color: transparent;
  }

  .msr.solo-on {
    background: var(--accent-blue);
    color: var(--text-inverse);
    border-color: transparent;
  }

  .msr.arm-on {
    background: var(--accent-red);
    color: #fff;
    border-color: transparent;
  }

  .master-mute {
    font-size: 9px;
    letter-spacing: 0.04em;
  }
</style>
