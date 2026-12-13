<script lang="ts">
  import { project } from '../state/project.svelte';
  import type { SidebarTab } from '../audio/types';
  import Icons from './Icons.svelte';

  type RailIcon = 'plus' | 'sounds' | 'piano' | 'sliders' | 'fx' | 'settings';

  const items: { id: SidebarTab; label: string; icon: RailIcon }[] = [
    { id: 'add', label: 'Add Track', icon: 'plus' },
    { id: 'sounds', label: 'Sounds & Packs', icon: 'sounds' },
    { id: 'instruments', label: 'Instruments', icon: 'piano' },
    { id: 'inspector', label: 'Sound Settings', icon: 'sliders' },
    { id: 'fx', label: 'Track FX', icon: 'fx' },
    { id: 'settings', label: 'Studio Settings', icon: 'settings' },
  ];
</script>

<nav class="rail" aria-label="Studio Navigation">
  <div class="rail-top">
    {#each items as item}
      <button
        class="rail-btn"
        class:active={project.sidebarOpen && project.sidebarTab === item.id}
        onclick={() => project.setSidebarTab(item.id)}
        title={item.label}
      >
        <Icons name={item.icon} size={18} />
      </button>
    {/each}
  </div>

  <div class="rail-bottom">
    <button
      class="rail-btn"
      class:active={project.clipPickerOpen}
      onclick={() => (project.clipPickerOpen = !project.clipPickerOpen)}
      title="Clip Picker (View all clips)"
      aria-label="Clip Picker"
    >
      <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
        <rect x="2" y="2" width="5.5" height="5.5" rx="1.2" />
        <rect x="10.5" y="2" width="5.5" height="5.5" rx="1.2" />
        <rect x="2" y="10.5" width="5.5" height="5.5" rx="1.2" />
        <rect x="10.5" y="10.5" width="5.5" height="5.5" rx="1.2" />
      </svg>
    </button>
    <button
      class="rail-btn"
      class:active={project.bottomPanelOpen && project.bottomPanelTab === 'mixer'}
      onclick={() => project.toggleBottomPanel('mixer')}
      title="Mixer Console (Shift+Tab)"
    >
      <Icons name="mixer" size={18} />
    </button>
  </div>
</nav>

<style>
  .rail {
    width: var(--rail-width);
    background: var(--bg-surface);
    border-right: none;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: center;
    padding: 8px 0 68px 0;
    flex-shrink: 0;
  }

  .rail-top,
  .rail-bottom {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
  }

  .rail-btn {
    width: 36px;
    height: 36px;
    border-radius: var(--radius-sm);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    transition: background 0.14s ease, color 0.14s ease;
  }

  .rail-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .rail-btn.active {
    background: var(--bg-active);
    color: var(--text-primary);
  }
</style>
