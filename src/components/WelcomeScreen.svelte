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
    if (m < 60) return `${m} min ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} hr ago`;
    const d = Math.floor(h / 24);
    if (d < 7) return `${d} day${d === 1 ? '' : 's'} ago`;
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
        ['M', 'Computer MIDI keyboard on/off'],
      ],
    },
    {
      group: 'Clips',
      items: [
        ['Ctrl+E', 'Split at playhead'],
        ['Ctrl+D', 'Duplicate'],
        ['Ctrl+Drag', 'Duplicate while dragging'],
        ['0', 'Deactivate clip / note'],
        ['R', 'Reverse audio clip'],
        ['Ctrl+L', 'Loop selection'],
      ],
    },
    {
      group: 'Piano Roll',
      items: [
        ['Ctrl+Click / Drag', 'Multi-select / marquee'],
        ['Alt+Drag', 'Duplicate selected notes'],
        ['↑ ↓ ← →', 'Transpose / nudge notes'],
        ['Ctrl+U', 'Quantize'],
        ['Alt+E', 'Full-screen editor'],
      ],
    },
    {
      group: 'Project',
      items: [
        ['Ctrl+S', 'Save now'],
        ['Ctrl+Shift+M', 'Insert MIDI clip'],
        ['Ctrl+T / Ctrl+Shift+T', 'Insert audio / MIDI track'],
        ['Shift+Tab', 'Toggle mixer / editor'],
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

  <!-- Floating pastel decoration -->
  <div class="blob b1"></div>
  <div class="blob b2"></div>
  <div class="blob b3"></div>
  <svg class="sparkle s1" width="26" height="26" viewBox="0 0 24 24"><path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" fill="currentColor" /></svg>
  <svg class="sparkle s2" width="18" height="18" viewBox="0 0 24 24"><path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" fill="currentColor" /></svg>
  <svg class="sparkle s3" width="22" height="22" viewBox="0 0 24 24"><path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" fill="currentColor" /></svg>

  <aside class="side">
    <div class="logo">
      <img src={popLogo} alt="Pop DAW" class="welcome-logo" />
    </div>

    <nav class="nav">
      <button class="nav-btn" class:active={tab === 'projects'} onclick={() => (tab = 'projects')}>
        <span class="nav-dot d1"></span>Projects
      </button>
      <button class="nav-btn" class:active={tab === 'shortcuts'} onclick={() => (tab = 'shortcuts')}>
        <span class="nav-dot d2"></span>Shortcuts
      </button>
      <button class="nav-btn" class:active={tab === 'settings'} onclick={() => (tab = 'settings')}>
        <span class="nav-dot d4"></span>Settings
      </button>
      <button class="nav-btn" class:active={tab === 'about'} onclick={() => (tab = 'about')}>
        <span class="nav-dot d3"></span>About
      </button>
    </nav>

    <div class="side-foot mono">v0.6 · saved locally</div>
  </aside>

  <main class="main">
    {#if tab === 'projects'}
      <section class="hero">
        <h1 class="hero-title">Welcome to Pop</h1>
        <p class="hero-sub">
          Sketch beats, record ideas and mix full songs right in your browser.
          <br />
          Start something new or pick up where you left off.
        </p>

        <div class="actions">
          <button class="action a-new" onclick={() => startNewProject()} disabled={busy}>
            <span class="a-icon">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
            </span>
            <span class="a-label">New Project</span>
          </button>
          <button class="action a-open" onclick={() => fileInputEl?.click()} disabled={busy}>
            <span class="a-icon">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
            </span>
            <span class="a-label">Open .popdaw</span>
          </button>
          <button class="action a-demo" onclick={startDemo} disabled={busy}>
            <span class="a-icon">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" /></svg>
            </span>
            <span class="a-label">Try Demo Song</span>
          </button>
        </div>
      </section>

      <section class="recents">
        <div class="recents-head">
          <h2 class="section-title">Recent Projects</h2>
          <input
            class="search"
            type="text"
            placeholder="Search projects…"
            bind:value={query}
          />
        </div>

        {#if loading}
          <div class="empty">Loading your studio…</div>
        {:else if filtered.length === 0}
          <div class="empty">
            {#if recents.length === 0}
              <div class="empty-emoji">♪</div>
              <div>No projects yet — your songs will show up here.</div>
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
                      style:background={c}
                      style:height={`${34 + ((i * 37) % 46)}%`}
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
                    {p.bpm} BPM · {p.trackCount} tracks · {fmtDur(p.durationSec)}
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
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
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
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>
                    </button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </section>
    {:else if tab === 'shortcuts'}
      <section class="doc">
        <h1 class="hero-title small">Shortcuts</h1>
        <p class="hero-sub">Pop follows Ableton Live's workflow wherever it can.</p>
        <div class="sc-grid">
          {#each shortcuts as g}
            <div class="sc-card">
              <h3 class="sc-title">{g.group}</h3>
              {#each g.items as [k, d]}
                <div class="sc-row">
                  <kbd>{k}</kbd>
                  <span>{d}</span>
                </div>
              {/each}
            </div>
          {/each}
        </div>
      </section>
    {:else if tab === 'about'}
      <section class="doc">
        <h1 class="hero-title small">About Pop</h1>
        <p class="hero-sub about">
          Pop is a browser DAW built with Svelte 5 and the native Web Audio API — no React,
          no Next.js. Projects and recordings are stored privately in your browser
          (IndexedDB). Use <strong>File → Export Project</strong> to keep a portable
          <span class="mono">.popdaw</span> backup, and <strong>Export Audio</strong> for WAV
          mixdowns and stems.
        </p>
      </section>
    {:else if tab === 'settings'}
      <section class="settings-section">
        <h2 class="section-title">SETTINGS</h2>
        <div class="setting-card">
          <div class="setting-info">
            <div class="setting-name">Dark Mode</div>
            <div class="setting-desc">Switch between the default dark chassis and light mode.</div>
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
          <div class="setting-info">
            <div class="setting-name">Snap to Grid</div>
            <div class="setting-desc">Align clip placement, trims, and notes to the timeline grid.</div>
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
      </section>
    {/if}
  </main>
</div>

<style>
  .welcome {
    position: relative;
    width: 100%;
    height: 100%;
    display: flex;
    overflow: hidden;
    background: var(--bg-root);
  }

  .hidden {
    display: none;
  }

  /* ───── Decoration ───── */
  .blob {
    position: absolute;
    border-radius: 50%;
    filter: blur(70px);
    opacity: 0.32;
    pointer-events: none;
  }
  .b1 { width: 420px; height: 420px; background: #c9a8ff; top: -120px; right: 8%; }
  .b2 { width: 360px; height: 360px; background: #ff9fb2; bottom: -140px; left: 24%; opacity: 0.22; }
  .b3 { width: 300px; height: 300px; background: #a5c0ff; bottom: 10%; right: -80px; opacity: 0.22; }

  :global([data-theme='light']) .welcome-logo {
    filter: invert(0.92);
  }

  .nav-dot.d4 {
    background: var(--accent-green);
  }

  .settings-section {
    max-width: 520px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .setting-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 16px;
    border-radius: 6px;
    background: var(--bg-elevated);
  }

  .setting-info {
    display: flex;
    flex-direction: column;
    gap: 3px;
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

  .sparkle {
    position: absolute;
    pointer-events: none;
    animation: twinkle 3.6s ease-in-out infinite;
  }
  .s1 { top: 14%; left: 34%; color: #ffd98e; }
  .s2 { top: 26%; right: 14%; color: #ff9fb2; animation-delay: 1.2s; }
  .s3 { bottom: 18%; right: 30%; color: #a8e6c1; animation-delay: 2.1s; }

  @keyframes twinkle {
    0%, 100% { transform: scale(0.8) rotate(0deg); opacity: 0.5; }
    50% { transform: scale(1.15) rotate(18deg); opacity: 1; }
  }

  /* ───── Sidebar ───── */
  .side {
    position: relative;
    z-index: 2;
    width: 218px;
    flex-shrink: 0;
    background: rgba(30, 27, 38, 0.82);
    backdrop-filter: blur(14px);
    border-right: none;
    display: flex;
    flex-direction: column;
    padding: 22px 14px 16px;
    gap: 26px;
  }

  .logo {
    display: flex;
    align-items: center;
    padding: 4px 8px;
  }

  .welcome-logo {
    height: 36px;
    width: auto;
    display: block;
    object-fit: contain;
    opacity: 0.95;
  }

  .nav {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .nav-btn {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 40px;
    padding: 0 12px;
    border-radius: var(--radius-md);
    font-size: 13.5px;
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
    box-shadow: inset 0 0 0 1px var(--border-default);
  }

  .nav-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
  }
  .d1 { background: #a5c0ff; }
  .d2 { background: #ffd98e; }
  .d3 { background: #ff9fb2; }

  .side-foot {
    margin-top: auto;
    font-size: 10px;
    color: var(--text-muted);
    padding: 0 8px;
  }

  /* ───── Main ───── */
  .main {
    position: relative;
    z-index: 1;
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    padding: 56px 56px 40px;
    display: flex;
    flex-direction: column;
    gap: 44px;
  }

  .hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 14px;
  }

  .hero-title {
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 58px;
    line-height: 1.02;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    background: linear-gradient(120deg, #f6f1fb 20%, #c9a8ff 60%, #ff9fb2);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }

  .hero-title.small {
    font-size: 40px;
    text-align: left;
  }

  .hero-sub {
    font-size: 14px;
    line-height: 1.65;
    color: var(--text-secondary);
    max-width: 520px;
  }

  .hero-sub.about {
    max-width: 640px;
    text-align: left;
  }

  .actions {
    display: flex;
    gap: 22px;
    margin-top: 22px;
  }

  .action {
    width: 132px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  .a-icon {
    width: 76px;
    height: 76px;
    border-radius: 24px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-inverse);
    box-shadow: var(--shadow-soft);
    transition: transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s ease;
  }

  .a-new .a-icon { background: linear-gradient(135deg, #a5c0ff, #c9a8ff); }
  .a-open .a-icon { background: linear-gradient(135deg, #ffd98e, #ffb89a); }
  .a-demo .a-icon { background: linear-gradient(135deg, #a8e6c1, #8fe0e8); }

  .action:hover:not(:disabled) .a-icon {
    transform: translateY(-5px) rotate(-5deg) scale(1.05);
    box-shadow: 0 14px 26px rgba(8, 4, 20, 0.45);
  }

  .a-label {
    font-size: 13px;
    font-weight: 600;
    color: var(--text-primary);
  }

  /* ───── Recents ───── */
  .recents {
    display: flex;
    flex-direction: column;
    gap: 18px;
    width: 100%;
    max-width: 980px;
    margin: 0 auto;
  }

  .recents-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .section-title {
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 24px;
    line-height: 1;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-primary);
  }

  .search {
    width: 230px;
    height: 36px;
    padding: 0 16px;
    border-radius: var(--radius-pill);
    font-size: 13px;
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 16px;
  }

  .card {
    position: relative;
    display: flex;
    gap: 14px;
    padding: 14px;
    border-radius: var(--radius-lg);
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    cursor: pointer;
    transition:
      transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1),
      border-color 0.15s ease,
      background 0.15s ease;
  }

  .card:hover {
    transform: translateY(-3px);
    border-color: var(--border-strong);
    background: var(--bg-panel);
  }

  .card-art {
    width: 78px;
    height: 78px;
    flex-shrink: 0;
    border-radius: 16px;
    background: var(--bg-root);
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 4px;
    padding: 10px 9px;
  }

  .bar {
    flex: 1;
    max-width: 9px;
    border-radius: 5px;
    opacity: 0.92;
  }

  .card-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
  }

  .card-name {
    font-size: 15px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .rename {
    height: 26px;
    padding: 0 8px;
    font-size: 14px;
    font-weight: 600;
  }

  .card-meta {
    font-size: 10.5px;
    color: var(--text-secondary);
  }

  .card-time {
    font-size: 11px;
    color: var(--text-muted);
  }

  .card-tools {
    position: absolute;
    top: 10px;
    right: 10px;
    display: flex;
    gap: 4px;
    opacity: 0;
    transition: opacity 0.14s ease;
  }

  .card:hover .card-tools {
    opacity: 1;
  }

  .tool {
    height: 26px;
    min-width: 26px;
    padding: 0 7px;
    border-radius: 9px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-default);
    color: var(--text-secondary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 600;
  }

  .tool:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .tool.danger-solid {
    background: var(--accent-red);
    color: var(--text-inverse);
    border-color: transparent;
  }

  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 44px 20px;
    border-radius: var(--radius-lg);
    border: 1.5px dashed var(--border-default);
    color: var(--text-muted);
    font-size: 13px;
  }

  .empty-emoji {
    font-family: var(--font-display);
    font-size: 34px;
    color: var(--accent-purple);
  }

  /* ───── Docs tabs ───── */
  .doc {
    display: flex;
    flex-direction: column;
    gap: 18px;
    max-width: 880px;
    width: 100%;
    margin: 0 auto;
  }

  .sc-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 16px;
    margin-top: 6px;
  }

  .sc-card {
    background: var(--bg-surface);
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-lg);
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 9px;
  }

  .sc-title {
    font-family: var(--font-display);
    font-weight: 400;
    font-size: 19px;
    line-height: 1;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--accent-purple);
  }

  .sc-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 12.5px;
    color: var(--text-secondary);
  }

  kbd {
    font-family: var(--font-mono);
    font-size: 10.5px;
    padding: 3px 8px;
    border-radius: 8px;
    background: var(--bg-input);
    border: 1px solid var(--border-default);
    color: var(--text-primary);
    white-space: nowrap;
  }
</style>
