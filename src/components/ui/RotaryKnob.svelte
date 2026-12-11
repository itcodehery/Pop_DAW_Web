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
    size = 34,
    bipolar = false,
    accent = 'var(--accent-blue)',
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

  function polarToCartesian(cx: number, cy: number, r: number, deg: number) {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
  }

  function arcPath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
    if (Math.abs(endAngle - startAngle) < 0.5) return '';
    const s = polarToCartesian(cx, cy, r, startAngle);
    const e = polarToCartesian(cx, cy, r, endAngle);
    const largeArc = Math.abs(endAngle - startAngle) > 180 ? 1 : 0;
    const sweep = endAngle > startAngle ? 1 : 0;
    return `M ${s.x} ${s.y} A ${r} ${r} 0 ${largeArc} ${sweep} ${e.x} ${e.y}`;
  }

  let trackArc = $derived(arcPath(20, 20, 15, START_DEG, START_DEG + SWEEP_DEG));
  let activeArc = $derived(
    bipolar
      ? arcPath(20, 20, 15, 0, angleDeg)
      : arcPath(20, 20, 15, START_DEG, angleDeg),
  );
  let pointerPos = $derived(polarToCartesian(20, 20, 10.5, angleDeg));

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
    const scale = e.shiftKey ? 0.0025 : 0.008;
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
<div class="knob-wrap" class:dragging>
  {#if dragging}
    <div class="knob-tooltip mono">{formatValue(value)}</div>
  {/if}

  <div
    class="knob-dial"
    style:width={`${size}px`}
    style:height={`${size}px`}
    onpointerdown={handlePointerDown}
    onpointermove={handlePointerMove}
    onpointerup={handlePointerUp}
    ondblclick={handleDblClick}
    title={`${label ? label + ': ' : ''}${formatValue(value)} (Drag vertically, double-click to reset)`}
  >
    <svg viewBox="0 0 40 40" width={size} height={size}>
      <!-- Background dial circle -->
      <circle cx="20" cy="20" r="12.5" fill="var(--bg-input)" stroke="var(--border-subtle)" stroke-width="1" />
      <!-- Track arc -->
      <path d={trackArc} fill="none" stroke="rgba(255,255,255,0.1)" stroke-width="2.4" stroke-linecap="round" />
      <!-- Active value arc -->
      {#if activeArc}
        <path d={activeArc} fill="none" stroke={accent} stroke-width="2.4" stroke-linecap="round" />
      {/if}
      <!-- Indicator needle -->
      <line
        x1="20"
        y1="20"
        x2={pointerPos.x}
        y2={pointerPos.y}
        stroke="#f4f4f6"
        stroke-width="1.8"
        stroke-linecap="round"
      />
    </svg>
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
    gap: 3px;
  }

  .knob-dial {
    cursor: ns-resize;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .knob-label {
    font-size: 10px;
    color: var(--text-muted);
    white-space: nowrap;
  }

  /* Ref 2 high-contrast light floating tooltip */
  .knob-tooltip {
    position: absolute;
    bottom: calc(100% + 5px);
    left: 50%;
    transform: translateX(-50%);
    background: #f4f4f6;
    color: #111113;
    font-size: 10px;
    font-weight: 600;
    padding: 3px 7px;
    border-radius: 6px;
    white-space: nowrap;
    box-shadow: var(--shadow-popover);
    pointer-events: none;
    z-index: 250;
  }
</style>
