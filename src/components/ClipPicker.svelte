<script lang="ts">
  import { project } from '../state/project.svelte';
  import { boostAccent } from '../utils/color';
  import Icons from './Icons.svelte';

  type FilterCat = 'all' | 'audio' | 'midi' | 'drums';

  let query = $state('');
  let category = $state<FilterCat>('all');
  let searchEl = $state<HTMLInputElement | null>(null);

  interface PickerClip {
    id: string;
    kind: 'audio' | 'midi';
    trackId: string;
    trackName: string;
    trackType: string;
    color: string;
    name: string;
    startTime: number;
    duration: number;
    singleCycleDur: number;
    cycles: number;
    peaks?: number[];
    fadeIn?: number;
    fadeOut?: number;
    notes?: { pitch: number; startBeat: number; durationBeats: number; muted?: boolean }[];
    loopBeats?: number;
    tiltDeg: number;
    offsetY: number;
    widthPx: number;
  }

  function hashNum(str: string): number {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return ((h >>> 0) % 1000) / 1000;
  }

  let allClips = $derived.by<PickerClip[]>(() => {
    const out: PickerClip[] = [];
    const beatDur = project.beatDurationSeconds;

    let maxDur = 4;
    for (const t of project.tracks) {
      for (const c of t.clips) if (c.duration > maxDur) maxDur = c.duration;
      for (const mc of t.midiClips ?? []) if (mc.duration > maxDur) maxDur = mc.duration;
    }

    // Scale widths proportionally so even the longest looped clip fits without truncation
    const maxAllowedW = 460;
    const minAllowedW = 124;

    for (const t of project.tracks) {
      const col = boostAccent(t.color);
      for (const c of t.clips) {
        const speed = c.speed || 1;
        const single = Math.max(0.05, (c.sourceDuration - c.offset) / speed);
        const cycles = Math.max(1, c.duration / single);
        const w = Math.round(
          minAllowedW + (Math.min(c.duration, maxDur) / maxDur) * (maxAllowedW - minAllowedW),
        );
        const r = hashNum(c.id);
        out.push({
          id: c.id,
          kind: 'audio',
          trackId: t.id,
          trackName: t.name,
          trackType: t.type,
          color: col,
          name: c.name,
          startTime: c.startTime,
          duration: c.duration,
          singleCycleDur: single,
          cycles,
          peaks: c.peaks,
          fadeIn: c.fadeIn,
          fadeOut: c.fadeOut,
          tiltDeg: Number(((r - 0.5) * 4.4).toFixed(2)),
          offsetY: Math.round((hashNum(c.id + '_y') - 0.5) * 18),
          widthPx: w,
        });
      }

      for (const mc of t.midiClips ?? []) {
        const totalBeats = mc.duration / beatDur;
        const loopBeats = Math.max(0.5, mc.loopLengthBeats ?? totalBeats);
        const single = loopBeats * beatDur;
        const cycles = Math.max(1, Math.ceil(mc.duration / single));
        const w = Math.round(
          minAllowedW + (Math.min(mc.duration, maxDur) / maxDur) * (maxAllowedW - minAllowedW),
        );
        const r = hashNum(mc.id);
        out.push({
          id: mc.id,
          kind: 'midi',
          trackId: t.id,
          trackName: t.name,
          trackType: t.type,
          color: col,
          name: mc.name,
          startTime: mc.startTime,
          duration: mc.duration,
          singleCycleDur: single,
          cycles,
          notes: mc.notes,
          loopBeats,
          tiltDeg: Number(((r - 0.5) * 4.4).toFixed(2)),
          offsetY: Math.round((hashNum(mc.id + '_y') - 0.5) * 18),
          widthPx: w,
        });
      }
    }
    return out.sort((a, b) => a.startTime - b.startTime);
  });

  let filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return allClips.filter((item) => {
      if (category === 'audio' && item.kind !== 'audio') return false;
      if (category === 'midi' && (item.kind !== 'midi' || item.trackType === 'drums')) return false;
      if (category === 'drums' && item.trackType !== 'drums') return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.trackName.toLowerCase().includes(q);
    });
  });

  function formatBar(sec: number): string {
    const beat = sec / project.beatDurationSeconds;
    return `Bar ${Math.floor(beat / project.timeSigNumerator) + 1}`;
  }

  function jumpToClip(item: PickerClip) {
    if (item.kind === 'midi') {
      project.selectMidiClip(item.trackId, item.id, true);
    } else {
      project.selectClip(item.trackId, item.id);
    }
    project.seek(item.startTime);
    project.clipPickerOpen = false;
  }

  function buildMidiRects(item: PickerClip): { x: number; y: number; w: number; primary: boolean }[] {
    const notes = (item.notes ?? []).filter((n) => !n.muted);
    if (notes.length === 0) return [];
    let minP = 127;
    let maxP = 0;
    for (const n of notes) {
      if (n.pitch < minP) minP = n.pitch;
      if (n.pitch > maxP) maxP = n.pitch;
    }
    const spanP = Math.max(10, maxP - minP + 2);
    const beatDur = project.beatDurationSeconds;
    const cycleSec = item.singleCycleDur;
    const numCycles = Math.max(1, Math.ceil(item.duration / cycleSec));
    const rects: { x: number; y: number; w: number; primary: boolean }[] = [];

    for (let cyc = 0; cyc < numCycles; cyc++) {
      const cycStartSec = cyc * cycleSec;
      for (const n of notes) {
        const nStartSec = cycStartSec + n.startBeat * beatDur;
        if (nStartSec >= item.duration) continue;
        const nEndSec = Math.min(item.duration, nStartSec + n.durationBeats * beatDur);
        rects.push({
          x: (nStartSec / item.duration) * 100,
          y: (1 - (n.pitch - minP + 1) / spanP) * 74 + 13,
          w: Math.max(0.8, ((nEndSec - nStartSec) / item.duration) * 100),
          primary: cyc === 0,
        });
        if (rects.length > 260) return rects;
      }
    }
    return rects;
  }

  function buildWaveBars(item: PickerClip): { x: number; h: number; primary: boolean }[] {
    const peaks = item.peaks ?? [];
    if (peaks.length === 0) return [];
    const barCount = Math.max(18, Math.min(96, Math.round(item.widthPx / 5)));
    const out: { x: number; h: number; primary: boolean }[] = [];
    for (let i = 0; i < barCount; i++) {
      const norm = i / (barCount - 1);
      const localSec = norm * item.duration;
      const inPrimary = localSec <= item.singleCycleDur + 0.01;
      const srcNorm = (localSec % item.singleCycleDur) / item.singleCycleDur;
      const idx = Math.max(0, Math.min(peaks.length - 1, Math.floor(srcNorm * (peaks.length - 1))));
      const amp = Math.max(0.12, Math.min(1, peaks[idx] ?? 0.2));
      out.push({ x: norm * 100, h: amp * 34, primary: inPrimary });
    }
    return out;
  }

  function close() {
    project.clipPickerOpen = false;
    query = '';
  }

  $effect(() => {
    if (project.clipPickerOpen) {
      queueMicrotask(() => searchEl?.focus());
    }
  });
</script>

{#if project.clipPickerOpen}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="picker-backdrop"
    onpointerdown={close}
    onkeydown={(e) => {
      if (e.key === 'Escape') close();
    }}
  >
    <div class="picker-stage" onpointerdown={(e) => e.stopPropagation()}>
      <header class="picker-head">
        <div class="picker-title-wrap">
          <h2 class="panel-title">CLIP PICKER</h2>
          <span class="clip-count mono">{filtered.length}</span>
        </div>

        <input
          bind:this={searchEl}
          class="picker-search"
          type="text"
          placeholder="Start typing to search clips or tracks…"
          bind:value={query}
        />

        <button class="close-btn" onclick={close} aria-label="Close Clip Picker">
          <Icons name="close" size={16} />
        </button>
      </header>

      <div class="collage-wrap">
        {#if filtered.length === 0}
          <div class="empty-msg">
            {allClips.length === 0
              ? 'No clips in this project yet.'
              : `No clips match "${query}".`}
          </div>
        {:else}
          <div class="collage">
            {#each filtered as item (item.id)}
              {@const primaryPct = Math.min(100, (item.singleCycleDur / Math.max(0.01, item.duration)) * 100)}
              {@const isExtended = item.duration > item.singleCycleDur + 0.04}
              <button
                class="floating-clip"
                style:width={`${item.widthPx}px`}
                style:--clip-col={item.color}
                style:--tilt={`${item.tiltDeg}deg`}
                style:--off-y={`${item.offsetY}px`}
                onclick={() => jumpToClip(item)}
              >
                <!-- Extended loop tail background -->
                <div class="clip-bg" class:extended={isExtended}>
                  <!-- Solid primary cycle bar -->
                  <div class="clip-primary" style:width={`${primaryPct}%`}></div>

                  <!-- Waveform / MIDI full looped structure -->
                  <div class="clip-art">
                    {#if item.kind === 'audio'}
                      <svg class="art-svg" viewBox="0 0 100 44" preserveAspectRatio="none">
                        {#each buildWaveBars(item) as b}
                          <rect
                            x={b.x}
                            y={22 - b.h / 2}
                            width="0.9"
                            height={Math.max(2, b.h)}
                            rx="0.4"
                            fill={b.primary ? 'rgba(20, 20, 22, 0.72)' : item.color}
                          />
                        {/each}
                        {#if (item.fadeIn ?? 0) > 0.02}
                          {@const fw = Math.min(100, ((item.fadeIn ?? 0) / item.duration) * 100)}
                          <polygon points={`0,0 ${fw},0 0,44`} fill="rgba(18,14,28,0.34)" />
                        {/if}
                        {#if (item.fadeOut ?? 0) > 0.02}
                          {@const fw = Math.min(100, ((item.fadeOut ?? 0) / item.duration) * 100)}
                          <polygon points={`100,0 ${100 - fw},0 100,44`} fill="rgba(18,14,28,0.34)" />
                        {/if}
                      </svg>
                    {:else}
                      <svg class="art-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
                        {#each buildMidiRects(item) as r}
                          <rect
                            x={r.x}
                            y={r.y}
                            width={r.w}
                            height="6"
                            rx="1.8"
                            fill={r.primary ? 'rgba(20, 20, 22, 0.78)' : item.color}
                          />
                        {/each}
                      </svg>
                    {/if}
                  </div>

                  <!-- Seam dashed lines for repeated loops -->
                  {#if isExtended}
                    {#each Array.from({ length: Math.min(12, Math.floor(item.cycles) - 1) }) as _, idx}
                      <span
                        class="loop-seam"
                        style:left={`${((idx + 1) * item.singleCycleDur / item.duration) * 100}%`}
                      ></span>
                    {/each}
                  {/if}

                  <div class="clip-label-row">
                    <span class="c-title">{item.name}</span>
                    {#if isExtended}
                      <span class="c-loop mono">↻ {Math.round(item.cycles * 10) / 10}x</span>
                    {/if}
                  </div>
                </div>

                <!-- Hover info tooltip -->
                <div class="hover-meta mono">
                  <strong>{item.trackName}</strong> · {formatBar(item.startTime)} · {item.duration.toFixed(1)}s
                </div>
              </button>
            {/each}
          </div>
        {/if}
      </div>

      <footer class="picker-cats">
        {#each [
          { id: 'all', label: 'All' },
          { id: 'audio', label: 'Audio' },
          { id: 'midi', label: 'MIDI' },
          { id: 'drums', label: 'Drums' },
        ] as cat}
          <button
            class="cat-pill"
            class:active={category === cat.id}
            onclick={() => (category = cat.id as FilterCat)}
          >
            {cat.label}
          </button>
        {/each}
      </footer>
    </div>
  </div>
{/if}

<style>
  .picker-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(14, 14, 18, 0.78);
    backdrop-filter: blur(20px);
    z-index: 480;
    display: flex;
    align-items: stretch;
    justify-content: center;
    padding: 26px 36px 24px;
    animation: fadeIn 0.16s ease;
  }

  :global([data-theme='light']) .picker-backdrop {
    background: rgba(242, 242, 239, 0.84);
  }

  @keyframes fadeIn {
    from { opacity: 0; }
    to { opacity: 1; }
  }

  .picker-stage {
    width: min(1320px, 100%);
    display: flex;
    flex-direction: column;
    gap: 16px;
    overflow: hidden;
  }

  .picker-head {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-shrink: 0;
  }

  .picker-title-wrap {
    display: flex;
    align-items: baseline;
    gap: 8px;
    flex-shrink: 0;
  }

  .clip-count {
    font-size: 11px;
    color: var(--text-muted);
    background: var(--bg-elevated);
    padding: 2px 7px;
    border-radius: 6px;
  }

  .picker-search {
    flex: 1;
    max-width: 440px;
    height: 36px;
    padding: 0 12px;
    border-radius: 6px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 13px;
  }

  .close-btn {
    margin-left: auto;
    width: 34px;
    height: 34px;
    border-radius: 6px;
    background: var(--bg-elevated);
    color: var(--text-secondary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .close-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .collage-wrap {
    flex: 1;
    overflow-y: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 28px 14px 40px;
  }

  .empty-msg {
    color: var(--text-muted);
    font-size: 13.5px;
  }

  .collage {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 28px 22px;
    max-width: 1220px;
  }

  .floating-clip {
    position: relative;
    height: 54px;
    padding: 0;
    border-radius: 6px;
    transform: translateY(var(--off-y)) rotate(var(--tilt));
    transition:
      transform 0.24s cubic-bezier(0.22, 1, 0.36, 1),
      box-shadow 0.22s ease;
    box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35);
    flex-shrink: 0;
  }

  .floating-clip:hover {
    transform: translateY(calc(var(--off-y) - 6px)) rotate(0deg) scale(1.06);
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.5);
    z-index: 10;
  }

  .clip-bg {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: 6px;
    overflow: hidden;
    background: var(--clip-col);
  }

  .clip-bg.extended {
    background: color-mix(in srgb, var(--clip-col) 24%, transparent);
  }

  .clip-primary {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    background: var(--clip-col);
    border-radius: 6px;
  }

  .clip-art {
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0.9;
  }

  .art-svg {
    width: 100%;
    height: 100%;
    display: block;
  }

  .loop-seam {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    border-left: 1px dashed rgba(255, 255, 255, 0.35);
    pointer-events: none;
  }

  .clip-label-row {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 10px;
    pointer-events: none;
  }

  .c-title {
    font-size: 11.5px;
    font-weight: 700;
    color: #141416;
    background: rgba(255, 255, 255, 0.55);
    padding: 1px 6px;
    border-radius: 4px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 72%;
  }

  .c-loop {
    font-size: 9.5px;
    font-weight: 700;
    color: var(--clip-col);
    background: rgba(18, 18, 22, 0.72);
    padding: 1px 5px;
    border-radius: 4px;
    flex-shrink: 0;
  }

  .hover-meta {
    position: absolute;
    left: 50%;
    top: calc(100% + 7px);
    transform: translateX(-50%) translateY(3px);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 10px;
    padding: 3px 8px;
    border-radius: 6px;
    white-space: nowrap;
    box-shadow: var(--shadow-soft);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.16s ease, transform 0.16s ease;
  }

  .hover-meta strong {
    color: var(--text-primary);
  }

  .floating-clip:hover .hover-meta {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
  }

  .picker-cats {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .cat-pill {
    height: 30px;
    padding: 0 14px;
    border-radius: 6px;
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-family: var(--font-display);
    font-size: 14px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .cat-pill:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .cat-pill.active {
    background: var(--text-primary);
    color: var(--text-inverse);
  }
</style>
