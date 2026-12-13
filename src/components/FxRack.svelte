<script lang="ts">
  import { project } from '../state/project.svelte';
  import { EFFECT_LABELS, type EffectType } from '../audio/types';
  import CustomSelect from './ui/CustomSelect.svelte';
  import RotaryKnob from './ui/RotaryKnob.svelte';
  import NumberField from './ui/NumberField.svelte';
  import Icons from './Icons.svelte';

  let selectedAddType = $state<EffectType>('eq3');

  const effectOptions = (Object.keys(EFFECT_LABELS) as EffectType[]).map((k) => ({
    value: k,
    label: EFFECT_LABELS[k],
  }));

  const delayDivOptions = [
    { value: '1/16', label: '1/16' },
    { value: '1/8', label: '1/8' },
    { value: '1/8D', label: '1/8 Dotted' },
    { value: '1/4', label: '1/4' },
    { value: '1/2', label: '1/2' },
  ];

  const reverbPresetOptions = [
    { value: 'room', label: 'Room' },
    { value: 'plate', label: 'Plate' },
    { value: 'hall', label: 'Hall' },
  ];

  const filterModeOptions = [
    { value: 'lowpass', label: 'Low Pass' },
    { value: 'highpass', label: 'High Pass' },
    { value: 'bandpass', label: 'Band Pass' },
  ];

  function addSelectedEffect() {
    if (!project.selectedTrack) return;
    project.addTrackEffect(project.selectedTrack.id, selectedAddType);
  }
</script>

{#if project.selectedTrack}
  {@const track = project.selectedTrack}
  <div class="fx-rack">
    <div class="track-pill">
      <span class="swatch" style:background={track.color}></span>
      <span class="t-name">{track.name}</span>
      <span class="fx-count mono">{track.effects.length} FX</span>
    </div>

    <div class="add-row">
      <CustomSelect
        value={selectedAddType}
        options={effectOptions}
        compact
        onchange={(v) => (selectedAddType = v as EffectType)}
      />
      <button class="add-fx-btn" onclick={addSelectedEffect} title="Add Effect to Chain">
        <Icons name="plus" size={14} />
      </button>
    </div>

    {#if track.effects.length === 0}
      <div class="empty-fx">
        No effects on <strong>{track.name}</strong>. Pick an effect above and click <strong>+</strong> to shape your sound.
      </div>
    {:else}
      <div class="fx-list">
        {#each track.effects as fx, idx (fx.id)}
          <div class="fx-card" class:bypassed={!fx.enabled}>
            <div class="fx-header">
              <div class="fx-title-row">
                <button
                  class="power-dot"
                  class:on={fx.enabled}
                  onclick={() => project.toggleTrackEffect(track.id, fx.id)}
                  title={fx.enabled ? 'Bypass Effect' : 'Enable Effect'}
                  aria-label="Toggle Effect"
                ></button>
                <span class="fx-name">{fx.name}</span>
                <svg class="fx-glyph" width="26" height="12" viewBox="0 0 26 12" fill="none" aria-hidden="true">
                  {#if fx.type === 'eq3'}
                    <path d="M1 8 Q6 3, 13 6 T25 4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
                  {:else if fx.type === 'filter'}
                    <path d="M1 4 H13 Q17 4, 20 8 L25 11" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
                  {:else if fx.type === 'delay'}
                    <path d="M3 10 V2 M9 10 V4 M15 10 V6.5 M21 10 V8.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                  {:else if fx.type === 'reverb'}
                    <path d="M2 10 L4 2 L8 5 L14 7.5 L24 10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
                  {:else if fx.type === 'compressor'}
                    <path d="M2 10 L13 4 L24 2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
                  {:else}
                    <path d="M1 10 C6 10, 9 2, 13 6 C17 10, 20 2, 25 2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" />
                  {/if}
                </svg>
              </div>

              <div class="fx-actions">
                <button
                  class="mini-icon"
                  disabled={idx === 0}
                  onclick={() => project.moveTrackEffect(track.id, fx.id, -1)}
                  title="Move Up"
                  aria-label="Move Effect Up"
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M2 6.5L5 3.5L8 6.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </button>
                <button
                  class="mini-icon"
                  disabled={idx === track.effects.length - 1}
                  onclick={() => project.moveTrackEffect(track.id, fx.id, 1)}
                  title="Move Down"
                  aria-label="Move Effect Down"
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </button>
                <button
                  class="mini-icon danger"
                  onclick={() => project.removeTrackEffect(track.id, fx.id)}
                  title="Remove Effect"
                  aria-label="Remove Effect"
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M2 5H8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
                  </svg>
                </button>
              </div>
            </div>

            <div class="fx-body">
              {#if fx.type === 'eq3'}
                <div class="knob-grid cols-3">
                  <RotaryKnob
                    label="Low"
                    value={Number(fx.params.lowDb ?? 0)}
                    min={-12}
                    max={12}
                    step={0.5}
                    defaultValue={0}
                    bipolar
                    formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} dB`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'lowDb', v)}
                  />
                  <RotaryKnob
                    label="Mid"
                    value={Number(fx.params.midDb ?? 0)}
                    min={-12}
                    max={12}
                    step={0.5}
                    defaultValue={0}
                    bipolar
                    formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} dB`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'midDb', v)}
                  />
                  <RotaryKnob
                    label="High"
                    value={Number(fx.params.highDb ?? 0)}
                    min={-12}
                    max={12}
                    step={0.5}
                    defaultValue={0}
                    bipolar
                    formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} dB`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'highDb', v)}
                  />
                </div>
                <div class="param-row">
                  <span class="p-label">Mid Freq</span>
                  <NumberField
                    value={Number(fx.params.midFreq ?? 1000)}
                    min={200}
                    max={6000}
                    step={50}
                    unit="Hz"
                    compact
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'midFreq', v)}
                  />
                </div>
              {:else if fx.type === 'delay'}
                <div class="param-row">
                  <span class="p-label">Sync</span>
                  <div class="w-120">
                    <CustomSelect
                      value={String(fx.params.division ?? '1/8')}
                      options={delayDivOptions}
                      compact
                      onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'division', v)}
                    />
                  </div>
                </div>
                <div class="knob-grid cols-3">
                  <RotaryKnob
                    label="Feedback"
                    value={Number(fx.params.feedback ?? 0.35)}
                    min={0}
                    max={0.85}
                    step={0.01}
                    defaultValue={0.35}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'feedback', v)}
                  />
                  <RotaryKnob
                    label="Damp"
                    value={Number(fx.params.dampHz ?? 4500)}
                    min={600}
                    max={14000}
                    step={100}
                    defaultValue={4500}
                    formatValue={(v) => `${Math.round(v)} Hz`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'dampHz', v)}
                  />
                  <RotaryKnob
                    label="Mix"
                    value={Number(fx.params.mix ?? 0.28)}
                    min={0}
                    max={1}
                    step={0.01}
                    defaultValue={0.28}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'mix', v)}
                  />
                </div>
              {:else if fx.type === 'reverb'}
                <div class="param-row">
                  <span class="p-label">Space</span>
                  <div class="w-120">
                    <CustomSelect
                      value={String(fx.params.preset ?? 'plate')}
                      options={reverbPresetOptions}
                      compact
                      onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'preset', v)}
                    />
                  </div>
                </div>
                <div class="knob-grid cols-2">
                  <RotaryKnob
                    label="Decay"
                    value={Number(fx.params.decay ?? 1.8)}
                    min={0.3}
                    max={5}
                    step={0.1}
                    defaultValue={1.8}
                    formatValue={(v) => `${v.toFixed(1)}s`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'decay', v)}
                  />
                  <RotaryKnob
                    label="Mix"
                    value={Number(fx.params.mix ?? 0.28)}
                    min={0}
                    max={1}
                    step={0.01}
                    defaultValue={0.28}
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'mix', v)}
                  />
                </div>
              {:else if fx.type === 'compressor'}
                <div class="knob-grid cols-3">
                  <RotaryKnob
                    label="Thresh"
                    value={Number(fx.params.threshold ?? -18)}
                    min={-50}
                    max={0}
                    step={1}
                    defaultValue={-18}
                    formatValue={(v) => `${v.toFixed(0)} dB`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'threshold', v)}
                  />
                  <RotaryKnob
                    label="Ratio"
                    value={Number(fx.params.ratio ?? 4)}
                    min={1}
                    max={20}
                    step={0.5}
                    defaultValue={4}
                    formatValue={(v) => `${v.toFixed(1)}:1`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'ratio', v)}
                  />
                  <RotaryKnob
                    label="Makeup"
                    value={Number(fx.params.makeupDb ?? 0)}
                    min={-6}
                    max={18}
                    step={0.5}
                    defaultValue={0}
                    formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)} dB`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'makeupDb', v)}
                  />
                </div>
                <div class="param-pair">
                  <NumberField
                    value={Number(fx.params.attack ?? 10)}
                    min={1}
                    max={200}
                    step={1}
                    unit="ms"
                    compact
                    title="Attack (ms)"
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'attack', v)}
                  />
                  <NumberField
                    value={Number(fx.params.release ?? 150)}
                    min={20}
                    max={900}
                    step={10}
                    unit="ms"
                    compact
                    title="Release (ms)"
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'release', v)}
                  />
                </div>
              {:else if fx.type === 'filter'}
                <div class="param-row">
                  <span class="p-label">Type</span>
                  <div class="w-120">
                    <CustomSelect
                      value={String(fx.params.mode ?? 'lowpass')}
                      options={filterModeOptions}
                      compact
                      onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'mode', v)}
                    />
                  </div>
                </div>
                <div class="knob-grid cols-2">
                  <RotaryKnob
                    label="Cutoff"
                    value={Number(fx.params.freq ?? 2400)}
                    min={60}
                    max={16000}
                    step={50}
                    defaultValue={2400}
                    formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} kHz` : `${Math.round(v)} Hz`)}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'freq', v)}
                  />
                  <RotaryKnob
                    label="Reso"
                    value={Number(fx.params.q ?? 1.2)}
                    min={0.5}
                    max={14}
                    step={0.1}
                    defaultValue={1.2}
                    formatValue={(v) => `Q ${v.toFixed(1)}`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'q', v)}
                  />
                </div>
              {:else if fx.type === 'overdrive'}
                <div class="knob-grid cols-3">
                  <RotaryKnob
                    label="Drive"
                    value={Number(fx.params.drive ?? 0.35)}
                    min={0}
                    max={1}
                    step={0.01}
                    defaultValue={0.35}
                    accent="var(--accent-amber)"
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'drive', v)}
                  />
                  <RotaryKnob
                    label="Tone"
                    value={Number(fx.params.toneHz ?? 4200)}
                    min={800}
                    max={14000}
                    step={100}
                    defaultValue={4200}
                    accent="var(--accent-amber)"
                    formatValue={(v) => `${(v / 1000).toFixed(1)} kHz`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'toneHz', v)}
                  />
                  <RotaryKnob
                    label="Mix"
                    value={Number(fx.params.mix ?? 0.4)}
                    min={0}
                    max={1}
                    step={0.01}
                    defaultValue={0.4}
                    accent="var(--accent-amber)"
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onchange={(v) => project.updateTrackEffectParam(track.id, fx.id, 'mix', v)}
                  />
                </div>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  .fx-rack {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .track-pill {
    display: flex;
    align-items: center;
    gap: 8px;
    background: var(--bg-elevated);
    border: none;
    border-radius: var(--radius-sm);
    padding: 8px 10px;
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
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .fx-count {
    font-size: 10px;
    color: var(--text-muted);
  }

  .add-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .add-fx-btn {
    width: 30px;
    height: 28px;
    flex-shrink: 0;
    border-radius: var(--radius-sm);
    background: var(--accent-blue);
    color: var(--text-inverse);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: filter 0.12s ease;
  }

  .add-fx-btn:hover {
    filter: brightness(1.08);
  }

  .empty-fx {
    font-size: 12px;
    color: var(--text-muted);
    line-height: 1.5;
    padding: 14px;
    border-radius: var(--radius-sm);
    border: none;
    background: rgba(255, 255, 255, 0.015);
  }

  .fx-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .fx-card {
    background: var(--bg-elevated);
    border: none;
    border-radius: var(--radius-md);
    overflow: visible;
    transition: opacity 0.15s ease;
  }

  .fx-card.bypassed {
    opacity: 0.55;
  }

  .fx-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px;
    border-bottom: none;
  }

  .fx-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .power-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--bg-active);
    border: none;
    transition: background 0.14s ease, box-shadow 0.14s ease;
  }

  .power-dot.on {
    background: var(--accent-blue);
    border-color: var(--accent-blue);
    box-shadow: 0 0 8px rgba(165, 192, 255, 0.6);
  }

  .fx-name {
    font-size: 12px;
    font-weight: 600;
  }

  .fx-glyph {
    color: var(--text-muted);
    margin-left: 2px;
    opacity: 0.85;
  }

  .fx-actions {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .mini-icon {
    width: 22px;
    height: 22px;
    border-radius: 5px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-muted);
  }

  .mini-icon:hover:not(:disabled) {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .mini-icon.danger:hover {
    background: var(--accent-red-soft);
    color: var(--accent-red);
  }

  .fx-body {
    padding: 12px 10px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .knob-grid {
    display: grid;
    justify-items: center;
    gap: 8px;
  }

  .knob-grid.cols-3 {
    grid-template-columns: repeat(3, 1fr);
  }

  .knob-grid.cols-2 {
    grid-template-columns: repeat(2, 1fr);
  }

  .param-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .param-pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  .p-label {
    font-size: 11px;
    color: var(--text-secondary);
  }

  .w-120 {
    width: 124px;
  }
</style>
