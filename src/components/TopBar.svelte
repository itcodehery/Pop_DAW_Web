<script lang="ts">
  import { project } from '../state/project.svelte';
  import Icons from './Icons.svelte';
  import NumberField from './ui/NumberField.svelte';
  import {
    exportPopdaw,
    goToWelcome,
    saveCurrentProject,
    startNewProject,
  } from '../state/projectIO';

  let fileMenuOpen = $state(false);

  $effect(() => {
    if (!fileMenuOpen) return;
    const close = () => (fileMenuOpen = false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  });

  let editingName = $state(false);
  let draftName = $state('');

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

<header class="topbar">
  <!-- Left: Brand, Undo/Redo, Project Breadcrumb -->
  <div class="section left">
    <button class="brand" title="Back to Welcome screen" onclick={() => void goToWelcome()}>
      <span class="brand-dot"></span>
      <span class="brand-name">Pop</span>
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

    <div class="divider"></div>

    <div class="icon-group">
      <button
        class="icon-btn"
        onclick={() => project.undo()}
        disabled={!project.canUndo}
        title="Undo (Ctrl+Z)"
      >
        <Icons name="undo" size={15} />
      </button>
      <button
        class="icon-btn"
        onclick={() => project.redo()}
        disabled={!project.canRedo}
        title="Redo (Ctrl+Shift+Z)"
      >
        <Icons name="redo" size={15} />
      </button>
    </div>

    <div class="breadcrumb">
      <span class="crumb-root">Drafts</span>
      <span class="crumb-sep">/</span>
      {#if editingName}
        <input
          class="name-input"
          type="text"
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
        class="save-pill mono"
        class:busy={project.saveStatus !== 'saved'}
        title={project.saveStatus === 'saved' ? 'All changes saved locally' : 'Saving…'}
      >
        {project.saveStatus === 'saved' ? 'Saved' : 'Saving…'}
      </span>
    </div>
  </div>

  <!-- Center: Transport Controls + Timecode + BPM + Metronome -->
  <div class="section center">
    <div class="transport">
      <button class="t-btn" onclick={() => project.rewind()} title="Rewind (Home)">
        <Icons name="rewind" size={15} />
      </button>
      <button class="t-btn" onclick={() => project.skipForward()} title="Skip Bar Forward">
        <Icons name="forward" size={15} />
      </button>
      <button class="t-btn" onclick={() => project.stop()} title="Stop">
        <Icons name="stop" size={14} />
      </button>
      <button
        class="t-btn play-btn"
        class:active={project.isPlaying}
        onclick={() => project.togglePlay()}
        title="Play / Pause (Space)"
      >
        <Icons name={project.isPlaying ? 'pause' : 'play'} size={15} />
      </button>
      <button
        class="t-btn rec-btn"
        class:active={project.isRecording}
        onclick={() => void project.toggleRecord()}
        title="Record Mic (Audio Track) or Live MIDI (MIDI Track)"
      >
        <Icons name="record" size={15} />
      </button>
      <button
        class="t-btn"
        class:accent-active={project.isLooping}
        onclick={() => project.toggleLoop()}
        title="Toggle Loop (L)"
      >
        <Icons name="loop" size={15} />
      </button>
    </div>

    <div class="readout-group">
      <div class="timecode mono" title="Elapsed Time">
        {formatTimecode(project.positionSeconds)}
      </div>
      <div class="bar-beat mono" title="Bar.Beat">
        {formatBarBeat(project.positionSeconds)}
      </div>
    </div>

    <div class="tempo-group">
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

      <button
        class="pill-btn mono"
        onclick={() =>
          project.setTimeSigNumerator(project.timeSigNumerator === 4 ? 3 : 4)}
        title="Toggle Time Signature (4/4 or 3/4)"
      >
        {project.timeSigNumerator}/{project.timeSigDenominator}
      </button>

      <button
        class="icon-btn"
        class:accent-active={project.metronomeEnabled}
        onclick={() => project.toggleMetronome()}
        title="Metronome"
      >
        <Icons name="metronome" size={15} />
      </button>
    </div>
  </div>

  <!-- Right: Tools, Starter Demo, Master Meter -->
  <div class="section right">
    <div class="tool-group">
      <button
        class="tool-btn"
        class:selected={project.activeTool === 'select'}
        onclick={() => (project.activeTool = 'select')}
        title="Select Tool"
      >
        <Icons name="cursor" size={14} />
      </button>
      <button
        class="tool-btn"
        class:selected={project.activeTool === 'split'}
        onclick={() => (project.activeTool = 'split')}
        title="Split Tool (B / Ctrl+E)"
      >
        <Icons name="split" size={14} />
      </button>
      <button
        class="tool-btn"
        class:selected={project.snapEnabled}
        onclick={() => (project.snapEnabled = !project.snapEnabled)}
        title="Snap to Grid"
      >
        <Icons name="magnet" size={14} />
      </button>
    </div>

    <button
      class="demo-btn"
      onclick={() => project.loadStarterDemo()}
      disabled={project.isLoadingDemo}
      title="Generate a playable 3-track demo loop"
    >
      <Icons name="sparkles" size={14} />
      <span>{project.isLoadingDemo ? 'Rendering…' : 'Load Demo'}</span>
    </button>

    <div class="master-meter" title="Master Output Level">
      <div
        class="master-meter-fill"
        style:width={`${Math.round(project.masterLevel * 100)}%`}
        class:hot={project.masterLevel > 0.85}
      ></div>
    </div>
  </div>
</header>

<style>
  .topbar {
    height: var(--topbar-height);
    background: var(--bg-surface);
    border-bottom: 1px solid var(--border-subtle);
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    padding: 0 14px;
    gap: 12px;
    flex-shrink: 0;
  }

  .section {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .section.center {
    justify-content: center;
    gap: 14px;
  }

  .section.right {
    justify-content: flex-end;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 16px;
    padding: 4px 8px;
    border-radius: var(--radius-pill);
  }

  .brand:hover {
    background: var(--bg-hover);
  }

  .brand-name {
    font-size: 17px;
  }

  .file-wrap {
    position: relative;
  }

  .file-btn {
    height: 28px;
    padding: 0 12px;
    border-radius: var(--radius-pill);
    font-size: 12px;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .file-btn:hover,
  .file-btn.open {
    background: var(--bg-elevated);
    color: var(--text-primary);
  }

  .file-menu {
    position: absolute;
    top: calc(100% + 8px);
    left: 0;
    min-width: 236px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-default);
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

  .save-pill {
    font-size: 10px;
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    background: var(--accent-green-soft);
    color: var(--accent-green);
    margin-left: 4px;
  }

  .save-pill.busy {
    background: var(--accent-amber-soft, rgba(255, 217, 142, 0.16));
    color: var(--accent-amber);
  }

  .brand-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--accent-blue);
    box-shadow: 0 0 10px rgba(165, 192, 255, 0.55);
  }

  .divider {
    width: 1px;
    height: 18px;
    background: var(--border-default);
  }

  .icon-group {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .icon-btn {
    width: 30px;
    height: 30px;
    border-radius: var(--radius-sm);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    transition: background 0.14s ease, color 0.14s ease;
  }

  .icon-btn:hover:not(:disabled) {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .icon-btn.accent-active {
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
  }

  .breadcrumb {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    min-width: 0;
  }

  .crumb-root {
    color: var(--text-muted);
  }

  .crumb-sep {
    color: var(--text-muted);
  }

  .crumb-title {
    color: var(--text-primary);
    font-weight: 500;
    padding: 3px 6px;
    border-radius: var(--radius-xs);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 180px;
  }

  .crumb-title:hover {
    background: var(--bg-hover);
  }

  .name-input {
    width: 150px;
    padding: 3px 7px;
    font-size: 13px;
    font-weight: 500;
  }

  .transport {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .t-btn {
    width: 32px;
    height: 32px;
    border-radius: var(--radius-sm);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    transition: background 0.12s ease, color 0.12s ease;
  }

  .t-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .t-btn.play-btn {
    background: var(--bg-elevated);
    color: var(--text-primary);
    border: 1px solid var(--border-subtle);
  }

  .t-btn.play-btn.active {
    background: var(--text-primary);
    color: var(--text-inverse);
  }

  .t-btn.rec-btn.active {
    background: var(--accent-red-soft);
    color: var(--accent-red);
  }

  .t-btn.accent-active {
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
  }

  .readout-group {
    display: flex;
    align-items: center;
    gap: 8px;
    background: var(--bg-root);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    padding: 4px 10px;
  }

  .timecode {
    font-size: 13px;
    font-weight: 500;
    color: var(--text-primary);
    letter-spacing: 0.02em;
  }

  .bar-beat {
    font-size: 11px;
    color: var(--text-muted);
    padding-left: 8px;
    border-left: 1px solid var(--border-subtle);
  }

  .tempo-group {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .bpm-wrap {
    width: 90px;
    display: flex;
  }

  .bpm-wrap :global(.num-field) {
    width: 100%;
  }

  .pill-btn {
    height: 30px;
    padding: 0 9px;
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    font-size: 12px;
    color: var(--text-secondary);
  }

  .pill-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .tool-group {
    display: flex;
    align-items: center;
    gap: 3px;
    background: var(--bg-root);
    padding: 3px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--border-subtle);
  }

  .tool-btn {
    width: 26px;
    height: 24px;
    border-radius: var(--radius-pill);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    transition: background 0.14s ease, color 0.14s ease;
  }

  .tool-btn:hover {
    color: var(--text-primary);
  }

  .tool-btn.selected {
    background: var(--accent-blue);
    color: var(--text-inverse);
  }

  .demo-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 11px;
    border-radius: var(--radius-sm);
    background: var(--bg-elevated);
    border: 1px solid var(--border-default);
    color: var(--text-primary);
    font-size: 12px;
    font-weight: 500;
    transition: background 0.14s ease, border-color 0.14s ease;
  }

  .demo-btn:hover:not(:disabled) {
    background: var(--bg-hover);
    border-color: var(--border-strong);
  }

  .master-meter {
    width: 54px;
    height: 6px;
    border-radius: var(--radius-pill);
    background: var(--bg-root);
    border: 1px solid var(--border-subtle);
    overflow: hidden;
  }

  .master-meter-fill {
    height: 100%;
    background: var(--accent-green);
    transition: width 0.04s linear;
  }

  .master-meter-fill.hot {
    background: var(--accent-red);
  }
</style>
