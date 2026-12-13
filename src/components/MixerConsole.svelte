<script lang="ts">
  import { project } from '../state/project.svelte';
  import RotaryKnob from './ui/RotaryKnob.svelte';
  import CustomSelect from './ui/CustomSelect.svelte';

  const DB_MARKS = [0, -12, -24, -36, -48];

  // Track peak hold values (in dB, updated reactively as meters run)
  let peakHoldMap = $state<Record<string, number>>({});
  let masterPeakDb = $state(-60);

  $effect(() => {
    for (const t of project.tracks) {
      const db = t.level > 0.001 ? Math.min(6, 20 * Math.log10(t.level)) : -60;
      const prev = peakHoldMap[t.id] ?? -60;
      if (db > prev) {
        peakHoldMap[t.id] = db;
      }
    }
    const mDb =
      project.masterLevel > 0.001
        ? Math.min(6, 20 * Math.log10(project.masterLevel))
        : -60;
    if (mDb > masterPeakDb) masterPeakDb = mDb;
  });

  function resetPeak(trackId: string) {
    peakHoldMap[trackId] = -60;
  }

  function dbToFaderNorm(db: number): number {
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

  function formatDb(db: number): string {
    if (db <= -59.5) return '-∞';
    return `${db > 0 ? '+' : ''}${db.toFixed(1)}`;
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

  let routingOptions = $derived([
    { value: '', label: 'Master' },
    ...project.groupTracks.map((g) => ({ value: g.id, label: g.name })),
  ]);
</script>

<div class="mixer-console">
  <div class="strips-scroll">
    {#each project.tracks as track, idx (track.id)}
      {@const selected = project.selectedTrackIds.includes(track.id) || project.selectedTrackId === track.id}
      {@const isGroup = track.type === 'group'}
      {@const peakDb = peakHoldMap[track.id] ?? -60}
      {@const isHot = peakDb >= -0.2}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="channel-strip"
        class:selected
        class:is-group={isGroup}
        onclick={() => project.selectTrack(track.id, 'single')}
      >
        <!-- 1. Color-coded Track Title Bar (Image 1 #7) -->
        <div class="strip-top-bar" style:background={track.color}>
          <span class="strip-title" title={track.name}>{track.name}</span>
          <span class="strip-type mono">
            {isGroup ? 'GRP' : track.type === 'drums' ? 'DRM' : track.type === 'instrument' ? 'MIDI' : 'AUD'}
          </span>
        </div>

        <!-- 2. FX Device Stack (Image 1 #6) -->
        <div class="fx-section" onclick={(e) => e.stopPropagation()}>
          {#each track.effects.slice(0, 3) as fx (fx.id)}
            <button
              class="fx-pill"
              class:off={!fx.enabled}
              onclick={() => project.openTrackFx(track.id)}
              title={`${fx.name} — Click to edit FX rack`}
            >
              <span class="fx-dot" class:on={fx.enabled}></span>
              <span class="fx-text">{fx.name}</span>
            </button>
          {/each}
          {#if track.effects.length > 3}
            <button
              class="fx-more mono"
              onclick={() => project.openTrackFx(track.id)}
            >
              +{track.effects.length - 3} more
            </button>
          {/if}
          <button
            class="fx-add"
            onclick={() => project.openTrackFx(track.id)}
            title="Add / Edit Effects on {track.name}"
          >
            + Add FX
          </button>
        </div>

        <!-- 3. Output Routing (Image 1 #5) -->
        {#if !isGroup}
          <div class="routing-section" onclick={(e) => e.stopPropagation()}>
            <span class="micro-lbl">OUT</span>
            <CustomSelect
              value={track.groupId ?? ''}
              options={routingOptions}
              compact
              onchange={(v) => project.setTrackGroup(track.id, v || undefined)}
            />
          </div>
        {:else}
          <div class="routing-section group-bus-tag">
            <span class="micro-lbl">OUT</span>
            <span class="bus-out mono">Master Bus</span>
          </div>
        {/if}

        <!-- 4. Peak & Volume Readouts + Meter + dB Scale + Fader (Image 1 #3) -->
        <div class="mixer-main">
          <div class="left-col">
            <button
              class="readout-box peak mono"
              class:hot={isHot}
              onclick={(e) => {
                e.stopPropagation();
                resetPeak(track.id);
              }}
              title="Peak Hold (click to reset)"
            >
              <span class="r-lbl">Peak</span>
              <span class="r-val">{formatDb(peakDb)}</span>
            </button>

            <div class="readout-box mono" title="Volume (dB)">
              <span class="r-lbl">Vol</span>
              <span class="r-val">{formatDb(track.volumeDb)}</span>
            </div>

            <div class="pan-box" onclick={(e) => e.stopPropagation()}>
              <RotaryKnob
                value={track.pan}
                min={-1}
                max={1}
                step={0.02}
                defaultValue={0}
                size={28}
                bipolar
                accent={track.color}
                formatValue={formatPan}
                onchange={(v) => project.setTrackPan(track.id, v)}
              />
              <span class="pan-val mono">{formatPan(track.pan)}</span>
            </div>

            <!-- Activator (numbered like Ableton), Solo, Arm -->
            <div class="controls-stack">
              <button
                class="ctrl-btn activator mono"
                class:active={!track.mute}
                style:--act-color={track.color}
                onclick={(e) => {
                  e.stopPropagation();
                  project.toggleTrackMute(track.id);
                }}
                title={track.mute ? 'Unmute Track' : 'Mute Track'}
              >
                {idx + 1}
              </button>
              <div class="sa-row">
                <button
                  class="ctrl-btn solo"
                  class:solo-on={track.solo}
                  onclick={(e) => {
                    e.stopPropagation();
                    project.toggleTrackSolo(track.id);
                  }}
                  title="Solo"
                >
                  S
                </button>
                {#if !isGroup}
                  <button
                    class="ctrl-btn arm"
                    class:arm-on={track.armed}
                    onclick={(e) => {
                      e.stopPropagation();
                      project.toggleTrackArm(track.id);
                    }}
                    title="Arm for Recording"
                  >
                    ●
                  </button>
                {/if}
              </div>
            </div>
          </div>

          <!-- Meter + dB Scale + Draggable Fader Triangle -->
          <div class="meter-fader-col">
            <div class="meter-track">
              <div
                class="meter-fill"
                style:height={`${Math.round(track.level * 100)}%`}
                class:hot={track.level > 0.85}
              ></div>
              {#if peakDb > -59}
                <div
                  class="peak-line"
                  class:hot={isHot}
                  style:bottom={`${Math.max(0, Math.min(99, dbToFaderNorm(peakDb) * 100))}%`}
                ></div>
              {/if}
            </div>

            <div class="db-scale mono">
              {#each DB_MARKS as mark}
                <span style:bottom={`${dbToFaderNorm(mark) * 100}%`}>
                  {mark === 0 ? '0' : Math.abs(mark)}
                </span>
              {/each}
              <span style:bottom="0%">∞</span>
            </div>

            <!-- Vertical Fader Rail with Ableton Triangle Marker -->
            <div
              class="fader-rail"
              onpointerdown={(e) => {
                e.stopPropagation();
                startVerticalFader(e, (db) => project.setTrackVolumeDb(track.id, db));
              }}
              ondblclick={(e) => {
                e.stopPropagation();
                project.setTrackVolumeDb(track.id, 0);
              }}
              title="Drag to set volume, double-click to reset to 0 dB"
            >
              <div class="fader-groove"></div>
              <div
                class="fader-triangle"
                style:bottom={`calc(${dbToFaderNorm(track.volumeDb) * 100}% - 6px)`}
                style:border-right-color={track.color}
              ></div>
            </div>
          </div>
        </div>
      </div>
    {/each}
  </div>

  <!-- Dedicated Master Channel Strip (Image 1 #12) -->
  <div class="channel-strip master-strip">
    <div class="strip-top-bar master-bar">
      <span class="strip-title">Master</span>
      <span class="strip-type mono">LIM</span>
    </div>

    <div class="fx-section master-fx">
      <div class="fx-pill static">
        <span class="fx-dot on"></span>
        <span class="fx-text">Limiter (-1 dB)</span>
      </div>
    </div>

    <div class="routing-section group-bus-tag">
      <span class="micro-lbl">OUT</span>
      <span class="bus-out mono">Main 1/2</span>
    </div>

    <div class="mixer-main">
      <div class="left-col">
        <button
          class="readout-box peak mono"
          class:hot={masterPeakDb >= -0.2}
          onclick={() => (masterPeakDb = -60)}
          title="Master Peak Hold (click to reset)"
        >
          <span class="r-lbl">Peak</span>
          <span class="r-val">{formatDb(masterPeakDb)}</span>
        </button>

        <div class="readout-box mono">
          <span class="r-lbl">Vol</span>
          <span class="r-val">{formatDb(project.masterVolumeDb)}</span>
        </div>

        <div class="pan-box master-out-info">
          <span class="micro-lbl">STEREO</span>
          <span class="pan-val mono">OUT</span>
        </div>

        <div class="controls-stack">
          <button
            class="ctrl-btn master-mute"
            class:mute-active={project.masterMute}
            onclick={() => project.toggleMasterMute()}
          >
            {project.masterMute ? 'MUTED' : 'ON'}
          </button>
        </div>
      </div>

      <div class="meter-fader-col">
        <div class="meter-track wide">
          <div
            class="meter-fill"
            style:height={`${Math.round(project.masterLevel * 100)}%`}
            class:hot={project.masterLevel > 0.85}
          ></div>
          {#if masterPeakDb > -59}
            <div
              class="peak-line"
              class:hot={masterPeakDb >= -0.2}
              style:bottom={`${Math.max(0, Math.min(99, dbToFaderNorm(masterPeakDb) * 100))}%`}
            ></div>
          {/if}
        </div>

        <div class="db-scale mono">
          {#each DB_MARKS as mark}
            <span style:bottom={`${dbToFaderNorm(mark) * 100}%`}>
              {mark === 0 ? '0' : Math.abs(mark)}
            </span>
          {/each}
          <span style:bottom="0%">∞</span>
        </div>

        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="fader-rail"
          onpointerdown={(e) =>
            startVerticalFader(e, (db) => project.setMasterVolumeDb(db))}
          ondblclick={() => project.setMasterVolumeDb(0)}
          title="Master Volume (double-click to reset to 0 dB)"
        >
          <div class="fader-groove"></div>
          <div
            class="fader-triangle master-tri"
            style:bottom={`calc(${dbToFaderNorm(project.masterVolumeDb) * 100}% - 6px)`}
          ></div>
        </div>
      </div>
    </div>
  </div>
</div>

<style>
  .mixer-console {
    display: flex;
    width: 100%;
    height: 100%;
    gap: 8px;
    overflow: hidden;
  }

  .strips-scroll {
    flex: 1;
    display: flex;
    gap: 6px;
    overflow-x: auto;
    overflow-y: hidden;
    padding-bottom: 2px;
  }

  .channel-strip {
    width: 126px;
    flex-shrink: 0;
    background: var(--bg-panel);
    border-radius: var(--radius-sm);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    cursor: pointer;
    transition: background 0.14s ease, box-shadow 0.14s ease;
  }

  .channel-strip:hover {
    background: var(--bg-elevated);
  }

  .channel-strip.selected {
    background: var(--bg-elevated);
    box-shadow: inset 0 0 0 1px rgba(235, 220, 255, 0.25);
  }

  .channel-strip.is-group {
    background: #252130;
  }

  .master-strip {
    width: 132px;
    background: #221e2b;
    cursor: default;
    box-shadow: inset 0 0 0 1px var(--border-subtle);
  }

  /* 1. Color-coded header bar */
  .strip-top-bar {
    height: 24px;
    padding: 0 7px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    color: #ffffff;
    flex-shrink: 0;
  }

  .master-bar {
    background: linear-gradient(90deg, var(--accent-green), var(--accent-blue));
  }

  .strip-title {
    font-size: 10.5px;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .strip-type {
    font-size: 8px;
    font-weight: 700;
    opacity: 0.72;
    flex-shrink: 0;
  }

  /* 2. FX Stack */
  .fx-section {
    padding: 5px 6px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-height: 48px;
    max-height: 76px;
    overflow: hidden;
    border-bottom: none;
  }

  .fx-pill {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 17px;
    padding: 0 5px;
    border-radius: 4px;
    background: var(--bg-input);
    font-size: 9.5px;
    color: var(--text-primary);
    text-align: left;
  }

  .fx-pill:hover:not(.static) {
    background: var(--bg-hover);
  }

  .fx-pill.off {
    opacity: 0.45;
  }

  .fx-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--text-muted);
    flex-shrink: 0;
  }

  .fx-dot.on {
    background: var(--accent-green);
  }

  .fx-text {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fx-more {
    font-size: 8.5px;
    color: var(--text-muted);
    text-align: left;
    padding: 0 4px;
  }

  .fx-add {
    font-size: 9px;
    font-weight: 600;
    color: var(--text-muted);
    text-align: left;
    padding: 2px 4px;
    border-radius: 4px;
  }

  .fx-add:hover {
    color: var(--accent-blue);
    background: var(--accent-blue-soft);
  }

  /* 3. Routing */
  .routing-section {
    padding: 4px 6px;
    display: flex;
    align-items: center;
    gap: 4px;
    border-bottom: none;
    flex-shrink: 0;
  }

  .routing-section :global(.select-trigger) {
    height: 20px !important;
    font-size: 9.5px !important;
    padding: 0 5px !important;
    border-radius: 4px !important;
  }

  .micro-lbl {
    font-size: 8px;
    font-weight: 700;
    color: var(--text-muted);
    letter-spacing: 0.04em;
    flex-shrink: 0;
  }

  .group-bus-tag {
    height: 28px;
    justify-content: space-between;
  }

  .bus-out {
    font-size: 9.5px;
    color: var(--accent-green);
  }

  /* 4. Main Mixer Section */
  .mixer-main {
    flex: 1;
    min-height: 0;
    display: flex;
    padding: 6px;
    gap: 6px;
  }

  .left-col {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 4px;
  }

  .readout-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--bg-root);
    border-radius: 5px;
    padding: 2px 5px;
    font-size: 9.5px;
    color: var(--text-primary);
  }

  .readout-box.peak.hot {
    background: var(--accent-amber);
    color: var(--text-inverse);
  }

  .r-lbl {
    font-size: 8px;
    color: var(--text-muted);
  }

  .readout-box.peak.hot .r-lbl {
    color: var(--text-inverse);
  }

  .r-val {
    font-weight: 600;
  }

  .pan-box {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
  }

  .master-out-info {
    padding: 6px 0;
  }

  .pan-val {
    font-size: 8.5px;
    color: var(--text-muted);
  }

  .controls-stack {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .sa-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3px;
  }

  .ctrl-btn {
    height: 19px;
    border-radius: 4px;
    background: var(--bg-input);
    font-size: 9.5px;
    font-weight: 700;
    color: var(--text-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .ctrl-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .ctrl-btn.activator.active {
    background: var(--act-color, var(--accent-amber));
    color: var(--text-inverse);
  }

  .ctrl-btn.solo-on {
    background: var(--accent-blue);
    color: var(--text-inverse);
  }

  .ctrl-btn.arm-on {
    background: var(--accent-red);
    color: var(--text-inverse);
  }

  .ctrl-btn.master-mute {
    background: var(--accent-green-soft);
    color: var(--accent-green);
  }

  .ctrl-btn.master-mute.mute-active {
    background: var(--accent-red);
    color: var(--text-inverse);
  }

  /* Meter + dB Scale + Triangle Fader */
  .meter-fader-col {
    width: 44px;
    flex-shrink: 0;
    display: flex;
    align-items: stretch;
    gap: 3px;
    padding: 2px 0;
  }

  .meter-track {
    width: 8px;
    position: relative;
    background: var(--bg-root);
    border-radius: 4px;
    display: flex;
    align-items: flex-end;
    overflow: hidden;
  }

  .meter-track.wide {
    width: 10px;
  }

  .meter-fill {
    width: 100%;
    background: linear-gradient(
      to top,
      #8fdcae 0%,
      #a8e6c1 68%,
      #ffd98e 88%,
      #ff8fa6 100%
    );
    transition: height 0.04s linear;
  }

  .meter-fill.hot {
    background: var(--accent-red);
  }

  .peak-line {
    position: absolute;
    left: 0;
    right: 0;
    height: 2px;
    background: rgba(255, 255, 255, 0.8);
  }

  .peak-line.hot {
    background: var(--accent-amber);
  }

  .db-scale {
    position: relative;
    width: 14px;
    font-size: 7.5px;
    color: var(--text-muted);
    user-select: none;
  }

  .db-scale span {
    position: absolute;
    left: 0;
    transform: translateY(50%);
    line-height: 1;
  }

  .fader-rail {
    position: relative;
    width: 16px;
    cursor: ns-resize;
    display: flex;
    justify-content: center;
  }

  .fader-groove {
    width: 2px;
    height: 100%;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.14);
  }

  .fader-triangle {
    position: absolute;
    right: 1px;
    width: 0;
    height: 0;
    border-top: 6px solid transparent;
    border-bottom: 6px solid transparent;
    border-right: 10px solid var(--accent-amber);
    pointer-events: none;
    filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.5));
  }

  .fader-triangle.master-tri {
    border-right-color: var(--accent-green);
  }
</style>
