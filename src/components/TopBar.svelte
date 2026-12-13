<script lang="ts">
  import { project } from '../state/project.svelte';
  import { getProjectEndSeconds } from '../audio/OfflineRenderer';
  import { getScaleDef, NOTE_ROOTS, SCALES } from '../audio/scales';
  import Icons from './Icons.svelte';
  import NumberField from './ui/NumberField.svelte';
  import popLogo from '../assets/popdaw-logo.png';
  import {
    exportPopdaw,
    goToWelcome,
    saveCurrentProject,
    startNewProject,
  } from '../state/projectIO';

  let fileMenuOpen = $state(false);
  let timeSigMenuOpen = $state(false);
  let scaleMenuOpen = $state(false);
  let editingName = $state(false);
  let draftName = $state('');
  let scrubbingProgress = $state(false);

  const TIME_SIG_PRESETS: [number, number][] = [
    [2, 4], [3, 4], [4, 4], [5, 4],
    [6, 8], [7, 8], [9, 8], [12, 8],
  ];
  const DENOM_OPTIONS = [2, 4, 8, 16];

  let shortScaleLabel = $derived.by(() => {
    const root = NOTE_ROOTS[project.scaleRoot] ?? 'C';
    const def = getScaleDef(project.scaleId);
    const abbr =
      def.id === 'major'
        ? 'Maj'
        : def.id === 'minor'
          ? 'Min'
          : def.label.slice(0, 3);
    return `${root} ${abbr}`;
  });

  $effect(() => {
    if (!fileMenuOpen && !timeSigMenuOpen && !scaleMenuOpen) return;
    const close = () => {
      fileMenuOpen = false;
      timeSigMenuOpen = false;
      scaleMenuOpen = false;
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  });

  function formatTimecode(seconds: number): string {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    const hundredths = Math.floor((seconds % 1) * 100);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
  }

  function formatBarBeat(seconds: number): string {
    const totalBeats = seconds / project.beatDurationSeconds;
    const bar = Math.floor(totalBeats / project.timeSigNumerator) + 1;
    const beat = Math.floor(totalBeats % project.timeSigNumerator) + 1;
    return `${bar}.${beat}`;
  }

  let totalDuration = $derived(
    Math.max(
      project.barDurationSeconds * 4,
      project.isLooping ? project.loopEnd : 0,
      getProjectEndSeconds(project.tracks),
    ),
  );

  let progressPct = $derived(
    Math.max(0, Math.min(100, (project.positionSeconds / totalDuration) * 100)),
  );

  function seekFromBar(e: PointerEvent, el: HTMLElement) {
    const rect = el.getBoundingClientRect();
    const norm = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    project.seek(norm * totalDuration);
  }

  function handleBarDown(e: PointerEvent) {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    scrubbingProgress = true;
    el.setPointerCapture(e.pointerId);
    seekFromBar(e, el);
  }

  function handleBarMove(e: PointerEvent) {
    if (!scrubbingProgress) return;
    seekFromBar(e, e.currentTarget as HTMLElement);
  }

  function handleBarUp(e: PointerEvent) {
    if (!scrubbingProgress) return;
    scrubbingProgress = false;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  function startRename() {
    draftName = project.name;
    editingName = true;
  }

  function commitRename() {
    if (draftName.trim()) {
      project.name = draftName.trim();
    }
    editingName = false;
  }
</script>

<footer class="floating-dock">
  <!-- Segment 1: Brand + File + Project -->
  <div class="segment seg-project">
    <button
      class="brand"
      title="Back to Welcome screen"
      onclick={() => void goToWelcome()}
    >
      <img src={popLogo} alt="Pop DAW" class="brand-logo" />
    </button>

    <div class="file-wrap">
      <button
        class="file-btn"
        class:open={fileMenuOpen}
        onpointerdown={(e) => e.stopPropagation()}
        onclick={() => (fileMenuOpen = !fileMenuOpen)}
      >
        File
      </button>
      {#if fileMenuOpen}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="file-menu" onpointerdown={(e) => e.stopPropagation()}>
          <button
            class="fm-item"
            onclick={() => {
              fileMenuOpen = false;
              startNewProject();
            }}
          >
            <span>New Project</span>
          </button>
          <button
            class="fm-item"
            onclick={() => {
              fileMenuOpen = false;
              void goToWelcome();
            }}
          >
            <span>Open Recent…</span>
          </button>
          <div class="fm-sep"></div>
          <button
            class="fm-item"
            onclick={() => {
              fileMenuOpen = false;
              void saveCurrentProject().then(() => project.showToast('Project saved'));
            }}
          >
            <span>Save</span><kbd>Ctrl+S</kbd>
          </button>
          <button
            class="fm-item"
            onclick={() => {
              fileMenuOpen = false;
              exportPopdaw();
            }}
          >
            <span>Export Project (.popdaw)</span>
          </button>
          <button
            class="fm-item"
            onclick={() => {
              fileMenuOpen = false;
              project.exportDialogOpen = true;
            }}
          >
            <span>Export Audio (WAV)…</span><kbd>Ctrl+Shift+R</kbd>
          </button>
        </div>
      {/if}
    </div>

    <div class="sep"></div>

    <div class="project-info">
      {#if editingName}
        <!-- svelte-ignore a11y_autofocus -->
        <input
          class="name-input"
          type="text"
          autofocus
          bind:value={draftName}
          onblur={commitRename}
          onkeydown={(e) => {
            if (e.key === 'Enter') commitRename();
            if (e.key === 'Escape') editingName = false;
          }}
        />
      {:else}
        <button class="crumb-title" onclick={startRename} title="Click to rename project">
          {project.name}
        </button>
      {/if}
      <span
        class="save-dot"
        class:saving={project.saveStatus !== 'saved'}
        title={project.saveStatus === 'saved' ? 'All changes saved locally' : 'Saving…'}
      ></span>
    </div>
  </div>

  <!-- Segment 2: Transport Controls + Progress Capsule (Image 1 & 2 style) -->
  <div class="segment seg-transport">
    <button class="t-btn" onclick={() => project.rewind()} title="Rewind (Home)">
      <Icons name="rewind" size={13} />
    </button>
    <button class="t-btn" onclick={() => project.stop()} title="Stop">
      <Icons name="stop" size={12} />
    </button>
    <button
      class="t-btn play-btn"
      class:active={project.isPlaying}
      onclick={() => project.togglePlay()}
      title="Play / Pause (Space)"
    >
      <Icons name={project.isPlaying ? 'pause' : 'play'} size={14} />
    </button>
    <button
      class="t-btn rec-btn"
      class:active={project.isRecording}
      onclick={() => void project.toggleRecord()}
      title="Record Mic (Audio) or Live MIDI"
    >
      <Icons name="record" size={13} />
    </button>
    <button
      class="t-btn"
      class:accent-active={project.isLooping}
      onclick={() => project.toggleLoop()}
      title="Toggle Loop (L)"
    >
      <Icons name="loop" size={13} />
    </button>

    <!-- Interactive Progress Bar Capsule -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="progress-capsule"
      onpointerdown={handleBarDown}
      onpointermove={handleBarMove}
      onpointerup={handleBarUp}
      title="Click or drag to scrub playhead"
    >
      <div class="progress-fill" style:width={`${progressPct}%`}></div>
      <span class="time-text mono">{formatTimecode(project.positionSeconds)}</span>
      <span class="bar-text mono">{formatBarBeat(project.positionSeconds)}</span>
    </div>
  </div>

  <!-- Segment 3: Tempo & Metronome -->
  <div class="segment seg-tempo">
    <div class="bpm-wrap">
      <NumberField
        value={project.bpm}
        min={30}
        max={300}
        step={1}
        unit="BPM"
        compact
        title="Tempo (Drag vertically, use steppers, or double-click)"
        onchange={(v) => project.setBpm(v)}
      />
    </div>

    <div class="tsig-wrap">
      <button
        class="pill-btn mono"
        class:open={timeSigMenuOpen}
        onpointerdown={(e) => e.stopPropagation()}
        onclick={() => {
          fileMenuOpen = false;
          scaleMenuOpen = false;
          timeSigMenuOpen = !timeSigMenuOpen;
        }}
        title="Choose Time Signature"
      >
        {project.timeSigNumerator}/{project.timeSigDenominator}
      </button>

      {#if timeSigMenuOpen}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="tsig-menu" onpointerdown={(e) => e.stopPropagation()}>
          <div class="tsig-head">Time Signature</div>
          <div class="tsig-grid">
            {#each TIME_SIG_PRESETS as [num, den]}
              <button
                class="tsig-preset mono"
                class:active={project.timeSigNumerator === num && project.timeSigDenominator === den}
                onclick={() => {
                  project.setTimeSignature(num, den);
                  timeSigMenuOpen = false;
                }}
              >
                {num}/{den}
              </button>
            {/each}
          </div>
          <div class="tsig-custom">
            <NumberField
              value={project.timeSigNumerator}
              min={1}
              max={16}
              step={1}
              compact
              title="Beats per bar"
              onchange={(v) => project.setTimeSignature(v, project.timeSigDenominator)}
            />
            <span class="tsig-slash mono">/</span>
            <div class="den-row">
              {#each DENOM_OPTIONS as d}
                <button
                  class="den-btn mono"
                  class:active={project.timeSigDenominator === d}
                  onclick={() => project.setTimeSignature(project.timeSigNumerator, d)}
                >
                  {d}
                </button>
              {/each}
            </div>
          </div>
        </div>
      {/if}
    </div>

    <!-- Global Key & Scale Picker (applies to all Piano Rolls) -->
    <div class="tsig-wrap">
      <button
        class="pill-btn scale-pill mono"
        class:open={scaleMenuOpen}
        class:active={project.scaleHighlightEnabled}
        onpointerdown={(e) => e.stopPropagation()}
        onclick={() => {
          fileMenuOpen = false;
          timeSigMenuOpen = false;
          scaleMenuOpen = !scaleMenuOpen;
        }}
        title="Global Key & Scale (highlights keys in all Piano Rolls)"
      >
        {shortScaleLabel}
      </button>

      {#if scaleMenuOpen}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="scale-menu" onpointerdown={(e) => e.stopPropagation()}>
          <div class="scale-menu-head">
            <span class="tsig-head">Key & Scale</span>
            <button
              class="scale-toggle mono"
              class:on={project.scaleHighlightEnabled}
              onclick={() => (project.scaleHighlightEnabled = !project.scaleHighlightEnabled)}
            >
              {project.scaleHighlightEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div class="root-grid">
            {#each NOTE_ROOTS as note, idx}
              <button
                class="root-btn mono"
                class:active={project.scaleRoot === idx}
                onclick={() => {
                  project.scaleRoot = idx;
                  project.scaleHighlightEnabled = true;
                }}
              >
                {note}
              </button>
            {/each}
          </div>

          <div class="scale-list">
            {#each SCALES as s (s.id)}
              <button
                class="scale-opt"
                class:active={project.scaleId === s.id}
                onclick={() => {
                  project.scaleId = s.id;
                  project.scaleHighlightEnabled = true;
                }}
              >
                {s.label}
              </button>
            {/each}
          </div>
        </div>
      {/if}
    </div>

    <button
      class="icon-btn"
      class:accent-active={project.metronomeEnabled}
      onclick={() => project.toggleMetronome()}
      title="Metronome"
    >
      <Icons name="metronome" size={14} />
    </button>
  </div>

  <!-- Segment 4: Undo/Redo + Tools + Master Level -->
  <div class="segment seg-tools">
    <button
      class="icon-btn"
      onclick={() => project.undo()}
      disabled={!project.canUndo}
      title="Undo (Ctrl+Z)"
    >
      <Icons name="undo" size={13} />
    </button>
    <button
      class="icon-btn"
      onclick={() => project.redo()}
      disabled={!project.canRedo}
      title="Redo (Ctrl+Shift+Z)"
    >
      <Icons name="redo" size={13} />
    </button>

    <div class="sep"></div>

    <div class="tool-group">
      <button
        class="tool-btn"
        class:selected={project.activeTool === 'select'}
        onclick={() => (project.activeTool = 'select')}
        title="Select Tool"
      >
        <Icons name="cursor" size={12} />
      </button>
      <button
        class="tool-btn"
        class:selected={project.activeTool === 'split'}
        onclick={() => (project.activeTool = 'split')}
        title="Split Tool (B / Ctrl+E)"
      >
        <Icons name="split" size={12} />
      </button>
      <button
        class="tool-btn"
        class:selected={project.snapEnabled}
        onclick={() => (project.snapEnabled = !project.snapEnabled)}
        title="Snap to Grid"
      >
        <Icons name="magnet" size={12} />
      </button>
      <button
        class="tool-btn"
        class:selected={project.automationMode}
        onclick={() => {
          project.automationMode = !project.automationMode;
          project.showToast(
            project.automationMode ? 'Automation Mode: On' : 'Automation Mode: Off',
          );
        }}
        title="Toggle Automation Mode (Alt+A)"
      >
        <Icons name="automation" size={13} />
      </button>
    </div>

    <div class="master-meter" title="Master Output Level">
      <div
        class="master-meter-fill"
        style:width={`${Math.round(project.masterLevel * 100)}%`}
        class:hot={project.masterLevel > 0.85}
      ></div>
    </div>
  </div>
</footer>

<style>
  .floating-dock {
    position: fixed;
    left: 50%;
    bottom: 14px;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100vw - 28px);
    z-index: 80;
    pointer-events: none;
  }

  .segment {
    pointer-events: auto;
    height: 44px;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 8px;
    background: var(--dock-bg);
    backdrop-filter: blur(16px);
    border-radius: 6px;
    box-shadow: var(--shadow-soft);
  }

  .seg-project {
    padding: 0 10px 0 6px;
    gap: 6px;
    max-width: 280px;
  }

  .seg-transport {
    padding: 0 6px;
    gap: 4px;
  }

  .seg-tempo {
    padding: 0 6px;
    gap: 4px;
  }

  .seg-tools {
    padding: 0 8px 0 6px;
    gap: 4px;
  }

  .brand {
    display: inline-flex;
    align-items: center;
    padding: 4px 6px;
    border-radius: 6px;
    flex-shrink: 0;
  }

  .brand:hover {
    background: var(--bg-hover);
  }

  .brand-logo {
    height: 18px;
    width: auto;
    display: block;
    object-fit: contain;
    opacity: 0.94;
    filter: invert(0.92);
  }

  :global([data-theme='dark']) .brand-logo {
    filter: none;
  }

  .file-wrap {
    position: relative;
    flex-shrink: 0;
  }

  .file-btn {
    height: 28px;
    padding: 0 9px;
    border-radius: 6px;
    font-family: var(--font-display);
    font-size: 14.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    white-space: nowrap;
    flex-shrink: 0;
    color: var(--text-secondary);
  }

  .file-btn:hover,
  .file-btn.open {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .file-menu {
    position: absolute;
    bottom: calc(100% + 14px);
    left: 0;
    min-width: 236px;
    background: var(--bg-elevated);
    border-radius: var(--radius-md);
    padding: 5px;
    box-shadow: var(--shadow-popover);
    z-index: 400;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .fm-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 7px 10px;
    border-radius: 8px;
    font-size: 12px;
    color: var(--text-primary);
    text-align: left;
  }

  .fm-item:hover {
    background: var(--bg-hover);
  }

  .fm-item kbd {
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--text-muted);
  }

  .fm-sep {
    height: 1px;
    background: var(--border-subtle);
    margin: 4px 6px;
  }

  .sep {
    width: 1px;
    height: 16px;
    background: var(--bg-active);
    flex-shrink: 0;
    margin: 0 2px;
  }

  .project-info {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .crumb-title {
    color: var(--text-primary);
    padding: 3px 5px;
    border-radius: 7px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 145px;
  }

  .crumb-title:hover {
    background: var(--bg-hover);
  }

  .name-input {
    width: 132px;
    padding: 4px 8px;
    font-size: 12px;
    font-weight: 500;
  }

  .save-dot {
    width: 6.5px;
    height: 6.5px;
    border-radius: 50%;
    background: var(--accent-green);
    flex-shrink: 0;
    opacity: 0.85;
  }

  .save-dot.saving {
    background: var(--accent-amber);
  }

  .t-btn {
    width: 30px;
    height: 30px;
    border-radius: var(--radius-pill);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
  }

  .t-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .t-btn.play-btn {
    width: 34px;
    height: 34px;
    background: var(--text-primary);
    color: var(--text-inverse);
    margin: 0 2px;
  }

  .t-btn.play-btn:hover {
    filter: brightness(0.95);
  }

  .t-btn.rec-btn.active {
    background: var(--accent-red);
    color: var(--text-inverse);
  }

  .t-btn.accent-active {
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
  }

  /* Interactive progress pill inside the center transport segment */
  .progress-capsule {
    position: relative;
    width: 176px;
    height: 28px;
    margin-left: 4px;
    border-radius: 6px;
    background: var(--bg-input);
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 8px;
    cursor: ew-resize;
    flex-shrink: 0;
  }

  .progress-fill {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    background: var(--bg-active);
    pointer-events: none;
    transition: width 0.05s linear;
  }

  .time-text,
  .bar-text {
    position: relative;
    z-index: 1;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--text-primary);
    pointer-events: none;
  }

  .bar-text {
    font-size: 10.5px;
    color: var(--text-secondary);
  }

  .bpm-wrap {
    width: 82px;
    display: flex;
  }

  .bpm-wrap :global(.num-field) {
    width: 100%;
    height: 28px;
    border-radius: 9px;
  }

  .pill-btn {
    height: 28px;
    padding: 0 9px;
    border-radius: 6px;
    background: var(--bg-input);
    font-family: var(--font-display);
    font-size: 13.5px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    white-space: nowrap;
    flex-shrink: 0;
    color: var(--text-secondary);
  }

  .pill-btn:hover,
  .pill-btn.open {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .tsig-wrap {
    position: relative;
    flex-shrink: 0;
  }

  .tsig-menu {
    position: absolute;
    bottom: calc(100% + 14px);
    left: 50%;
    transform: translateX(-50%);
    width: 224px;
    background: var(--bg-elevated);
    border-radius: var(--radius-md);
    padding: 10px;
    box-shadow: var(--shadow-popover);
    z-index: 400;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .tsig-head {
    font-family: var(--font-display);
    font-size: 14px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-secondary);
  }

  .tsig-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
  }

  .tsig-preset {
    height: 28px;
    border-radius: 7px;
    background: var(--bg-input);
    font-size: 11.5px;
    color: var(--text-secondary);
  }

  .tsig-preset:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .tsig-preset.active {
    background: var(--accent-blue);
    color: var(--text-inverse);
    font-weight: 700;
  }

  .tsig-custom {
    display: flex;
    align-items: center;
    gap: 5px;
    padding-top: 6px;
  }

  .tsig-custom :global(.num-field) {
    width: 56px;
    flex-shrink: 0;
  }

  .tsig-slash {
    color: var(--text-muted);
    font-size: 13px;
  }

  .den-row {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 3px;
  }

  .den-btn {
    height: 26px;
    border-radius: 6px;
    background: var(--bg-input);
    font-size: 10.5px;
    color: var(--text-secondary);
  }

  .den-btn.active {
    background: var(--accent-purple);
    color: var(--text-inverse);
    font-weight: 700;
  }

  .scale-pill.active {
    background: var(--text-primary);
    color: var(--text-inverse);
  }

  .scale-menu {
    position: absolute;
    bottom: calc(100% + 14px);
    left: 50%;
    transform: translateX(-50%);
    width: 248px;
    background: var(--bg-elevated);
    border-radius: var(--radius-md);
    padding: 10px;
    box-shadow: var(--shadow-popover);
    z-index: 400;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .scale-menu-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .scale-toggle {
    font-size: 9.5px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    background: var(--bg-input);
    color: var(--text-muted);
  }

  .scale-toggle.on {
    background: var(--accent-purple);
    color: var(--text-inverse);
  }

  .root-grid {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 4px;
  }

  .root-btn {
    height: 26px;
    border-radius: 6px;
    background: var(--bg-input);
    font-size: 11px;
    color: var(--text-secondary);
  }

  .root-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .root-btn.active {
    background: var(--accent-blue);
    color: var(--text-inverse);
    font-weight: 700;
  }

  .scale-list {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3px;
    max-height: 190px;
    overflow-y: auto;
    padding-top: 6px;
  }

  .scale-opt {
    padding: 5px 8px;
    border-radius: 6px;
    background: transparent;
    font-size: 11px;
    color: var(--text-secondary);
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .scale-opt:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .scale-opt.active {
    background: var(--text-primary);
    color: var(--text-inverse);
    font-weight: 600;
  }

  .icon-btn {
    width: 28px;
    height: 28px;
    border-radius: 9px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
  }

  .icon-btn:hover:not(:disabled) {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .icon-btn.accent-active {
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
  }

  .tool-group {
    display: flex;
    align-items: center;
    gap: 2px;
    background: var(--bg-input);
    padding: 3px;
    border-radius: 6px;
  }

  .tool-btn {
    width: 24px;
    height: 22px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
  }

  .tool-btn:hover {
    color: var(--text-primary);
  }

  .tool-btn.selected {
    background: var(--text-primary);
    color: var(--text-inverse);
  }

  .master-meter {
    width: 44px;
    height: 6px;
    border-radius: 2px;
    background: var(--bg-input);
    overflow: hidden;
    flex-shrink: 0;
  }

  .master-meter-fill {
    height: 100%;
    background: var(--text-primary);
    transition: width 0.04s linear;
  }

  .master-meter-fill.hot {
    background: var(--accent-red);
  }
</style>
