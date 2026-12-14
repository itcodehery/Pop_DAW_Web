<script lang="ts">
  import { project } from '../state/project.svelte';
  import { collab } from '../state/collab.svelte';
  import { boostAccent } from '../utils/color';
  import { getTrackAutomatableParams, type Track } from '../audio/types';
  import Icons from './Icons.svelte';
  import CustomSelect from './ui/CustomSelect.svelte';

  const PALETTE = [
    '#a5c0ff', '#8fe0e8', '#a8e6c1', '#d4eea0',
    '#ffd98e', '#ffb89a', '#ff9fb2', '#f7a9d4',
    '#c9a8ff', '#a9aaff', '#b9b0cc', '#e8e1f1',
  ];

  let listEl = $state<HTMLDivElement | null>(null);
  let menu = $state<{ x: number; y: number; trackId: string } | null>(null);
  let renamingId = $state<string | null>(null);
  let renameDraft = $state('');
  let hexDraft = $state('');

  function startTrackResize(e: PointerEvent, track: Track) {
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startH = project.getTrackHeight(track);
    const onMove = (ev: PointerEvent) => {
      project.setTrackHeight(track.id, startH + (ev.clientY - startY));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function handleHeaderWheel(e: WheelEvent) {
    if (!e.altKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 12 : -12;
    const avg =
      project.visibleTracks.length > 0
        ? project.getTotalTracksHeight() / project.visibleTracks.length
        : 68;
    project.setAllTracksHeight(avg + delta);
  }

  let menuTrack = $derived(
    menu ? (project.tracks.find((t) => t.id === menu!.trackId) ?? null) : null,
  );

  let selectedGroupableCount = $derived(
    project.tracks.filter(
      (t) =>
        t.type !== 'group' &&
        (project.selectedTrackIds.includes(t.id) || t.id === project.selectedTrackId),
    ).length,
  );

  $effect(() => {
    if (listEl && Math.abs(listEl.scrollTop - project.scrollTop) > 1) {
      listEl.scrollTop = project.scrollTop;
    }
  });

  $effect(() => {
    if (!menu) return;
    const close = () => (menu = null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') menu = null;
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  });

  function onScroll() {
    if (listEl) project.scrollTop = listEl.scrollTop;
  }

  function handleTrackClick(e: MouseEvent, track: Track) {
    if (e.ctrlKey || e.metaKey) {
      project.selectTrack(track.id, 'toggle');
    } else if (e.shiftKey) {
      project.selectTrack(track.id, 'range');
    } else {
      project.selectTrack(track.id, 'single');
    }
  }

  function openMenu(e: MouseEvent, trackId: string) {
    e.preventDefault();
    e.stopPropagation();
    // Preserve multi-selection when right-clicking an already selected track
    if (!project.selectedTrackIds.includes(trackId)) {
      project.selectTrack(trackId, 'single');
    }
    const t = project.tracks.find((tr) => tr.id === trackId);
    hexDraft = t?.color ?? '';
    menu = {
      x: Math.min(e.clientX, window.innerWidth - 236),
      y: Math.min(e.clientY, window.innerHeight - 380),
      trackId,
    };
  }

  function startRename(trackId: string) {
    const t = project.tracks.find((tr) => tr.id === trackId);
    if (!t) return;
    renameDraft = t.name;
    renamingId = trackId;
    menu = null;
  }

  function commitRename() {
    if (renamingId) project.renameTrack(renamingId, renameDraft);
    renamingId = null;
  }

  function applyHex() {
    const v = hexDraft.trim();
    const norm = v.startsWith('#') ? v : `#${v}`;
    if (/^#[0-9a-fA-F]{6}$/.test(norm) && menu) {
      project.setTrackColor(menu.trackId, norm.toLowerCase());
    }
  }

  function formatDb(db: number): string {
    if (db <= -59.5) return '-∞';
    const rounded = Math.round(db * 10) / 10;
    return `${rounded > 0 ? '+' : ''}${rounded.toFixed(Math.abs(rounded) >= 10 ? 0 : 1)}`;
  }

  function childCount(groupId: string): number {
    return project.tracks.filter((t) => t.groupId === groupId).length;
  }

  function groupColor(groupId: string | undefined): string {
    if (!groupId) return 'transparent';
    return project.tracks.find((t) => t.id === groupId)?.color ?? 'transparent';
  }
</script>

<div class="headers-col">
  <div class="headers-top">
    <span class="col-label">Tracks</span>
    <div class="top-actions">
      {#if selectedGroupableCount > 1}
        <button
          class="group-chip"
          onclick={() => project.groupSelectedTracks()}
          title="Group selected tracks (Ctrl+G)"
        >
          Group ({selectedGroupableCount})
        </button>
      {/if}
      <button
        class="add-btn"
        onclick={() => project.addTrack('audio')}
        title="Add Audio Track (Ctrl+T)"
      >
        <Icons name="plus" size={14} />
      </button>
    </div>
  </div>

  <div class="headers-list" bind:this={listEl} onscroll={onScroll}>
    {#each project.visibleTracks as track (track.id)}
      {@const isPrimary = project.selectedTrackId === track.id}
      {@const isMultiSel = project.selectedTrackIds.includes(track.id)}
      {@const isGroup = track.type === 'group'}
      {@const isChild = !!track.groupId}
      {@const accent = boostAccent(track.color)}
      {@const rowH = Math.max(40, Math.min(220, Math.round(track.height ?? 68)))}
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class="track-header"
        class:selected={isPrimary || isMultiSel}
        class:is-group={isGroup}
        class:is-child={isChild}
        class:auto-mode={project.automationMode}
        style={`height:${rowH}px;min-height:${rowH}px;max-height:${rowH}px;`}
        onclick={(e) => handleTrackClick(e, track)}
        oncontextmenu={(e) => openMenu(e, track.id)}
        ondblclick={() => startRename(track.id)}
        onwheel={handleHeaderWheel}
      >
        <div
          class="resize-edge"
          onpointerdown={(e) => startTrackResize(e, track)}
          title="Drag edge to resize this track (Alt+Scroll resizes all)"
        ></div>
        {#if isChild}
          <div class="group-bracket" style:background={groupColor(track.groupId)}></div>
        {/if}

        <div class="color-bar" style:background={accent}></div>

        <div class="track-main">
          <div class="row-top">
            <div class="name-wrap">
              {#if isGroup}
                <button
                  class="fold-btn"
                  onclick={(e) => {
                    e.stopPropagation();
                    project.toggleGroupCollapsed(track.id);
                  }}
                  title={track.collapsed ? 'Expand Group' : 'Collapse Group'}
                >
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 10 10"
                    fill="none"
                    style:transform={track.collapsed ? 'rotate(-90deg)' : 'rotate(0deg)'}
                  >
                    <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </button>
              {/if}

              <span
                class="type-tag"
                style:background={`${accent}28`}
                style:color={accent}
              >
                {track.type === 'group'
                  ? 'GRP'
                  : track.type === 'audio'
                    ? 'AUD'
                    : track.type === 'drums'
                      ? 'DRM'
                      : 'MIDI'}
              </span>

              {#if renamingId === track.id}
                <!-- svelte-ignore a11y_autofocus -->
                <input
                  class="rename-input"
                  type="text"
                  autofocus
                  bind:value={renameDraft}
                  onclick={(e) => e.stopPropagation()}
                  ondblclick={(e) => e.stopPropagation()}
                  onblur={commitRename}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') renamingId = null;
                  }}
                />
              {:else}
                <span class="track-name" title={track.name}>
                  {track.name}
                  {#if isGroup}
                    <span class="child-count mono">({childCount(track.id)})</span>
                  {/if}
                </span>
              {/if}
            </div>

            <button
              class="del-btn"
              onclick={(e) => {
                e.stopPropagation();
                project.askConfirm({
                  title: 'DELETE TRACK?',
                  message: `Delete "${track.name}" and all its clips? You can undo with Ctrl+Z.`,
                  confirmLabel: 'Delete Track',
                  onConfirm: () => project.removeTrack(track.id),
                });
              }}
              title="Remove Track"
            >
              <Icons name="close" size={12} />
            </button>
          </div>

          {#if project.automationMode}
            {@const autoParams = getTrackAutomatableParams(track)}
            {@const activeParam = track.activeAutomationParam ?? 'volume'}
            {@const hasPoints = (track.automations?.[activeParam]?.length ?? 0) > 0}
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div class="auto-row" onclick={(e) => e.stopPropagation()}>
              <div class="auto-sel">
                <CustomSelect
                  value={activeParam}
                  options={autoParams.map((p) => ({
                    value: p.id,
                    label: (track.automations?.[p.id]?.length ?? 0) > 0 ? `• ${p.label}` : p.label,
                  }))}
                  compact
                  onchange={(v) => project.setTrackAutomationParam(track.id, v)}
                />
              </div>
              {#if hasPoints}
                <button
                  class="auto-clear"
                  onclick={() => project.clearAutomationLane(track.id, activeParam)}
                  title="Clear automation points on this lane"
                >
                  ×
                </button>
              {/if}
            </div>
          {:else}
            <div class="row-controls">
            <div class="msr-group">
              <button
                class="msr-btn"
                class:mute-on={track.mute}
                onclick={(e) => {
                  e.stopPropagation();
                  project.toggleTrackMute(track.id);
                }}
                title="Mute"
              >
                M
              </button>
              <button
                class="msr-btn"
                class:solo-on={track.solo}
                onclick={(e) => {
                  e.stopPropagation();
                  project.toggleTrackSolo(track.id);
                }}
                title="Solo"
              >
                S
              </button>
              {#if !isGroup}
                <button
                  class="msr-btn"
                  class:arm-on={track.armed}
                  onclick={(e) => {
                    e.stopPropagation();
                    project.toggleTrackArm(track.id);
                  }}
                  title="Arm for Recording"
                >
                  R
                </button>
              {/if}
            </div>

            <!-- Improved volume slider with live dB readout & 0dB reference mark -->
            <div class="vol-wrap" title="Track Volume (double-click to reset to 0 dB)">
              <div class="slider-slot">
                <span class="zero-tick" title="0 dB"></span>
                <input
                  class="mini-fader"
                  type="range"
                  min="-60"
                  max="6"
                  step="0.5"
                  value={track.volumeDb}
                  onclick={(e) => e.stopPropagation()}
                  ondblclick={(e) => {
                    e.stopPropagation();
                    project.setTrackVolumeDb(track.id, 0);
                  }}
                  oninput={(e) =>
                    project.setTrackVolumeDb(track.id, Number((e.target as HTMLInputElement).value))}
                />
              </div>
              <span class="db-badge mono" class:boost={track.volumeDb > 0.1}>
                {formatDb(track.volumeDb)}
              </span>
            </div>
          </div>
          {/if}

          <div class="meter-bar">
            <div
              class="meter-fill"
              style:width={`${Math.round(track.level * 100)}%`}
              style:background={track.level > 0.85 ? 'var(--accent-red)' : track.color}
            ></div>
          </div>
        </div>
      </div>
    {/each}
  </div>
</div>

{#if menu && menuTrack}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="track-menu"
    style:left={`${menu.x}px`}
    style:top={`${menu.y}px`}
    onpointerdown={(e) => e.stopPropagation()}
  >
    <div class="tm-title">
      <span class="tm-dot" style:background={menuTrack.color}></span>
      <span>{menuTrack.name}</span>
    </div>

    <button class="tm-item" onclick={() => startRename(menuTrack.id)}>
      <span>Rename</span><kbd>Dbl-Click</kbd>
    </button>

    {#if menuTrack.type !== 'group'}
      <button
        class="tm-item"
        onclick={() => {
          project.groupSelectedTracks();
          menu = null;
        }}
      >
        <span>
          {selectedGroupableCount > 1
            ? `Group ${selectedGroupableCount} Tracks`
            : 'Group Track'}
        </span><kbd>Ctrl+G</kbd>
      </button>
    {:else}
      <button
        class="tm-item"
        onclick={() => {
          project.ungroupTrack(menuTrack.id);
          menu = null;
        }}
      >
        <span>Ungroup Tracks</span><kbd>Ctrl+Shift+G</kbd>
      </button>
    {/if}

    {#if menuTrack.groupId}
      <button
        class="tm-item"
        onclick={() => {
          project.setTrackGroup(menuTrack.id, undefined);
          menu = null;
        }}
      >
        <span>Remove from Group</span>
      </button>
    {/if}

    <button
      class="tm-item"
      onclick={() => {
        project.duplicateTrack(menuTrack.id);
        menu = null;
      }}
    >
      <span>Duplicate Track</span>
    </button>
    <button
      class="tm-item"
      onclick={() => {
        project.openTrackFx(menuTrack.id);
        menu = null;
      }}
    >
      <span>Open FX Chain</span>
    </button>
    {#if collab.connected}
      <button
        class="tm-item"
        onclick={() => {
          collab.addChatRef({
            kind: 'track',
            label: menuTrack.name,
            sublabel: menuTrack.type.toUpperCase(),
            color: boostAccent(menuTrack.color),
            trackId: menuTrack.id,
          });
          menu = null;
        }}
      >
        <span>Reference in Chat</span>
      </button>
    {/if}

    <div class="tm-sep"></div>
    <div class="tm-label">Track Color</div>
    <div class="swatch-grid">
      {#each PALETTE as c}
        <button
          class="swatch"
          class:active={menuTrack.color.toLowerCase() === c}
          style:background={boostAccent(c)}
          onclick={() => {
            project.setTrackColor(menuTrack.id, c);
            hexDraft = c;
          }}
          aria-label={`Set color ${c}`}
        ></button>
      {/each}
    </div>
    <div class="hex-row">
      <span class="hex-preview" style:background={menuTrack.color}></span>
      <input
        class="hex-input mono"
        type="text"
        maxlength="7"
        placeholder="#a5c0ff"
        bind:value={hexDraft}
        onkeydown={(e) => {
          if (e.key === 'Enter') applyHex();
        }}
        onblur={applyHex}
      />
    </div>

    <div class="tm-sep"></div>
    <button
      class="tm-item danger"
      onclick={() => {
        const t = menuTrack;
        menu = null;
        project.askConfirm({
          title: 'DELETE TRACK?',
          message: `Delete "${t.name}" and all its clips? You can undo with Ctrl+Z.`,
          confirmLabel: 'Delete Track',
          onConfirm: () => project.removeTrack(t.id),
        });
      }}
    >
      <span>{menuTrack.type === 'group' ? 'Delete Group (Keep Tracks)' : 'Delete Track'}</span>
    </button>
  </div>
{/if}

<style>
  .headers-col {
    width: var(--track-header-width);
    background: var(--bg-root);
    border-right: none; /* Seamless flow into timeline clips */
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    overflow: hidden;
  }

  .headers-top {
    height: var(--ruler-height);
    padding: 0 12px;
    background: var(--bg-surface);
    border-bottom: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
  }

  .top-actions {
    display: flex;
    align-items: center;
    gap: 5px;
  }

  .group-chip {
    height: 19px;
    padding: 0 7px;
    border-radius: var(--radius-pill);
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
    font-size: 9.5px;
    font-weight: 700;
  }

  .group-chip:hover {
    background: var(--accent-blue);
    color: var(--text-inverse);
  }

  .add-btn {
    width: 22px;
    height: 22px;
    border-radius: var(--radius-xs);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
  }

  .add-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .headers-list {
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    overflow-x: hidden;
    padding-bottom: 120px;
  }

  .track-header {
    border-bottom: none;
    display: flex;
    position: relative;
    background: transparent;
    transition: background 0.2s cubic-bezier(0.22, 1, 0.36, 1);
    cursor: pointer;
    flex-shrink: 0;
  }

  .resize-edge {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 7px;
    cursor: ns-resize;
    z-index: 8;
    transition: background 0.14s ease;
  }

  .resize-edge:hover {
    background: var(--accent-blue);
    opacity: 0.45;
  }

  .track-header:hover {
    background: rgba(255, 255, 255, 0.03);
  }

  .track-header.selected {
    background: rgba(201, 168, 255, 0.08);
  }

  .track-header.is-group {
    background: rgba(255, 255, 255, 0.025);
  }

  .track-header.is-child .track-main {
    padding-left: 12px;
  }

  .group-bracket {
    width: 3px;
    flex-shrink: 0;
    opacity: 0.45;
    margin-left: 4px;
  }

  .color-bar {
    width: 3px;
    flex-shrink: 0;
    opacity: 0.85;
    border-radius: 0 2px 2px 0;
  }

  .track-main {
    flex: 1;
    min-width: 0;
    padding: 8px 10px 6px 10px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .row-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    transform: translateY(11px);
    transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .track-header:hover .row-top,
  .track-header:focus-within .row-top,
  .track-header.auto-mode .row-top {
    transform: translateY(0);
  }

  .auto-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .auto-sel {
    flex: 1;
    min-width: 0;
  }

  .auto-sel :global(.select-trigger) {
    height: 22px !important;
    font-size: 10px !important;
    padding: 0 7px !important;
  }

  .auto-clear {
    width: 20px;
    height: 22px;
    border-radius: 5px;
    background: var(--accent-red-soft);
    color: var(--accent-red);
    font-size: 13px;
    font-weight: 700;
    line-height: 1;
    flex-shrink: 0;
  }

  .auto-clear:hover {
    background: var(--accent-red);
    color: var(--text-inverse);
  }

  .name-wrap {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    flex: 1;
  }

  .fold-btn {
    width: 16px;
    height: 16px;
    border-radius: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    flex-shrink: 0;
  }

  .fold-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .fold-btn svg {
    transition: transform 0.16s ease;
  }

  .type-tag {
    font-family: var(--font-sans);
    font-size: 9px;
    font-weight: 700;
    letter-spacing: 0.04em;
    padding: 1.5px 5px;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.08);
    color: var(--text-primary);
    flex-shrink: 0;
  }

  .track-name {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .child-count {
    font-size: 10px;
    color: var(--text-muted);
    margin-left: 3px;
  }

  .rename-input {
    width: 100%;
    min-width: 0;
    height: 20px;
    padding: 0 5px;
    font-size: 12px;
    font-weight: 600;
  }

  .del-btn {
    opacity: 0;
    width: 18px;
    height: 18px;
    border-radius: 4px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-muted);
    transition: opacity 0.16s ease, background 0.12s ease;
  }

  .track-header:hover .del-btn {
    opacity: 1;
  }

  .del-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .row-controls {
    display: flex;
    align-items: center;
    gap: 7px;
    opacity: 0;
    pointer-events: none;
    transform: translateY(6px);
    transition:
      opacity 0.18s ease,
      transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .track-header:hover .row-controls,
  .track-header:focus-within .row-controls {
    opacity: 1;
    pointer-events: auto;
    transform: translateY(0);
    transition-delay: 0.03s;
  }

  .msr-group {
    display: flex;
    gap: 3px;
    flex-shrink: 0;
  }

  .msr-btn {
    width: 19px;
    height: 19px;
    border-radius: 5px;
    background: var(--bg-input);
    font-size: 9.5px;
    font-weight: 700;
    color: var(--text-muted);
  }

  .msr-btn:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .msr-btn.mute-on {
    background: var(--accent-amber);
    color: var(--text-inverse);
  }

  .msr-btn.solo-on {
    background: var(--accent-blue);
    color: var(--text-inverse);
  }

  .msr-btn.arm-on {
    background: var(--accent-red);
    color: var(--text-inverse);
  }

  /* Volume slider with 0dB tick mark & live dB readout */
  .vol-wrap {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 5px;
    background: var(--bg-input);
    padding: 0 6px;
    height: 22px;
    border-radius: 6px;
  }

  .slider-slot {
    flex: 1;
    min-width: 0;
    position: relative;
    display: flex;
    align-items: center;
  }

  .zero-tick {
    position: absolute;
    left: 90.9%;
    top: 3px;
    bottom: 3px;
    width: 1px;
    background: rgba(255, 255, 255, 0.28);
    pointer-events: none;
  }

  .mini-fader {
    width: 100%;
    min-width: 0;
    position: relative;
    z-index: 1;
  }

  .db-badge {
    font-size: 9px;
    font-weight: 600;
    color: var(--text-secondary);
    min-width: 28px;
    text-align: right;
    flex-shrink: 0;
  }

  .db-badge.boost {
    color: var(--accent-amber);
  }

  .meter-bar {
    height: 2.5px;
    width: 100%;
    border-radius: var(--radius-pill);
    background: rgba(255, 255, 255, 0.05);
    overflow: hidden;
  }

  .meter-fill {
    height: 100%;
    transition: width 0.04s linear;
  }

  /* Context menu */
  .track-menu {
    position: fixed;
    width: 228px;
    background: var(--bg-elevated);
    border-radius: var(--radius-md);
    padding: 5px;
    box-shadow: var(--shadow-popover);
    z-index: 300;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .tm-title {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 9px 7px;
    color: var(--text-secondary);
    border-bottom: 1px solid var(--border-subtle);
    margin-bottom: 3px;
  }

  .tm-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .tm-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 9px;
    border-radius: 6px;
    font-size: 12px;
    color: var(--text-primary);
    text-align: left;
  }

  .tm-item:hover {
    background: var(--bg-hover);
  }

  .tm-item.danger {
    color: var(--accent-red);
  }

  .tm-item.danger:hover {
    background: var(--accent-red-soft);
  }

  .tm-item kbd {
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--text-muted);
  }

  .tm-sep {
    height: 1px;
    background: var(--border-subtle);
    margin: 4px 6px;
  }

  .tm-label {
    padding: 3px 9px;
    color: var(--text-muted);
  }

  .swatch-grid {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 6px;
    padding: 4px 9px 6px;
  }

  .swatch {
    aspect-ratio: 1;
    border-radius: 50%;
    border: 2px solid transparent;
    transition: transform 0.1s ease;
  }

  .swatch:hover {
    transform: scale(1.12);
  }

  .swatch.active {
    border-color: #fff;
  }

  .hex-row {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 2px 9px 4px;
  }

  .hex-preview {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    flex-shrink: 0;
  }

  .hex-input {
    flex: 1;
    min-width: 0;
    height: 24px;
    padding: 0 8px;
    font-size: 11px;
  }
</style>
