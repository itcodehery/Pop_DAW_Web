<script lang="ts">
  interface Props {
    value: number;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    decimals?: number;
    compact?: boolean;
    title?: string;
    onchange: (value: number) => void;
  }

  let {
    value,
    min = -Infinity,
    max = Infinity,
    step = 1,
    unit = '',
    decimals = 0,
    compact = false,
    title = '',
    onchange,
  }: Props = $props();

  let editing = $state(false);
  let draft = $state('');
  let dragging = $state(false);
  let dragStartY = 0;
  let dragStartVal = 0;
  let inputEl = $state<HTMLInputElement | null>(null);

  function clamp(v: number): number {
    const clamped = Math.max(min, Math.min(max, v));
    const factor = Math.pow(10, decimals);
    return Math.round(clamped * factor) / factor;
  }

  function nudge(dir: 1 | -1) {
    onchange(clamp(value + dir * step));
  }

  function startEdit() {
    draft = String(Number(value.toFixed(decimals)));
    editing = true;
    queueMicrotask(() => {
      inputEl?.focus();
      inputEl?.select();
    });
  }

  function commitEdit() {
    if (!editing) return;
    const parsed = Number(draft);
    if (!Number.isNaN(parsed)) {
      onchange(clamp(parsed));
    }
    editing = false;
  }

  function handlePointerDown(e: PointerEvent) {
    if (editing || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('.steppers')) return;

    dragging = true;
    dragStartY = e.clientY;
    dragStartVal = value;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: PointerEvent) {
    if (!dragging) return;
    const dy = dragStartY - e.clientY;
    const sensitivity = e.shiftKey ? 0.25 : 1;
    const stepsMoved = Math.round((dy / 4) * sensitivity);
    if (stepsMoved !== 0) {
      onchange(clamp(dragStartVal + stepsMoved * step));
    }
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

  let formatted = $derived(
    decimals > 0 ? value.toFixed(decimals) : String(Math.round(value)),
  );
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="num-field"
  class:compact
  class:dragging
  {title}
  onpointerdown={handlePointerDown}
  onpointermove={handlePointerMove}
  onpointerup={handlePointerUp}
  ondblclick={startEdit}
>
  <div class="val-wrap">
    {#if editing}
      <input
        bind:this={inputEl}
        class="edit-input mono"
        type="text"
        inputmode="decimal"
        bind:value={draft}
        onblur={commitEdit}
        onkeydown={(e) => {
          if (e.key === 'Enter') commitEdit();
          if (e.key === 'Escape') editing = false;
        }}
      />
    {:else}
      <span class="val-text mono">{formatted}</span>
    {/if}
    {#if unit}
      <span class="unit-label">{unit}</span>
    {/if}
  </div>

  <div class="steppers">
    <button
      type="button"
      class="step-btn"
      onclick={(e) => {
        e.stopPropagation();
        nudge(1);
      }}
      tabindex="-1"
      aria-label="Increment"
    >
      <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
        <path d="M2 6.5L5 3.5L8 6.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
    <button
      type="button"
      class="step-btn"
      onclick={(e) => {
        e.stopPropagation();
        nudge(-1);
      }}
      tabindex="-1"
      aria-label="Decrement"
    >
      <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
        <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>
  </div>
</div>

<style>
  .num-field {
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    height: 32px;
    padding: 0 4px 0 9px;
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    gap: 4px;
    cursor: ns-resize;
    transition: border-color 0.12s ease, background 0.12s ease;
    min-width: 0;
  }

  .num-field.compact {
    height: 28px;
    padding: 0 3px 0 7px;
  }

  .num-field:hover,
  .num-field.dragging {
    border-color: var(--border-strong);
    background: var(--bg-hover);
  }

  .val-wrap {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    flex: 1;
    min-width: 0;
  }

  .val-text {
    font-size: 12px;
    font-weight: 500;
    color: var(--text-primary);
    white-space: nowrap;
  }

  .edit-input {
    width: 100%;
    min-width: 26px;
    border: none;
    background: transparent;
    color: var(--text-primary);
    font-size: 12px;
    padding: 0;
    outline: none;
  }

  .edit-input:focus {
    background: transparent;
    border: none;
  }

  .unit-label {
    font-size: 10px;
    font-weight: 600;
    color: var(--text-muted);
    flex-shrink: 0;
  }

  .steppers {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    opacity: 0.45;
    transition: opacity 0.12s ease;
  }

  .num-field:hover .steppers {
    opacity: 1;
  }

  .step-btn {
    width: 14px;
    height: 11px;
    border-radius: 3px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .step-btn:hover {
    background: var(--bg-active);
    color: var(--text-primary);
  }
</style>
