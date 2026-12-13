<script lang="ts">
  interface Props {
    value: number;
    min: number;
    max: number;
    defaultValue?: number;
    step?: number;
    label?: string;
    size?: number;
    bipolar?: boolean;
    accent?: string;
    formatValue?: (v: number) => string;
    onchange: (value: number) => void;
  }

  let {
    value,
    min,
    max,
    defaultValue = 0,
    step = 0.01,
    label = '',
    size = 44,
    bipolar = false,
    accent = 'var(--knob-needle)',
    formatValue = (v: number) => v.toFixed(1),
    onchange,
  }: Props = $props();

  let dragging = $state(false);
  let startY = 0;
  let startVal = 0;

  // Sweep from -135 deg to +135 deg (270 deg total)
  const START_DEG = -135;
  const SWEEP_DEG = 270;

  let norm = $derived(Math.max(0, Math.min(1, (value - min) / (max - min || 1))));
  let angleDeg = $derived(START_DEG + norm * SWEEP_DEG);
  let dialSize = $derived(Math.max(32, Math.round(size * 1.15)));

  function handlePointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    dragging = true;
    startY = e.clientY;
    startVal = value;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: PointerEvent) {
    if (!dragging) return;
    const dy = startY - e.clientY;
    const range = max - min;
    const scale = e.shiftKey ? 0.0025 : 0.0075;
    const raw = Math.max(min, Math.min(max, startVal + dy * range * scale));
    const snapped = Math.round(raw / step) * step;
    onchange(Math.max(min, Math.min(max, Number(snapped.toFixed(4)))));
  }

  function handlePointerUp(e: PointerEvent) {
    if (!dragging) return;
    dragging = false;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  function handleDblClick() {
    onchange(defaultValue);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="knob-wrap" class:dragging data-bipolar={bipolar ? '1' : undefined}>
  {#if dragging}
    <div class="knob-tooltip mono">{formatValue(value)}</div>
  {/if}

  <div
    class="knob-dial"
    style:width={`${dialSize}px`}
    style:height={`${dialSize}px`}
    onpointerdown={handlePointerDown}
    onpointermove={handlePointerMove}
    onpointerup={handlePointerUp}
    ondblclick={handleDblClick}
    title={`${label ? label + ': ' : ''}${formatValue(value)} (Drag vertically, double-click to reset)`}
  >
    <div class="knob-body" style:transform={`rotate(${angleDeg}deg)`}>
      <span
        class="knob-notch"
        style:background={accent && !accent.includes('var(--accent-') ? accent : 'var(--knob-needle)'}
      ></span>
    </div>
  </div>

  {#if label}
    <span class="knob-label">{label}</span>
  {/if}
</div>

<style>
  .knob-wrap {
    position: relative;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
  }

  .knob-dial {
    cursor: ns-resize;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
  }

  .knob-body {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    background: var(--knob-body);
    position: relative;
    display: flex;
    justify-content: center;
    transition: background 0.12s ease;
    will-change: transform;
  }

  .knob-dial:hover .knob-body,
  .knob-wrap.dragging .knob-body {
    background: var(--knob-body-hover);
  }

  /* Crisp Neutone single radial indicator notch */
  .knob-notch {
    position: absolute;
    top: 10%;
    width: 2.5px;
    height: 28%;
    border-radius: 1.5px;
    background: var(--knob-needle);
  }

  .knob-label {
    font-size: 10px;
    font-weight: 500;
    color: var(--text-secondary);
    white-space: nowrap;
    letter-spacing: 0.02em;
  }

  .knob-tooltip {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 50%;
    transform: translateX(-50%);
    background: var(--text-primary);
    color: var(--text-inverse);
    font-size: 10px;
    font-weight: 600;
    padding: 3px 6px;
    border-radius: 6px;
    white-space: nowrap;
    box-shadow: var(--shadow-soft);
    pointer-events: none;
    z-index: 250;
  }
</style>
