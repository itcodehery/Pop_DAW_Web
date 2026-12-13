<script lang="ts">
  import { project } from '../state/project.svelte';
  import Icons from './Icons.svelte';
  import NumberField from './ui/NumberField.svelte';
  import FxRack from './FxRack.svelte';
  import InstrumentPanel from './InstrumentPanel.svelte';
  import SoundsPanel from './SoundsPanel.svelte';

  let fileInputEl = $state<HTMLInputElement | null>(null);

  const speedPresets = [0.5, 1.0, 1.5, 2.0];

  function formatSec(sec: number): string {
    const mins = Math.floor(sec / 60);
    const secs = Math.floor(sec % 60);
    const hundredths = Math.floor((sec % 1) * 100);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
  }

  function handleFileImport(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = input.files;
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      void project.importAudioFile(file, project.selectedTrackId ?? undefined, project.positionSeconds);
    }
    input.value = '';
  }

  function dbToPercent(db: number): number {
    // Map -48..+6 dB to 0..100%
    return Math.round(((db + 48) / 54) * 100);
  }

  function percentToDb(pct: number): number {
    return (pct / 100) * 54 - 48;
  }
</script>

{#if project.sidebarOpen}
  <aside class="sidepanel">
    <input
      bind:this={fileInputEl}
      type="file"
      accept="audio/*"
      multiple
      class="hidden-input"
      onchange={handleFileImport}
    />

    <!-- Panel Header -->
    <div class="panel-header">
      <h2 class="panel-title">
        {#if project.sidebarTab === 'add'}
          Add Track
        {:else if project.sidebarTab === 'sounds'}
          Sounds & Packs
        {:else if project.sidebarTab === 'instruments'}
          Instruments
        {:else if project.sidebarTab === 'inspector'}
          Sound Settings
        {:else if project.sidebarTab === 'fx'}
          Track FX
        {:else}
          Studio Settings
        {/if}
      </h2>
      <button
        class="close-btn"
        onclick={() => (project.sidebarOpen = false)}
        title="Collapse Panel"
      >
        <Icons name="close" size={15} />
      </button>
    </div>

    <div class="panel-body">
      <!-- 1. SOUND SETTINGS / CLIP INSPECTOR (Ref 1 & 2 style) -->
      {#if project.sidebarTab === 'inspector'}
        {#if project.selectedClip}
          {@const clip = project.selectedClip}
          <div class="clip-badge">
            <span class="clip-name">{clip.name}</span>
            <button
              class="danger-icon"
              onclick={() => project.deleteSelectedClip()}
              title="Delete Clip"
            >
              <Icons name="trash" size={14} />
            </button>
          </div>

          <section class="group">
            <div class="group-header">
              <div class="group-label">Audio</div>
              <button
                class="mini-action"
                onclick={() => project.normalizeClip(clip.id)}
                title="Normalize clip peak to -0.3 dBFS"
              >
                Normalize
              </button>
            </div>
            <div class="slider-row">
              <span class="row-icon"><Icons name="headphones" size={15} /></span>
              <input
                type="range"
                min="0"
                max="100"
                value={dbToPercent(clip.gainDb)}
                oninput={(e) =>
                  project.updateSelectedClip({
                    gainDb: percentToDb(Number((e.target as HTMLInputElement).value)),
                  })}
              />
              <span class="val mono">{clip.gainDb >= 0 ? '+' : ''}{clip.gainDb.toFixed(1)} dB</span>
            </div>
          </section>

          <section class="group">
            <div class="group-header">
              <div class="group-label">Pitch & Detune</div>
              {#if clip.pitchSemitones !== 0 || clip.detuneCents !== 0}
                <button
                  class="mini-action"
                  onclick={() =>
                    project.updateSelectedClip({ pitchSemitones: 0, detuneCents: 0 })}
                >
                  Reset
                </button>
              {/if}
            </div>
            <div class="unit-pair">
              <NumberField
                value={clip.pitchSemitones}
                min={-24}
                max={24}
                step={1}
                unit="st"
                title="Transpose (semitones)"
                onchange={(v) => project.updateSelectedClip({ pitchSemitones: v })}
              />
              <NumberField
                value={clip.detuneCents}
                min={-50}
                max={50}
                step={1}
                unit="ct"
                title="Fine Detune (cents)"
                onchange={(v) => project.updateSelectedClip({ detuneCents: v })}
              />
            </div>
          </section>

          <section class="group">
            <div class="group-label">Speed</div>
            <div class="pill-row">
              {#each speedPresets as spd}
                <button
                  class="speed-pill mono"
                  class:active={Math.abs(clip.speed - spd) < 0.01}
                  onclick={() => project.updateSelectedClip({ speed: spd })}
                >
                  {spd.toFixed(1)}x
                </button>
              {/each}
            </div>
            <div class="custom-speed-row">
              <span class="sub-label">Custom</span>
              <NumberField
                value={clip.speed}
                min={0.25}
                max={4}
                step={0.05}
                decimals={2}
                unit="x"
                compact
                title="Custom Speed Multiplier"
                onchange={(v) => project.updateSelectedClip({ speed: v })}
              />
            </div>
          </section>

          <section class="group">
            <div class="group-label">Duration</div>
            <div class="range-pair">
              <div class="info-pill mono">{formatSec(clip.startTime)}</div>
              <span class="range-dash">—</span>
              <div class="info-pill mono">{formatSec(clip.startTime + clip.duration)}</div>
            </div>
          </section>

          <section class="group">
            <div class="group-label">Clip Actions</div>
            <div class="action-pill-row">
              <button
                class="mini-pill"
                onclick={() => project.splitSelectedClipAtPlayhead()}
                title="Split at Playhead (Ctrl+E)"
              >
                Split
              </button>
              <button
                class="mini-pill"
                onclick={() => project.duplicateClip(clip.id)}
                title="Duplicate Clip (Ctrl+D)"
              >
                Duplicate
              </button>
              <button
                class="mini-pill"
                onclick={() => project.loopSelectedClip()}
                title="Loop Selection (Ctrl+L)"
              >
                Loop
              </button>
            </div>
          </section>

          <section class="group">
            <div class="group-label">Fades & State</div>
            <div class="toggle-stack">
              <div class="toggle-card">
                <div class="toggle-left">
                  <Icons name="fadeIn" size={15} />
                  <span>Fade In</span>
                </div>
                <button
                  class="switch"
                  class:on={clip.fadeIn > 0}
                  onclick={() =>
                    project.setClipFadeIn(clip.id, clip.fadeIn > 0 ? 0 : 0.35)}
                  aria-label="Toggle Fade In"
                >
                  <span class="knob"></span>
                </button>
              </div>
              {#if clip.fadeIn > 0}
                <div class="sub-slider">
                  <input
                    type="range"
                    min="0.02"
                    max={Math.max(0.1, clip.duration * 0.5)}
                    step="0.02"
                    value={clip.fadeIn}
                    oninput={(e) =>
                      project.setClipFadeIn(clip.id, Number((e.target as HTMLInputElement).value))}
                  />
                  <span class="val mono">{clip.fadeIn.toFixed(2)}s</span>
                </div>
              {/if}
            </div>

            <div class="toggle-stack">
              <div class="toggle-card">
                <div class="toggle-left">
                  <Icons name="fadeOut" size={15} />
                  <span>Fade Out</span>
                </div>
                <button
                  class="switch"
                  class:on={clip.fadeOut > 0}
                  onclick={() =>
                    project.setClipFadeOut(clip.id, clip.fadeOut > 0 ? 0 : 0.35)}
                  aria-label="Toggle Fade Out"
                >
                  <span class="knob"></span>
                </button>
              </div>
              {#if clip.fadeOut > 0}
                <div class="sub-slider">
                  <input
                    type="range"
                    min="0.02"
                    max={Math.max(0.1, clip.duration * 0.5)}
                    step="0.02"
                    value={clip.fadeOut}
                    oninput={(e) =>
                      project.setClipFadeOut(clip.id, Number((e.target as HTMLInputElement).value))}
                  />
                  <span class="val mono">{clip.fadeOut.toFixed(2)}s</span>
                </div>
              {/if}
            </div>

            <div class="toggle-card">
              <div class="toggle-left">
                <Icons name="reverse" size={15} />
                <span>Reverse <span class="hint-key">R</span></span>
              </div>
              <button
                class="switch"
                class:on={clip.reversed}
                onclick={() => project.toggleClipReverse(clip.id)}
                aria-label="Toggle Reverse"
              >
                <span class="knob"></span>
              </button>
            </div>

            <div class="toggle-card">
              <div class="toggle-left">
                <span>Warp (Tempo Sync)</span>
              </div>
              <button
                class="switch"
                class:on={clip.warpEnabled}
                onclick={() => project.updateSelectedClip({ warpEnabled: !clip.warpEnabled })}
                aria-label="Toggle Tempo Warp"
              >
                <span class="knob"></span>
              </button>
            </div>

            <div class="toggle-card">
              <div class="toggle-left">
                <span>Active <span class="hint-key">0</span></span>
              </div>
              <button
                class="switch"
                class:on={!clip.disabled}
                onclick={() => project.toggleClipDisabled(clip.id)}
                aria-label="Toggle Clip Active"
              >
                <span class="knob"></span>
              </button>
            </div>
          </section>
        {:else if project.selectedTrack}
          {@const track = project.selectedTrack}
          <section class="group">
            <div class="group-label">Selected Track</div>
            <div class="clip-badge">
              <span class="track-swatch" style:background={track.color}></span>
              <span class="clip-name">{track.name}</span>
            </div>
          </section>

          <section class="group">
            <div class="group-label">Volume</div>
            <div class="slider-row">
              <span class="row-icon"><Icons name="volume" size={15} /></span>
              <input
                type="range"
                min="-48"
                max="6"
                step="0.5"
                value={track.volumeDb}
                oninput={(e) =>
                  project.setTrackVolumeDb(track.id, Number((e.target as HTMLInputElement).value))}
              />
              <span class="val mono">{track.volumeDb.toFixed(1)} dB</span>
            </div>
          </section>

          <section class="group">
            <div class="group-label">Pan</div>
            <div class="slider-row">
              <span class="val mono" style:min-width="24px">L</span>
              <input
                type="range"
                min="-1"
                max="1"
                step="0.05"
                value={track.pan}
                oninput={(e) =>
                  project.setTrackPan(track.id, Number((e.target as HTMLInputElement).value))}
              />
              <span class="val mono">
                {track.pan === 0
                  ? 'C'
                  : track.pan < 0
                    ? `${Math.round(Math.abs(track.pan) * 100)}L`
                    : `${Math.round(track.pan * 100)}R`}
              </span>
            </div>
          </section>

          <div class="empty-hint">
            Select a clip on the timeline to edit its speed, gain, pitch, and fades.
          </div>
        {/if}

      <!-- 2. ADD TRACK (Ref 4 tactile pill grid) -->
      {:else if project.sidebarTab === 'add'}
        <section class="group">
          <div class="group-label">Quick Create</div>
          <div class="pill-grid">
            <button
              class="launch-pill blue"
              onclick={() => project.addTrack('instrument', 'Poly Synth', 'polySynth')}
            >
              <Icons name="piano" size={16} />
              <span>Poly Synth</span>
            </button>
            <button
              class="launch-pill red"
              onclick={() => project.addTrack('drums', 'Drum Machine', 'drumMachine')}
            >
              <Icons name="sparkles" size={16} />
              <span>Drum Kit</span>
            </button>
            <button
              class="launch-pill amber"
              onclick={() => project.addTrack('instrument', 'Electric Keys', 'electricKeys')}
            >
              <Icons name="piano" size={16} />
              <span>Keys</span>
            </button>
            <button
              class="launch-pill green"
              onclick={() => project.addTrack('instrument', 'Pluck Bass', 'pluckBass')}
            >
              <Icons name="headphones" size={16} />
              <span>Bass</span>
            </button>
          </div>
        </section>

        <section class="group">
          <div class="group-label">Import Media</div>
          <button class="action-card" onclick={() => fileInputEl?.click()}>
            <Icons name="upload" size={16} />
            <div>
              <div class="card-title">Import Audio File</div>
              <div class="card-sub">WAV, MP3, OGG, FLAC — or drag onto timeline</div>
            </div>
          </button>
        </section>

      <!-- 3. SOUNDS & SAMPLE PACKS (Phase 5) -->
      {:else if project.sidebarTab === 'sounds'}
        <SoundsPanel onImportLocal={() => fileInputEl?.click()} />

      <!-- 4. BUILT-IN INSTRUMENTS (Phase 4) -->
      {:else if project.sidebarTab === 'instruments'}
        <InstrumentPanel />

      <!-- 5. TRACK FX RACK (Phase 3) -->
      {:else if project.sidebarTab === 'fx'}
        <FxRack />

      <!-- 6. STUDIO SETTINGS -->
      {:else if project.sidebarTab === 'settings'}
        <section class="group">
          <div class="group-label">Appearance</div>
          <div class="toggle-card">
            <div class="toggle-left">
              <span>Dark Mode</span>
            </div>
            <button
              class="switch"
              class:on={project.theme === 'dark'}
              onclick={() => project.toggleTheme()}
              aria-label="Toggle Dark Mode"
            >
              <span class="knob"></span>
            </button>
          </div>
        </section>

        <section class="group">
          <div class="group-label">Master Output</div>
          <div class="slider-row">
            <span class="row-icon"><Icons name="volume" size={15} /></span>
            <input
              type="range"
              min="-48"
              max="6"
              step="0.5"
              value={project.masterVolumeDb}
              oninput={(e) =>
                project.setMasterVolumeDb(Number((e.target as HTMLInputElement).value))}
            />
            <span class="val mono">{project.masterVolumeDb.toFixed(1)} dB</span>
          </div>

          <div class="toggle-card">
            <div class="toggle-left">
              <span>Master Mute</span>
            </div>
            <button
              class="switch"
              class:on={project.masterMute}
              onclick={() => project.toggleMasterMute()}
              aria-label="Toggle Master Mute"
            >
              <span class="knob"></span>
            </button>
          </div>
        </section>

        <section class="group">
          <div class="group-label">Grid Snap</div>
          <div class="pill-row">
            {#each [
              { label: 'Bar', val: 4 },
              { label: '1/4', val: 1 },
              { label: '1/8', val: 0.5 },
              { label: '1/16', val: 0.25 },
            ] as div}
              <button
                class="speed-pill mono"
                class:active={project.snapDivision === div.val}
                onclick={() => (project.snapDivision = div.val)}
              >
                {div.label}
              </button>
            {/each}
          </div>
        </section>
      {/if}
    </div>
  </aside>
{/if}

<style>
  .sidepanel {
    width: var(--sidebar-width);
    background: var(--bg-panel);
    border-right: none;
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    overflow: hidden;
  }

  .hidden-input {
    display: none;
  }

  .panel-header {
    height: 46px;
    padding: 0 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: none;
    flex-shrink: 0;
  }

  .panel-title {
    font-size: 14px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .close-btn {
    width: 26px;
    height: 26px;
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

  .panel-body {
    flex: 1;
    overflow-y: auto;
    padding: 16px 16px 76px 16px;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .clip-badge {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: var(--bg-elevated);
    border: none;
    border-radius: var(--radius-sm);
    padding: 8px 10px;
  }

  .track-swatch {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .clip-name {
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 1;
  }

  .danger-icon {
    color: var(--text-muted);
    padding: 3px;
    border-radius: var(--radius-xs);
  }

  .danger-icon:hover {
    color: var(--accent-red);
    background: var(--accent-red-soft);
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .group-label {
    font-size: 12px;
    font-weight: 500;
    color: var(--text-secondary);
  }

  .group-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .mini-action {
    font-size: 11px;
    font-weight: 500;
    color: var(--accent-blue);
    padding: 2px 6px;
    border-radius: var(--radius-xs);
  }

  .mini-action:hover {
    background: var(--accent-blue-soft);
  }

  .unit-pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .custom-speed-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .sub-label {
    font-size: 11px;
    color: var(--text-muted);
  }

  .action-pill-row {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .mini-pill {
    height: 30px;
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    border: none;
    font-size: 12px;
    font-weight: 500;
    color: var(--text-secondary);
    transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
  }

  .mini-pill:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
    border-color: transparent;
  }

  .toggle-stack {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .sub-slider {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 6px 2px 6px;
  }

  .sub-slider input[type='range'] {
    flex: 1;
  }

  .hint-key {
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--text-muted);
    margin-left: 4px;
  }

  .slider-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .slider-row input[type='range'] {
    flex: 1;
  }

  .row-icon {
    color: var(--text-secondary);
    display: inline-flex;
  }

  .val {
    font-size: 11px;
    color: var(--text-secondary);
    min-width: 52px;
    text-align: right;
  }

  .pill-row {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
  }

  .speed-pill {
    height: 32px;
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    border: none;
    font-size: 12px;
    color: var(--text-secondary);
    transition: border-color 0.14s ease, color 0.14s ease, background 0.14s ease;
  }

  .speed-pill:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .speed-pill.active {
    border-color: var(--border-selected);
    color: var(--text-primary);
    background: var(--bg-elevated);
  }

  .range-pair {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .info-pill {
    flex: 1;
    height: 34px;
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    color: var(--text-primary);
  }

  .range-dash {
    color: var(--text-muted);
  }

  .toggle-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--bg-input);
    border: none;
    border-radius: var(--radius-md);
    padding: 10px 12px;
  }

  .toggle-left {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--text-primary);
    font-size: 13px;
  }

  .switch {
    width: 36px;
    height: 20px;
    border-radius: var(--radius-pill);
    background: var(--bg-active);
    position: relative;
    transition: background 0.15s ease;
  }

  .switch.on {
    background: var(--accent-blue);
  }

  .knob {
    position: absolute;
    top: 3px;
    left: 3px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--text-primary);
    transition: transform 0.15s ease;
  }

  .switch.on .knob {
    transform: translateX(16px);
  }

  /* Ref 4 tactile pill grid */
  .pill-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .launch-pill {
    height: 52px;
    border-radius: var(--radius-md);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    font-size: 12px;
    font-weight: 600;
    border: none;
    transition: transform 0.1s ease, filter 0.14s ease;
  }

  .launch-pill:hover {
    filter: brightness(1.08);
    transform: translateY(-1px);
  }

  .launch-pill.blue {
    background: rgba(165, 192, 255, 0.16);
    color: var(--accent-blue);
    border-color: rgba(165, 192, 255, 0.28);
  }

  .launch-pill.red {
    background: rgba(255, 143, 166, 0.16);
    color: #ff9fb2;
    border-color: rgba(255, 143, 166, 0.28);
  }

  .launch-pill.amber {
    background: rgba(255, 217, 142, 0.15);
    color: var(--accent-amber);
    border-color: rgba(255, 217, 142, 0.26);
  }

  .launch-pill.green {
    background: rgba(168, 230, 193, 0.14);
    color: var(--accent-green);
    border-color: rgba(168, 230, 193, 0.26);
  }

  .action-card {
    display: flex;
    align-items: center;
    gap: 12px;
    text-align: left;
    padding: 12px;
    border-radius: var(--radius-md);
    background: var(--bg-input);
    border: none;
    color: var(--text-primary);
    transition: background 0.14s ease, border-color 0.14s ease;
  }

  .action-card:hover {
    background: var(--bg-hover);
    border-color: transparent;
  }

  .card-title {
    font-size: 13px;
    font-weight: 500;
  }

  .card-sub {
    font-size: 11px;
    color: var(--text-muted);
    margin-top: 2px;
  }

  .phase-card {
    background: var(--bg-elevated);
    border: none;
    border-radius: var(--radius-md);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .phase-tag {
    align-self: flex-start;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    padding: 3px 7px;
    border-radius: var(--radius-pill);
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
  }

  .phase-card h3 {
    font-size: 14px;
    font-weight: 600;
  }

  .phase-card p {
    font-size: 12px;
    color: var(--text-secondary);
    line-height: 1.5;
  }

  .secondary-btn {
    margin-top: 4px;
    height: 34px;
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    border: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    font-size: 12px;
    font-weight: 500;
  }

  .secondary-btn:hover {
    background: var(--bg-hover);
    border-color: transparent;
  }

  .empty-hint {
    font-size: 12px;
    color: var(--text-muted);
    line-height: 1.5;
    padding: 12px;
    border-radius: var(--radius-sm);
    background: rgba(255, 255, 255, 0.02);
    border: none;
  }
</style>
