<script lang="ts">
  import { project } from '../state/project.svelte';
  import { DRUM_PADS } from '../audio/types';
  import { boostAccent } from '../utils/color';

  // Standard DAW layout: high percussion (Cowbell/Crash) on top, Kick on the bottom
  const ORDERED_PADS = [...DRUM_PADS].reverse();

  let activeClip = $derived(project.selectedMidiClip);
  let activeTrack = $derived(
    activeClip
      ? project.tracks.find((t) => t.id === activeClip.trackId) ?? null
      : project.selectedTrack,
  );
  let padAccent = $derived(
    activeTrack ? boostAccent(activeTrack.color) : 'var(--accent-blue)',
  );

  let stepsPerBar = $derived(Math.max(4, project.timeSigNumerator * 4));

  // Show steps for the full length of the clip (scrollable horizontally)
  let totalSteps = $derived.by(() => {
    if (!activeClip) return stepsPerBar;
    const clipBeats = activeClip.duration / project.beatDurationSeconds;
    return Math.max(stepsPerBar, Math.ceil(clipBeats * 4));
  });

  let loopSteps = $derived.by(() => {
    if (!activeClip) return totalSteps;
    const lb = activeClip.loopLengthBeats ?? activeClip.duration / project.beatDurationSeconds;
    return Math.max(4, Math.round(lb * 4));
  });

  let currentStep = $derived.by(() => {
    if (!project.isPlaying || !activeClip) return -1;
    const relSec = project.positionSeconds - activeClip.startTime;
    if (relSec < 0 || relSec >= activeClip.duration) return -1;
    const relBeat = relSec / project.beatDurationSeconds;
    return Math.floor(relBeat * 4) % totalSteps;
  });

  let scrubbingRuler = $state(false);

  function seekToStep(step: number) {
    if (!activeClip) return;
    const targetSec = activeClip.startTime + step * 0.25 * project.beatDurationSeconds;
    project.seek(Math.max(0, targetSec));
  }

  function isStepActive(pitch: number, step: number): boolean {
    if (!activeClip) return false;
    const localStep = step % loopSteps;
    const startBeat = localStep * 0.25;
    return activeClip.notes.some(
      (n) => !n.muted && n.pitch === pitch && Math.abs(n.startBeat - startBeat) < 0.05,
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
    // Block placing drum hits beyond the editable clip/loop length
    if (step >= loopSteps) {
      project.showToast(
        `Beyond clip loop (${loopSteps / 4} beats) — increase clip Length or Loop first`,
      );
      return;
    }
    project.toggleDrumStep(clip.id, pitch, step);
  }
</script>

<div class="beat-maker" style:--pad-accent={padAccent}>
  <div class="bm-scroll">
    <!-- Interactive Bar header ruler (click or drag to move timeline playhead) -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="bm-ruler-row"
      onpointerup={() => (scrubbingRuler = false)}
      onpointerleave={() => (scrubbingRuler = false)}
    >
      <div class="pad-spacer mono">{totalSteps} STEPS</div>
      <div
        class="steps-grid ruler-grid"
        style:grid-template-columns={`repeat(${totalSteps}, minmax(30px, 1fr))`}
      >
        {#each Array(totalSteps) as _, s}
          <button
            class="ruler-cell mono"
            class:bar-start={s % stepsPerBar === 0}
            class:playing={currentStep === s}
            onpointerdown={(e) => {
              if (e.button !== 0) return;
              scrubbingRuler = true;
              seekToStep(s);
            }}
            onpointerenter={() => {
              if (scrubbingRuler) seekToStep(s);
            }}
            title={`Jump playhead to step ${s + 1}`}
          >
            {#if s % stepsPerBar === 0}
              {Math.floor(s / stepsPerBar) + 1}
            {:else if s % 4 === 0}
              ·
            {/if}
          </button>
        {/each}
      </div>
    </div>

    {#each ORDERED_PADS as pad (pad.pitch)}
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

        <div
          class="steps-grid"
          style:grid-template-columns={`repeat(${totalSteps}, minmax(30px, 1fr))`}
        >
          {#each Array(totalSteps) as _, s}
            {@const active = isStepActive(pad.pitch, s)}
            {@const isLoopGhost = s >= loopSteps}
            <button
              class="step-cell"
              class:beat-group={Math.floor(s / 4) % 2 === 1}
              class:bar-start={s > 0 && s % stepsPerBar === 0}
              class:loop-ghost={isLoopGhost}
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
</div>

<style>
  .beat-maker {
    width: 100%;
    height: 100%;
    overflow: auto;
  }

  .bm-scroll {
    min-width: 100%;
    width: max-content;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding-bottom: 4px;
  }

  .bm-ruler-row {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 18px;
    flex-shrink: 0;
  }

  .pad-spacer {
    width: 112px;
    flex-shrink: 0;
    position: sticky;
    left: 0;
    z-index: 4;
    background: var(--bg-surface);
    font-size: 9px;
    font-weight: 600;
    color: var(--text-muted);
    padding-left: 8px;
  }

  .ruler-cell {
    font-size: 9.5px;
    color: var(--text-muted);
    display: flex;
    align-items: center;
    padding-left: 3px;
    height: 100%;
    border-radius: 4px;
    cursor: pointer;
  }

  .ruler-cell:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .ruler-cell.bar-start {
    color: var(--text-secondary);
    font-weight: 700;
  }

  .ruler-cell.playing {
    background: var(--text-primary);
    color: var(--text-inverse);
    font-weight: 700;
  }

  .bm-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-height: 22px;
  }

  .pad-btn {
    width: 112px;
    flex-shrink: 0;
    height: 100%;
    padding: 0 8px;
    border-radius: 6px;
    background: var(--bg-input);
    display: flex;
    align-items: center;
    gap: 6px;
    text-align: left;
    position: sticky;
    left: 0;
    z-index: 4;
  }

  .pad-btn:hover {
    background: var(--bg-hover);
  }

  .short {
    font-size: 9px;
    font-weight: 700;
    color: var(--pad-accent);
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
    gap: 3px;
  }

  .step-cell {
    height: 100%;
    border-radius: 4px;
    background: var(--bg-input);
    transition: background 0.08s ease, opacity 0.08s ease;
  }

  .step-cell.beat-group {
    background: var(--bg-hover);
  }

  .step-cell.bar-start {
    margin-left: 4px;
  }

  .step-cell:hover {
    filter: brightness(1.18);
  }

  .step-cell.active {
    background: var(--pad-accent);
  }

  .step-cell.loop-ghost {
    opacity: 0.35;
    cursor: not-allowed;
  }

  .step-cell.playing {
    box-shadow: inset 0 0 0 1.5px var(--text-primary);
  }
</style>
