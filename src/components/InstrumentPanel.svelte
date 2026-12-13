<script lang="ts">
  import { onMount } from 'svelte';
  import { project } from '../state/project.svelte';
  import { audioEngine } from '../audio/AudioEngine';
  import {
    sampledInstrumentLoader,
    type PackLoadStatus,
  } from '../audio/instruments/SampledInstrumentLoader';
  import {
    createDefaultInstrument,
    DRUM_PADS,
    INSTRUMENT_PRESETS,
    type InstrumentType,
  } from '../audio/types';
  import CustomSelect from './ui/CustomSelect.svelte';
  import RotaryKnob from './ui/RotaryKnob.svelte';

  const instrumentOptions = [
    { value: 'sampledPack', label: 'Online Sound Pack (Real)' },
    { value: 'polySynth', label: 'Pop Poly Synth' },
    { value: 'electricKeys', label: 'Electric Keys' },
    { value: 'drumMachine', label: '808 / 909 Drums' },
    { value: 'pluckBass', label: 'Pluck / Analog Bass' },
  ];

  let packVersion = $state(0);
  onMount(() => {
    return sampledInstrumentLoader.onChange(() => {
      packVersion++;
    });
  });

  const waveOptions = [
    { value: 'sawtooth', label: 'Sawtooth' },
    { value: 'square', label: 'Square' },
    { value: 'triangle', label: 'Triangle' },
    { value: 'sine', label: 'Sine' },
  ];

  const miniKeys = [
    { offset: 0, black: false, label: 'C' },
    { offset: 1, black: true, label: '' },
    { offset: 2, black: false, label: 'D' },
    { offset: 3, black: true, label: '' },
    { offset: 4, black: false, label: 'E' },
    { offset: 5, black: false, label: 'F' },
    { offset: 6, black: true, label: '' },
    { offset: 7, black: false, label: 'G' },
    { offset: 8, black: true, label: '' },
    { offset: 9, black: false, label: 'A' },
    { offset: 10, black: true, label: '' },
    { offset: 11, black: false, label: 'B' },
    { offset: 12, black: false, label: 'C' },
  ];

  let activeTrack = $derived(project.selectedTrack);
  let isAudioTrack = $derived(
    activeTrack?.type === 'audio' || activeTrack?.type === 'group',
  );
  let inst = $derived(
    activeTrack && activeTrack.type !== 'audio' && activeTrack.type !== 'group'
      ? (activeTrack.instrument ??
          createDefaultInstrument(
            activeTrack.type === 'drums' ? 'drumMachine' : 'polySynth',
          ))
      : null,
  );
  let presetOptions = $derived(
    inst
      ? Object.keys(INSTRUMENT_PRESETS[inst.type]).map((name) => ({
          value: name,
          label: name,
        }))
      : [],
  );
  let onlinePackStatus = $derived.by<PackLoadStatus>(() => {
    void packVersion;
    if (inst?.type === 'sampledPack' && inst.onlinePackId) {
      return sampledInstrumentLoader.getStatus(inst.onlinePackId);
    }
    return 'idle';
  });

  function handleInstrumentTypeChange(trackId: string, nextType: InstrumentType) {
    project.setTrackInstrumentType(trackId, nextType);
    if (nextType === 'sampledPack') {
      const t = project.tracks.find((tr) => tr.id === trackId);
      const packId = t?.instrument?.onlinePackId;
      if (packId) {
        void audioEngine.ensureContext().then((ctx) => {
          void sampledInstrumentLoader.loadPack(ctx, packId);
        });
      }
    }
  }
</script>

{#if activeTrack && isAudioTrack}
  <div class="audio-guard">
    <div class="guard-badge mono">AUDIO TRACK</div>
    <h3>{activeTrack.name}</h3>
    <p>
      Built-in instruments only attach to <strong>MIDI</strong> or <strong>Drum</strong> tracks. Audio tracks play recorded or imported waveforms.
    </p>

    {#if project.tracks.some((t) => t.type !== 'audio')}
      {@const firstMidi = project.tracks.find((t) => t.type !== 'audio')}
      {#if firstMidi}
        <button
          class="guard-btn primary"
          onclick={() => project.selectTrack(firstMidi.id)}
        >
          Switch to {firstMidi.name}
        </button>
      {/if}
    {/if}

    <div class="guard-row">
      <button
        class="guard-btn"
        onclick={() => project.addTrack('instrument', 'Grand Piano', 'sampledPack')}
      >
        + Online Piano
      </button>
      <button
        class="guard-btn"
        onclick={() => project.addTrack('drums', 'Drum Machine', 'drumMachine')}
      >
        + Drum Kit
      </button>
    </div>
  </div>
{:else if activeTrack && inst}
  <div class="inst-panel">
    <div class="track-pill">
      <span class="swatch" style:background={activeTrack.color}></span>
      <span class="t-name">{activeTrack.name}</span>
      <button
        class="new-clip-btn"
        onclick={() => project.createMidiClip(activeTrack.id)}
        title="Insert Empty MIDI Clip (Ctrl+Shift+M)"
      >
        + MIDI Clip
      </button>
    </div>

    <div class="field-group">
      <span class="label">Instrument</span>
      <CustomSelect
        value={inst.type}
        options={instrumentOptions}
        compact
        onchange={(v) => handleInstrumentTypeChange(activeTrack.id, v as InstrumentType)}
      />
    </div>

    <div class="field-group">
      <div class="label-row">
        <span class="label">{inst.type === 'sampledPack' ? 'Online Pack' : 'Preset'}</span>
        {#if inst.type === 'sampledPack'}
          <span class="pack-status mono" class:ready={onlinePackStatus === 'ready'}>
            {onlinePackStatus === 'loading'
              ? 'Streaming…'
              : onlinePackStatus === 'ready'
                ? 'Ready'
                : onlinePackStatus === 'error'
                  ? 'Offline Fallback'
                  : 'Click note to load'}
          </span>
        {/if}
      </div>
      <CustomSelect
        value={inst.preset}
        options={presetOptions}
        compact
        onchange={(v) => project.setTrackInstrumentPreset(activeTrack.id, v)}
      />
    </div>

    {#if inst.type === 'polySynth' || inst.type === 'pluckBass'}
      <div class="field-group">
        <span class="label">Waveform</span>
        <div class="wave-strip" role="group" aria-label="Oscillator Waveform">
          {#each ['sine', 'triangle', 'sawtooth', 'square'] as wf}
            <button
              class="wave-btn"
              class:active={inst.waveform === wf}
              onclick={() =>
                project.updateTrackInstrument(activeTrack.id, {
                  waveform: wf as OscillatorType,
                })}
              title={wf}
            >
              <svg width="24" height="14" viewBox="0 0 24 14" fill="none">
                {#if wf === 'sine'}
                  <path d="M1 7 C4 1, 8 1, 12 7 C16 13, 20 13, 23 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                {:else if wf === 'triangle'}
                  <path d="M1 7 L6.5 2 L17.5 12 L23 7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                {:else if wf === 'sawtooth'}
                  <path d="M1 11 L11 2 L11 11 L22 2 L22 11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                {:else}
                  <path d="M1 11 L1 3 L12 3 L12 11 L23 11 L23 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                {/if}
              </svg>
            </button>
          {/each}
        </div>
      </div>
    {/if}

    <div class="card">
      <div class="card-head">
        <span>Tone & Env</span>
        <svg class="adsr-mini" width="62" height="20" viewBox="0 0 62 20" fill="none" aria-hidden="true">
          <path
            d={`M2 18 L${Math.round(4 + Math.min(1, inst.attack / 0.8) * 16)} 3 L${Math.round(22 + Math.min(1, inst.decay / 1.5) * 14)} 10 L42 10 L${Math.round(44 + Math.min(1, inst.release / 1.8) * 16)} 18`}
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </div>
      <div class="knob-grid">
        <RotaryKnob
          label="Cutoff"
          value={inst.cutoffHz}
          min={120}
          max={14000}
          step={50}
          defaultValue={2400}
          formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`)}
          onchange={(v) => project.updateTrackInstrument(activeTrack.id, { cutoffHz: v })}
        />
        <RotaryKnob
          label="Reso"
          value={inst.resonance}
          min={0.5}
          max={12}
          step={0.1}
          defaultValue={1.5}
          formatValue={(v) => `Q ${v.toFixed(1)}`}
          onchange={(v) => project.updateTrackInstrument(activeTrack.id, { resonance: v })}
        />
        <RotaryKnob
          label="Detune"
          value={inst.detune}
          min={-24}
          max={30}
          step={1}
          defaultValue={6}
          bipolar
          formatValue={(v) => `${v} ct`}
          onchange={(v) => project.updateTrackInstrument(activeTrack.id, { detune: v })}
        />
        <RotaryKnob
          label="Attack"
          value={inst.attack}
          min={0.002}
          max={0.8}
          step={0.005}
          defaultValue={0.01}
          formatValue={(v) => `${Math.round(v * 1000)}ms`}
          onchange={(v) => project.updateTrackInstrument(activeTrack.id, { attack: v })}
        />
        <RotaryKnob
          label="Decay"
          value={inst.decay}
          min={0.04}
          max={1.5}
          step={0.02}
          defaultValue={0.25}
          formatValue={(v) => `${v.toFixed(2)}s`}
          onchange={(v) => project.updateTrackInstrument(activeTrack.id, { decay: v })}
        />
        <RotaryKnob
          label="Release"
          value={inst.release}
          min={0.03}
          max={1.8}
          step={0.02}
          defaultValue={0.25}
          formatValue={(v) => `${v.toFixed(2)}s`}
          onchange={(v) => project.updateTrackInstrument(activeTrack.id, { release: v })}
        />
      </div>
    </div>

    <!-- Live Audition Pads / Mini Keys -->
    <div class="card">
      <div class="card-head">
        <span>{inst.type === 'drumMachine' ? 'Drum Pads' : `Audition (Oct ${project.qwertyOctave})`}</span>
        <span class="sub-hint mono">Keys: A–L</span>
      </div>

      {#if inst.type === 'drumMachine'}
        <div class="pad-grid">
          {#each DRUM_PADS as pad (pad.pitch)}
            <button
              class="drum-pad"
              class:lit={project.activeLiveNotes.includes(pad.pitch)}
              onpointerdown={() => void project.playLiveNoteOn(pad.pitch, 0.9, activeTrack.id)}
              onpointerup={() => project.playLiveNoteOff(pad.pitch, activeTrack.id)}
            >
              <span class="pad-short mono">{pad.short}</span>
              <span class="pad-name">{pad.name}</span>
            </button>
          {/each}
        </div>
      {:else}
        <div class="mini-keyboard">
          {#each miniKeys as k}
            {@const pitch = (project.qwertyOctave + 1) * 12 + k.offset}
            <button
              class="m-key"
              class:black={k.black}
              class:lit={project.activeLiveNotes.includes(pitch)}
              onpointerdown={() => void project.playLiveNoteOn(pitch, 0.85, activeTrack.id)}
              onpointerup={() => project.playLiveNoteOff(pitch, activeTrack.id)}
              onpointerleave={() => {
                if (project.activeLiveNotes.includes(pitch)) {
                  project.playLiveNoteOff(pitch, activeTrack.id);
                }
              }}
            >
              {#if !k.black}<span>{k.label}</span>{/if}
            </button>
          {/each}
        </div>
      {/if}
    </div>

    <!-- QWERTY + Web MIDI Controls -->
    <div class="midi-io">
      <div class="io-row">
        <span class="io-label">QWERTY Keyboard <span class="kbd">M</span></span>
        <button
          class="switch"
          class:on={project.computerMidiEnabled}
          onclick={() => (project.computerMidiEnabled = !project.computerMidiEnabled)}
          aria-label="Toggle QWERTY MIDI Keyboard"
        >
          <span class="knob"></span>
        </button>
      </div>

      <button class="midi-btn" onclick={() => void project.connectWebMidi()}>
        {#if project.webMidiConnected}
          Web MIDI: {project.midiDevices.length} device{project.midiDevices.length === 1 ? '' : 's'}
        {:else}
          Connect Hardware MIDI Controller
        {/if}
      </button>
    </div>
  </div>
{/if}

<style>
  .inst-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .track-pill {
    display: flex;
    align-items: center;
    gap: 8px;
    background: var(--bg-elevated);
    border: none;
    border-radius: var(--radius-sm);
    padding: 7px 9px;
  }

  .swatch {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .t-name {
    font-size: 12px;
    font-weight: 600;
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .new-clip-btn {
    font-size: 10px;
    font-weight: 600;
    padding: 3px 7px;
    border-radius: var(--radius-xs);
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
  }

  .new-clip-btn:hover {
    background: var(--accent-blue);
    color: var(--text-inverse);
  }

  .field-group {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .wave-strip {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
  }

  .wave-btn {
    height: 30px;
    border-radius: 6px;
    background: var(--bg-input);
    color: var(--text-secondary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .wave-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .wave-btn.active {
    background: var(--text-primary);
    color: var(--text-inverse);
  }

  .adsr-mini {
    color: var(--text-secondary);
    opacity: 0.75;
  }

  .label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .pack-status {
    font-size: 9.5px;
    color: var(--accent-amber);
  }

  .pack-status.ready {
    color: var(--accent-green);
  }

  .audio-guard {
    background: var(--bg-elevated);
    border: none;
    border-radius: var(--radius-md);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .guard-badge {
    align-self: flex-start;
    font-size: 9.5px;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: var(--radius-pill);
    background: rgba(255, 255, 255, 0.08);
    color: var(--text-secondary);
  }

  .audio-guard h3 {
    font-size: 14px;
    font-weight: 600;
  }

  .audio-guard p {
    font-size: 12px;
    color: var(--text-secondary);
    line-height: 1.5;
  }

  .guard-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  .guard-btn {
    height: 32px;
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    border: none;
    font-size: 11px;
    font-weight: 500;
    color: var(--text-primary);
  }

  .guard-btn:hover {
    background: var(--bg-hover);
    border-color: transparent;
  }

  .guard-btn.primary {
    background: var(--accent-blue);
    color: var(--text-inverse);
    border-color: transparent;
    font-weight: 600;
  }

  .label {
    font-size: 11px;
    color: var(--text-secondary);
  }

  .card {
    background: var(--bg-elevated);
    border: none;
    border-radius: var(--radius-md);
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .sub-hint {
    font-size: 10px;
    color: var(--text-muted);
  }

  .knob-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    justify-items: center;
    gap: 10px 6px;
  }

  .pad-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 5px;
  }

  .drum-pad {
    height: 46px;
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    border: none;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    transition: background 0.08s ease, border-color 0.08s ease, transform 0.06s ease;
  }

  .drum-pad:hover {
    background: var(--bg-hover);
    border-color: transparent;
  }

  .drum-pad.lit,
  .drum-pad:active {
    background: var(--accent-blue-soft);
    border-color: var(--accent-blue);
    transform: scale(0.96);
  }

  .pad-short {
    font-size: 10px;
    font-weight: 700;
    color: var(--text-primary);
  }

  .pad-name {
    font-size: 9px;
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 92%;
  }

  .mini-keyboard {
    display: flex;
    height: 58px;
    gap: 2px;
  }

  .m-key {
    flex: 1;
    border-radius: 0 0 5px 5px;
    background: #efe9f6;
    color: #302b3d;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding-bottom: 4px;
    font-size: 9px;
    font-weight: 700;
    transition: background 0.06s ease;
  }

  .m-key.black {
    background: #1f1c28;
    color: #fff;
    height: 62%;
    flex: 0.72;
    margin: 0 -4px;
    z-index: 2;
    border: none;
  }

  .m-key.lit {
    background: var(--accent-blue);
    color: var(--text-inverse);
  }

  .midi-io {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .io-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--bg-input);
    border: none;
    border-radius: var(--radius-sm);
    padding: 8px 10px;
  }

  .io-label {
    font-size: 12px;
    color: var(--text-primary);
  }

  .kbd {
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--text-muted);
    margin-left: 4px;
  }

  .switch {
    width: 34px;
    height: 18px;
    border-radius: var(--radius-pill);
    background: var(--bg-active);
    position: relative;
    transition: background 0.14s ease;
  }

  .switch.on {
    background: var(--accent-blue);
  }

  .knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--text-primary);
    transition: transform 0.14s ease;
  }

  .switch.on .knob {
    transform: translateX(16px);
  }

  .midi-btn {
    height: 32px;
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    border: none;
    font-size: 11px;
    font-weight: 500;
    color: var(--text-secondary);
  }

  .midi-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
    border-color: transparent;
  }
</style>
