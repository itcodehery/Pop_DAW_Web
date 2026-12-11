<script lang="ts">
  import { project } from '../state/project.svelte';
  import { DRUM_PADS } from '../audio/types';

  const STEPS = 16;

  let activeClip = $derived(project.selectedMidiClip);
  let activeTrack = $derived(
    activeClip
      ? project.tracks.find((t) => t.id === activeClip.trackId) ?? null
      : project.selectedTrack,
  );

  let currentStep = $derived.by(() => {
    if (!project.isPlaying || !activeClip) return -1;
    const relSec = project.positionSeconds - activeClip.startTime;
    if (relSec < 0 || relSec >= activeClip.duration) return -1;
    const relBeat = relSec / project.beatDurationSeconds;
    return Math.floor(relBeat * 4) % STEPS;
  });

  function isStepActive(pitch: number, step: number): boolean {
    if (!activeClip) return false;
    const startBeat = step * 0.25;
    return activeClip.notes.some(
      (n) => n.pitch === pitch && Math.abs(n.startBeat - startBeat) < 0.05,
    );
  }

  function toggleStep(pitch: number, step: number) {
    let clip = activeClip;
    if (!clip) {
      const drumTrack =
        project.selectedTrack?.type === 'drums'
          ? project.selectedTrack
          : project.tracks.find((t) => t.type === 'drums') ??
            project.addTrack('drums', 'Drum Machine');
      clip = project.createMidiClip(drumTrack.id, 0, 1);
    }
    if (!clip) return;
    project.toggleDrumStep(clip.id, pitch, step);
  }
</script>

<div class="beat-maker">
  {#each DRUM_PADS as pad (pad.pitch)}
    <div class="bm-row">
      <button
        class="pad-btn"
        onclick={() => {
          if (activeTrack) void project.playLiveNoteOn(pad.pitch, 0.9, activeTrack.id);
        }}
        title={`Audition ${pad.name}`}
      >
        <span class="short mono">{pad.short}</span>
        <span class="name">{pad.name}</span>
      </button>

      <div class="steps-grid">
        {#each Array(STEPS) as _, s}
          {@const active = isStepActive(pad.pitch, s)}
          <button
            class="step-cell"
            class:beat-group={Math.floor(s / 4) % 2 === 1}
            class:active
            class:playing={currentStep === s}
            onclick={() => toggleStep(pad.pitch, s)}
            aria-label={`${pad.name} step ${s + 1}`}
          ></button>
        {/each}
      </div>
    </div>
  {/each}
</div>

<style>
  .beat-maker {
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 3px;
    overflow-y: auto;
  }

  .bm-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-height: 20px;
  }

  .pad-btn {
    width: 112px;
    flex-shrink: 0;
    height: 100%;
    padding: 0 8px;
    border-radius: 5px;
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    display: flex;
    align-items: center;
    gap: 6px;
    text-align: left;
  }

  .pad-btn:hover {
    background: var(--bg-hover);
    border-color: var(--border-default);
  }

  .short {
    font-size: 9px;
    font-weight: 700;
    color: var(--accent-blue);
  }

  .name {
    font-size: 11px;
    color: var(--text-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .steps-grid {
    flex: 1;
    height: 100%;
    display: grid;
    grid-template-columns: repeat(16, 1fr);
    gap: 3px;
  }

  .step-cell {
    height: 100%;
    border-radius: 4px;
    background: #1f1c28;
    border: 1px solid var(--border-subtle);
    transition: background 0.08s ease, border-color 0.08s ease;
  }

  .step-cell.beat-group {
    background: #2b2637;
  }

  .step-cell:hover {
    border-color: var(--border-strong);
  }

  .step-cell.active {
    background: var(--accent-blue);
    border-color: rgba(255, 255, 255, 0.3);
  }

  .step-cell.playing {
    box-shadow: inset 0 0 0 1.5px #ffffff;
  }
</style>
