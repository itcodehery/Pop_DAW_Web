<script lang="ts">
  export interface SelectOption {
    value: string;
    label: string;
  }

  interface Props {
    value: string;
    options: SelectOption[];
    placeholder?: string;
    compact?: boolean;
    onchange: (value: string) => void;
  }

  let {
    value,
    options,
    placeholder = 'Select…',
    compact = false,
    onchange,
  }: Props = $props();

  let open = $state(false);
  let rootEl = $state<HTMLDivElement | null>(null);

  let selectedLabel = $derived(
    options.find((o) => o.value === value)?.label ?? placeholder,
  );

  $effect(() => {
    if (!open) return;
    const onOutside = (e: PointerEvent) => {
      if (rootEl && !rootEl.contains(e.target as Node)) {
        open = false;
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open = false;
    };
    window.addEventListener('pointerdown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  });

  function choose(val: string) {
    onchange(val);
    open = false;
  }
</script>

<div class="select-root" class:compact bind:this={rootEl}>
  <button
    type="button"
    class="select-trigger"
    class:open
    onclick={() => (open = !open)}
  >
    <span class="trigger-label">{selectedLabel}</span>
    <svg
      class="chevron"
      class:rotated={open}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
    >
      <path
        d="M3 4.5L6 7.5L9 4.5"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </button>

  {#if open}
    <div class="select-menu" role="listbox">
      {#each options as opt (opt.value)}
        <button
          type="button"
          class="select-option"
          class:active={opt.value === value}
          role="option"
          aria-selected={opt.value === value}
          onclick={() => choose(opt.value)}
        >
          <span>{opt.label}</span>
          {#if opt.value === value}
            <svg width="11" height="11" viewBox="0 0 12 12" fill="none">
              <path
                d="M2.5 6.2L5 8.7L9.5 3.5"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .select-root {
    position: relative;
    width: 100%;
  }

  .select-trigger {
    width: 100%;
    height: 32px;
    padding: 0 9px 0 10px;
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    color: var(--text-primary);
    font-size: 12px;
    font-weight: 500;
    transition: border-color 0.12s ease, background 0.12s ease;
  }

  .select-root.compact .select-trigger {
    height: 28px;
    padding: 0 8px;
  }

  .select-trigger:hover,
  .select-trigger.open {
    background: var(--bg-hover);
    border-color: var(--border-strong);
  }

  .trigger-label {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .chevron {
    color: var(--text-muted);
    flex-shrink: 0;
    transition: transform 0.15s ease;
  }

  .chevron.rotated {
    transform: rotate(180deg);
  }

  .select-menu {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    right: 0;
    min-width: 130px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-md);
    padding: 4px;
    box-shadow: var(--shadow-popover);
    z-index: 220;
    display: flex;
    flex-direction: column;
    gap: 1px;
    max-height: 220px;
    overflow-y: auto;
  }

  .select-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 9px;
    border-radius: 6px;
    font-size: 12px;
    color: var(--text-secondary);
    text-align: left;
  }

  .select-option:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .select-option.active {
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
    font-weight: 500;
  }
</style>
