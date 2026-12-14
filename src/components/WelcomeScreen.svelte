<script lang="ts">
  import { onMount } from 'svelte';
  import {
    deleteProjectRecord,
    importPopdaw,
    listProjects,
    openProjectById,
    renameProjectRecord,
    startDemoProject,
    startNewProject,
    type ProjectMeta,
  } from '../state/projectIO';
  import { project } from '../state/project.svelte';
  import { collab } from '../state/collab.svelte';
  import { boostAccent } from '../utils/color';
  import popLogo from '../assets/popdaw-logo.png';

  type NavTab = 'projects' | 'shortcuts' | 'settings' | 'about';

  let tab = $state<NavTab>('projects');
  let recents = $state<ProjectMeta[]>([]);
  let loading = $state(true);
  let query = $state('');
  let confirmDeleteId = $state<string | null>(null);
  let renamingId = $state<string | null>(null);
  let renameDraft = $state('');
  let fileInputEl = $state<HTMLInputElement | null>(null);
  let busy = $state(false);

  let filtered = $derived(
    recents.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase())),
  );

  async function refresh() {
    loading = true;
    try {
      recents = await listProjects();
    } catch {
      recents = [];
    }
    loading = false;
  }

  onMount(() => {
    void refresh();
  });

  function relTime(ts: number): string {
    const diff = Date.now() - ts;
    const m = Math.floor(diff / 60000);
    if (m < 1) return 'Just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d}d ago`;
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function fmtDur(sec: number): string {
    const s = Math.round(sec);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  async function open(id: string) {
    if (busy) return;
    busy = true;
    await openProjectById(id);
    busy = false;
  }

  async function startDemo() {
    if (busy) return;
    busy = true;
    await startDemoProject();
    busy = false;
  }

  async function onFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    busy = true;
    await importPopdaw(file);
    busy = false;
  }

  async function confirmDelete(id: string) {
    await deleteProjectRecord(id);
    confirmDeleteId = null;
    await refresh();
  }

  async function commitRename() {
    if (renamingId && renameDraft.trim()) {
      await renameProjectRecord(renamingId, renameDraft.trim());
      await refresh();
    }
    renamingId = null;
  }

  const shortcuts: { group: string; items: [string, string][] }[] = [
    {
      group: 'Transport',
      items: [
        ['Space', 'Play / Pause'],
        ['Home', 'Return to start'],
        ['L', 'Toggle loop'],
        ['M', 'Computer MIDI keyboard'],
      ],
    },
    {
      group: 'Arrangement',
      items: [
        ['Ctrl+Scroll', 'Horizontal zoom'],
        ['Alt+Scroll', 'Resize all track heights'],
        ['Mid-Click Drag', 'Pan timeline workspace'],
        ['Ctrl+E / B', 'Split clip at playhead'],
        ['Ctrl+D / 0 / R', 'Duplicate / Mute / Reverse'],
        ['Ctrl+G / Alt+A', 'Group tracks / Automation'],
      ],
    },
    {
      group: 'Piano Roll',
      items: [
        ['Ctrl+Click / Drag', 'Multi-select / marquee'],
        ['Alt+Drag', 'Duplicate selected notes'],
        ['Alt+Scroll Note', 'Adjust note velocity'],
        ['↑ ↓ ← →', 'Transpose / nudge notes'],
        ['Ctrl+U / Alt+E', 'Quantize / Full-screen'],
      ],
    },
    {
      group: 'Project',
      items: [
        ['Ctrl+S', 'Save project'],
        ['Ctrl+Shift+R', 'Export audio (WAV)'],
        ['Ctrl+T / Ctrl+Shift+T', 'Insert audio / MIDI track'],
        ['Shift+Tab', 'Toggle bottom dock'],
      ],
    },
  ];
</script>

<div class="welcome">
  <input
    bind:this={fileInputEl}
    class="hidden"
    type="file"
    accept=".popdaw"
    onchange={onFile}
  />

  <aside class="side">
    <div class="logo-wrap">
      <img src={popLogo} alt="Pop DAW" class="welcome-logo" />
    </div>

    <nav class="nav" aria-label="Home Navigation">
      <button class="nav-btn" class:active={tab === 'projects'} onclick={() => (tab = 'projects')}>
        <svg class="nav-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
        <span>Projects</span>
      </button>

      <button class="nav-btn" class:active={tab === 'shortcuts'} onclick={() => (tab = 'shortcuts')}>
        <svg class="nav-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M8 13h8" />
        </svg>
        <span>Shortcuts</span>
      </button>

      <button class="nav-btn" class:active={tab === 'settings'} onclick={() => (tab = 'settings')}>
        <svg class="nav-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="4" y1="7" x2="20" y2="7" />
          <circle cx="9" cy="7" r="2" fill="var(--bg-surface)" />
          <line x1="4" y1="17" x2="20" y2="17" />
          <circle cx="15" cy="17" r="2" fill="var(--bg-surface)" />
        </svg>
        <span>Settings</span>
      </button>

      <button class="nav-btn" class:active={tab === 'about'} onclick={() => (tab = 'about')}>
        <svg class="nav-ico" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="2.5" />
        </svg>
        <span>About</span>
      </button>
    </nav>

    <div class="side-foot">
      <div class="foot-row mono">
        <span class="foot-dot"></span>
        <span>LOCAL STUDIO</span>
      </div>
      <div class="foot-ver mono">v0.6 · Web Audio</div>
    </div>
  </aside>

  <main class="main">
    {#if tab === 'projects'}
      <header class="hero">
        <div class="hero-copy">
          <h1 class="hero-title">WELCOME TO POP</h1>
          <p class="hero-sub">
            Native browser multitrack studio. Sketch beats, arrange MIDI, mix effects, and jam live.
          </p>
        </div>

        <div class="action-grid">
          <button class="action-card primary" onclick={() => startNewProject()} disabled={busy}>
            <span class="ac-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span class="ac-copy">
              <span class="ac-title">New Project</span>
              <span class="ac-sub">Blank multitrack canvas</span>
            </span>
          </button>

          <button class="action-card" onclick={() => fileInputEl?.click()} disabled={busy}>
            <span class="ac-icon">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              </svg>
            </span>
            <span class="ac-copy">
              <span class="ac-title">Open .popdaw</span>
              <span class="ac-sub">Import saved bundle</span>
            </span>
          </button>

          <button class="action-card" onclick={() => (collab.modalOpen = true)} disabled={busy}>
            <span class="ac-icon live-ico">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9" />
                <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5" />
                <circle cx="12" cy="12" r="2" fill="currentColor" />
                <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5" />
                <path d="M19.1 4.9C23 8.8 23 15.1 19.1 19" />
              </svg>
            </span>
            <span class="ac-copy">
              <span class="ac-title">Join Live Room</span>
              <span class="ac-sub">Collaborate via room link</span>
            </span>
          </button>

          <button class="action-card" onclick={startDemo} disabled={busy}>
            <span class="ac-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="6,4 20,12 6,20" />
              </svg>
            </span>
            <span class="ac-copy">
              <span class="ac-title">Demo Arrangement</span>
              <span class="ac-sub">Explore starter tracks</span>
            </span>
          </button>
        </div>
      </header>

      <section class="recents">
        <div class="recents-head">
          <div class="rh-left">
            <h2 class="section-title">RECENT PROJECTS</h2>
            <span class="count-pill mono">{filtered.length}</span>
          </div>

          <div class="search-wrap">
            <svg class="search-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              class="search-input"
              type="text"
              placeholder="Search projects…"
              bind:value={query}
            />
          </div>
        </div>

        {#if loading}
          <div class="empty-state mono">Loading local projects…</div>
        {:else if filtered.length === 0}
          <div class="empty-state">
            {#if recents.length === 0}
              No projects yet — click <strong>New Project</strong> above to start.
            {:else}
              No projects match "{query}".
            {/if}
          </div>
        {:else}
          <div class="grid">
            {#each filtered as p (p.id)}
              <!-- svelte-ignore a11y_click_events_have_key_events -->
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div class="card" onclick={() => void open(p.id)}>
                <div class="card-art">
                  {#each p.colors.length ? p.colors : ['#a5c0ff', '#c9a8ff'] as c, i}
                    <span
                      class="bar"
                      style:background={boostAccent(c)}
                      style:height={`${32 + ((i * 37) % 52)}%`}
                    ></span>
                  {/each}
                </div>

                <div class="card-body">
                  {#if renamingId === p.id}
                    <!-- svelte-ignore a11y_autofocus -->
                    <input
                      class="rename"
                      type="text"
                      autofocus
                      bind:value={renameDraft}
                      onclick={(e) => e.stopPropagation()}
                      onblur={commitRename}
                      onkeydown={(e) => {
                        if (e.key === 'Enter') void commitRename();
                        if (e.key === 'Escape') renamingId = null;
                      }}
                    />
                  {:else}
                    <div class="card-name" title={p.name}>{p.name}</div>
                  {/if}
                  <div class="card-meta mono">
                    <span>{p.bpm} BPM</span>
                    <span>·</span>
                    <span>{p.trackCount} TRK</span>
                    <span>·</span>
                    <span>{fmtDur(p.durationSec)}</span>
                  </div>
                  <div class="card-time">{relTime(p.updatedAt)}</div>
                </div>

                <div class="card-tools">
                  <button
                    class="tool"
                    title="Rename"
                    onclick={(e) => {
                      e.stopPropagation();
                      renameDraft = p.name;
                      renamingId = p.id;
                    }}
                  >
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
                    </svg>
                  </button>
                  {#if confirmDeleteId === p.id}
                    <button
                      class="tool danger-solid"
                      onclick={(e) => {
                        e.stopPropagation();
                        void confirmDelete(p.id);
                      }}
                    >
                      Delete?
                    </button>
                  {:else}
                    <button
                      class="tool"
                      title="Delete"
                      onclick={(e) => {
                        e.stopPropagation();
                        confirmDeleteId = p.id;
                        window.setTimeout(() => {
                          if (confirmDeleteId === p.id) confirmDeleteId = null;
                        }, 3000);
                      }}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                      </svg>
                    </button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </section>
    {:else if tab === 'shortcuts'}
      <section class="doc-section">
        <h1 class="section-title big">KEYBOARD SHORTCUTS</h1>
        <div class="sc-grid">
          {#each shortcuts as grp}
            <div class="sc-card">
              <div class="sc-head">{grp.group}</div>
              {#each grp.items as [k, d]}
                <div class="sc-row">
                  <span class="sc-desc">{d}</span>
                  <kbd class="mono">{k}</kbd>
                </div>
              {/each}
            </div>
          {/each}
        </div>
      </section>
    {:else if tab === 'settings'}
      <section class="doc-section">
        <h1 class="section-title big">SETTINGS</h1>
        <div class="settings-stack">
          <div class="setting-card">
            <div class="setting-left">
              <span class="setting-ico">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              </span>
              <div class="setting-info">
                <div class="setting-name">Dark Mode</div>
                <div class="setting-desc">Switch between the dark chassis and light mode.</div>
              </div>
            </div>
            <button
              class="switch"
              class:on={project.theme === 'dark'}
              onclick={() => project.toggleTheme()}
              aria-label="Toggle Dark Mode"
            >
              <span class="knob"></span>
            </button>
          </div>

          <div class="setting-card">
            <div class="setting-left">
              <span class="setting-ico">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M6 4v7a6 6 0 0 0 12 0V4" />
                  <path d="M6 8h4M14 8h4" />
                </svg>
              </span>
              <div class="setting-info">
                <div class="setting-name">Snap to Grid</div>
                <div class="setting-desc">Align clips, trims, and MIDI notes to the active grid division.</div>
              </div>
            </div>
            <button
              class="switch"
              class:on={project.snapEnabled}
              onclick={() => (project.snapEnabled = !project.snapEnabled)}
              aria-label="Toggle Snap to Grid"
            >
              <span class="knob"></span>
            </button>
          </div>
        </div>
      </section>
    {:else if tab === 'about'}
      <section class="doc-section">
        <h1 class="section-title big">ABOUT POP</h1>
        <div class="about-card">
          <p class="about-text">
            Pop DAW is a native browser digital audio workstation built with Svelte 5 and the Web Audio API.
            Projects, MIDI arrangements, and audio clips are stored privately in your browser via IndexedDB.
          </p>
          <div class="about-pills mono">
            <span>ZERO ACCOUNTS</span>
            <span>E2E LIVE COLLAB</span>
            <span>WAV &amp; STEMS EXPORT</span>
            <span>.POPDAW BUNDLES</span>
          </div>
        </div>
      </section>
    {/if}
  </main>
</div>

<style>
  .welcome {
    width: 100%;
    height: 100%;
    display: flex;
    overflow: hidden;
    background: var(--bg-root);
    color: var(--text-primary);
  }

  .hidden {
    display: none;
  }

  /* ───── Left Navigation Sidebar ───── */
  .side {
    width: 224px;
    flex-shrink: 0;
    background: var(--bg-surface);
    padding: 20px 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .logo-wrap {
    padding: 4px 8px;
  }

  .welcome-logo {
    height: 24px;
    width: auto;
    display: block;
    object-fit: contain;
  }

  :global([data-theme='light']) .welcome-logo {
    filter: invert(0.92);
  }

  .nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .nav-btn {
    height: 36px;
    padding: 0 10px;
    border-radius: 6px;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
    font-weight: 500;
    color: var(--text-secondary);
    text-align: left;
  }

  .nav-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .nav-btn.active {
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-weight: 600;
  }

  .nav-ico {
    opacity: 0.8;
    flex-shrink: 0;
  }

  .nav-btn.active .nav-ico {
    opacity: 1;
  }

  .side-foot {
    margin-top: auto;
    padding: 10px 8px 2px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .foot-row {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 10px;
    font-weight: 600;
    color: var(--text-secondary);
    letter-spacing: 0.04em;
  }

  .foot-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--accent-green);
  }

  .foot-ver {
    font-size: 10px;
    color: var(--text-muted);
  }

  /* ───── Main Workspace ───── */
  .main {
    flex: 1;
    overflow-y: auto;
    padding: 40px 48px 56px;
    display: flex;
    flex-direction: column;
    gap: 36px;
    max-width: 1120px;
  }

  .hero {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .hero-copy {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .hero-title {
    font-family: var(--font-display);
    font-size: 40px;
    font-weight: 400;
    letter-spacing: 0.06em;
    line-height: 1;
    color: var(--text-primary);
    text-transform: uppercase;
  }

  .hero-sub {
    font-size: 13.5px;
    color: var(--text-secondary);
    max-width: 560px;
    line-height: 1.5;
  }

  /* ───── Action Cards ───── */
  .action-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 10px;
  }

  .action-card {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px;
    border-radius: 6px;
    background: var(--bg-panel);
    color: var(--text-primary);
    text-align: left;
    transition: background 0.14s ease, transform 0.14s ease;
  }

  .action-card:hover:not(:disabled) {
    background: var(--bg-elevated);
    transform: translateY(-2px);
  }

  .action-card.primary {
    background: var(--text-primary);
    color: var(--text-inverse);
  }

  .action-card.primary:hover:not(:disabled) {
    filter: brightness(0.94);
    transform: translateY(-2px);
  }

  .ac-icon {
    width: 38px;
    height: 38px;
    border-radius: 6px;
    background: var(--bg-input);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .action-card.primary .ac-icon {
    background: rgba(128, 128, 128, 0.2);
  }

  .ac-icon.live-ico {
    color: var(--accent-green);
    background: var(--accent-green-soft);
  }

  .ac-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ac-title {
    font-size: 13px;
    font-weight: 700;
    line-height: 1.2;
  }

  .ac-sub {
    font-size: 11px;
    opacity: 0.68;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* ───── Recent Projects ───── */
  .recents {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .recents-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .rh-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .section-title {
    font-family: var(--font-display);
    font-size: 20px;
    font-weight: 400;
    letter-spacing: 0.06em;
    line-height: 1;
    color: var(--text-primary);
    text-transform: uppercase;
  }

  .section-title.big {
    font-size: 28px;
    margin-bottom: 18px;
  }

  .count-pill {
    font-size: 10.5px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 6px;
    background: var(--bg-panel);
    color: var(--text-muted);
  }

  .search-wrap {
    position: relative;
    width: 240px;
  }

  .search-ico {
    position: absolute;
    left: 10px;
    top: 50%;
    transform: translateY(-50%);
    color: var(--text-muted);
    pointer-events: none;
  }

  .search-input {
    width: 100%;
    height: 34px;
    padding: 0 10px 0 32px;
    border-radius: 6px;
    background: var(--bg-panel);
    font-size: 12.5px;
    color: var(--text-primary);
  }

  .search-input:focus {
    background: var(--bg-elevated);
  }

  .empty-state {
    padding: 36px 20px;
    border-radius: 6px;
    background: var(--bg-panel);
    text-align: center;
    font-size: 13px;
    color: var(--text-muted);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 10px;
  }

  .card {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px;
    border-radius: 6px;
    background: var(--bg-panel);
    cursor: pointer;
    transition: background 0.14s ease, transform 0.14s ease;
  }

  .card:hover {
    background: var(--bg-elevated);
    transform: translateY(-1px);
  }

  .card-art {
    width: 48px;
    height: 48px;
    border-radius: 6px;
    background: var(--bg-root);
    padding: 8px 6px;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 3px;
    flex-shrink: 0;
  }

  .bar {
    width: 4px;
    border-radius: 2px;
  }

  .card-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .card-name {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .rename {
    width: 100%;
    height: 24px;
    padding: 0 6px;
    font-size: 13px;
    font-weight: 600;
  }

  .card-meta {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 10.5px;
    color: var(--text-secondary);
  }

  .card-time {
    font-size: 11px;
    color: var(--text-muted);
  }

  .card-tools {
    display: flex;
    align-items: center;
    gap: 4px;
    opacity: 0;
    transition: opacity 0.14s ease;
  }

  .card:hover .card-tools {
    opacity: 1;
  }

  .tool {
    height: 28px;
    min-width: 28px;
    padding: 0 6px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    background: var(--bg-input);
    font-size: 11px;
    font-weight: 600;
  }

  .tool:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .tool.danger-solid {
    background: var(--accent-red);
    color: #ffffff;
  }

  /* ───── Shortcuts / Settings / About ───── */
  .doc-section {
    max-width: 820px;
  }

  .sc-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
    gap: 10px;
  }

  .sc-card {
    padding: 14px 16px;
    border-radius: 6px;
    background: var(--bg-panel);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .sc-head {
    font-family: var(--font-display);
    font-size: 15px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-primary);
    margin-bottom: 2px;
  }

  .sc-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 12px;
    color: var(--text-secondary);
  }

  .sc-row kbd {
    font-size: 10.5px;
    font-weight: 600;
    padding: 2px 7px;
    border-radius: 5px;
    background: var(--bg-input);
    color: var(--text-primary);
    white-space: nowrap;
  }

  .settings-stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: 540px;
  }

  .setting-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 16px;
    border-radius: 6px;
    background: var(--bg-panel);
  }

  .setting-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .setting-ico {
    width: 34px;
    height: 34px;
    border-radius: 6px;
    background: var(--bg-input);
    color: var(--text-primary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .setting-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .setting-name {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .setting-desc {
    font-size: 11.5px;
    color: var(--text-secondary);
  }

  .switch {
    width: 36px;
    height: 20px;
    border-radius: 999px;
    background: var(--bg-active);
    position: relative;
    padding: 2px;
    flex-shrink: 0;
  }

  .switch.on {
    background: var(--text-primary);
  }

  .switch .knob {
    display: block;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--bg-elevated);
  }

  .switch.on .knob {
    transform: translateX(16px);
  }

  .about-card {
    padding: 18px 20px;
    border-radius: 6px;
    background: var(--bg-panel);
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 600px;
  }

  .about-text {
    font-size: 13px;
    color: var(--text-secondary);
    line-height: 1.6;
  }

  .about-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .about-pills span {
    font-size: 10px;
    font-weight: 600;
    padding: 4px 8px;
    border-radius: 5px;
    background: var(--bg-input);
    color: var(--text-primary);
  }
</style>
