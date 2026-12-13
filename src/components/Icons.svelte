<script lang="ts">
  interface Props {
    name:
      | 'play'
      | 'pause'
      | 'stop'
      | 'rewind'
      | 'forward'
      | 'record'
      | 'loop'
      | 'metronome'
      | 'plus'
      | 'sounds'
      | 'piano'
      | 'sliders'
      | 'fx'
      | 'settings'
      | 'undo'
      | 'redo'
      | 'cursor'
      | 'split'
      | 'magnet'
      | 'volume'
      | 'headphones'
      | 'fadeIn'
      | 'fadeOut'
      | 'reverse'
      | 'trash'
      | 'upload'
      | 'sparkles'
      | 'mixer'
      | 'close'
      | 'zoomIn'
      | 'zoomOut'
      | 'download'
      | 'automation';
    size?: number;
  }

  let { name, size = 16 }: Props = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.75"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === 'play'}
    <polygon points="7 4 20 12 7 20 7 4" fill="currentColor" stroke="none" />
  {:else if name === 'pause'}
    <rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
    <rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
  {:else if name === 'stop'}
    <rect x="5" y="5" width="14" height="14" rx="2.5" />
  {:else if name === 'rewind'}
    <polygon points="11 19 2 12 11 5 11 19" />
    <polygon points="22 19 13 12 22 5 22 19" />
  {:else if name === 'forward'}
    <polygon points="13 19 22 12 13 5 13 19" />
    <polygon points="2 19 11 12 2 5 2 19" />
  {:else if name === 'record'}
    <circle cx="12" cy="12" r="7" />
  {:else if name === 'loop'}
    <path d="M17 2l4 4-4 4" />
    <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
    <path d="M7 22l-4-4 4-4" />
    <path d="M21 13v1a4 4 0 0 1-4 4H3" />
  {:else if name === 'metronome'}
    <path d="M5 20h14L14.5 4h-5L5 20z" />
    <path d="M12 16l5-8" />
    <circle cx="12" cy="16" r="1.5" fill="currentColor" />
  {:else if name === 'plus'}
    <path d="M12 5v14M5 12h14" />
  {:else if name === 'sounds'}
    <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
    <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
  {:else if name === 'piano'}
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="M8 5v9M12 5v9M16 5v9M8 14h0M12 14h0" />
    <path d="M6.5 5v6h3V5M14.5 5v6h3V5" fill="currentColor" stroke="none" />
  {:else if name === 'sliders'}
    <line x1="4" y1="6" x2="20" y2="6" />
    <circle cx="9" cy="6" r="2" fill="var(--bg-surface)" />
    <line x1="4" y1="12" x2="20" y2="12" />
    <circle cx="15" cy="12" r="2" fill="var(--bg-surface)" />
    <line x1="4" y1="18" x2="20" y2="18" />
    <circle cx="10" cy="18" r="2" fill="var(--bg-surface)" />
  {:else if name === 'fx'}
    <path d="M4 12h3l2.5-6 4 12 2.5-6H20" />
  {:else if name === 'settings'}
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  {:else if name === 'undo'}
    <path d="M9 14L4 9l5-5" />
    <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
  {:else if name === 'redo'}
    <path d="M15 14l5-5-5-5" />
    <path d="M4 20v-7a4 4 0 0 1 4-4h12" />
  {:else if name === 'cursor'}
    <path d="M5 3l14 8-6 2-3 6-5-16z" />
  {:else if name === 'split'}
    <line x1="12" y1="3" x2="12" y2="21" />
    <path d="M7 8l-4 4 4 4" />
    <path d="M17 8l4 4-4 4" />
  {:else if name === 'magnet'}
    <path d="M6 15V6a6 6 0 1 1 12 0v9" />
    <path d="M6 11h4M14 11h4" />
  {:else if name === 'volume'}
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18.5 5.5a9 9 0 0 1 0 13" />
  {:else if name === 'headphones'}
    <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
    <rect x="2" y="14" width="4" height="7" rx="1.5" />
    <rect x="18" y="14" width="4" height="7" rx="1.5" />
  {:else if name === 'fadeIn'}
    <path d="M4 18C9 18 14 11 20 6" />
    <path d="M15 6h5v5" />
  {:else if name === 'fadeOut'}
    <path d="M4 6c6 5 11 12 16 12" />
    <path d="M15 18h5v-5" />
  {:else if name === 'reverse'}
    <path d="M19 7H5l4-4" />
    <path d="M5 17h14l-4 4" />
  {:else if name === 'trash'}
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
  {:else if name === 'upload'}
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  {:else if name === 'sparkles'}
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
  {:else if name === 'mixer'}
    <line x1="6" y1="4" x2="6" y2="20" />
    <rect x="4" y="11" width="4" height="3" rx="1" fill="currentColor" />
    <line x1="12" y1="4" x2="12" y2="20" />
    <rect x="10" y="7" width="4" height="3" rx="1" fill="currentColor" />
    <line x1="18" y1="4" x2="18" y2="20" />
    <rect x="16" y="13" width="4" height="3" rx="1" fill="currentColor" />
  {:else if name === 'close'}
    <path d="M18 6L6 18M6 6l12 12" />
  {:else if name === 'zoomIn'}
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
    <line x1="11" y1="8" x2="11" y2="14" />
    <line x1="8" y1="11" x2="14" y2="11" />
  {:else if name === 'zoomOut'}
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
    <line x1="8" y1="11" x2="14" y2="11" />
  {:else if name === 'automation'}
    <polyline points="3 17 9 11 14 14 21 6" />
    <circle cx="9" cy="11" r="2" fill="currentColor" stroke="none" />
    <circle cx="14" cy="14" r="2" fill="currentColor" stroke="none" />
  {:else if name === 'download'}
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  {/if}
</svg>
