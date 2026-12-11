<script lang="ts">
  import { onDestroy } from 'svelte';
  import { audioEngine } from '../audio/AudioEngine';
  import {
    renderSampleLoop,
    SAMPLE_LIBRARY,
    type SampleGenre,
  } from '../audio/SamplePackEngine';
  import { sampledInstrumentLoader } from '../audio/instruments/SampledInstrumentLoader';
  import { ONLINE_INSTRUMENT_PACKS } from '../audio/types';
  import { project } from '../state/project.svelte';
  import Icons from './Icons.svelte';

  interface Props {
    onImportLocal: () => void;
  }

  let { onImportLocal }: Props = $props();

  let subTab = $state<'loops' | 'onlineInst'>('loops');
  let searchQuery = $state('');
  let selectedGenre = $state<'All' | SampleGenre>('All');
  let previewingId = $state<string | null>(null);
  let loadingPackId = $state<string | null>(null);
  let previewSource: AudioBufferSourceNode | null = null;

  const genres: ('All' | SampleGenre)[] = ['All', 'Lo-Fi', 'Trap', 'House', 'Indie Pop'];

  let filteredLoops = $derived(
    SAMPLE_LIBRARY.filter((item) => {
      const matchGenre = selectedGenre === 'All' || item.pack === selectedGenre;
      const q = searchQuery.trim().toLowerCase();
      const matchQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.pack.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q);
      return matchGenre && matchQuery;
    }),
  );

  let filteredOnlinePacks = $derived(
    ONLINE_INSTRUMENT_PACKS.filter((p) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        p.label.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    }),
  );

  function stopPreview() {
    if (previewSource) {
      try {
        previewSource.stop();
        previewSource.disconnect();
      } catch {
        // ignore
      }
      previewSource = null;
    }
    previewingId = null;
  }

  async function togglePreview(sampleId: string) {
    if (previewingId === sampleId) {
      stopPreview();
      return;
    }
    stopPreview();
    previewingId = sampleId;
    const ctx = await audioEngine.ensureContext();
    const res = await renderSampleLoop(sampleId, project.bpm);
    if (!res || previewingId !== sampleId) return;

    const src = ctx.createBufferSource();
    src.buffer = res.buffer;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = 0.7;
    src.connect(g);
    g.connect(ctx.destination);
    src.start();
    previewSource = src;
  }

  async function addLoopToTimeline(sampleId: string) {
    stopPreview();
    const res = await renderSampleLoop(sampleId, project.bpm);
    if (!res) return;
    await project.addSampleLoopToTimeline(res.item.name, res.buffer, res.peaks);
  }

  async function addOnlineInstrumentTrack(packId: string, label: string) {
    loadingPackId = packId;
    const ctx = await audioEngine.ensureContext();
    const track = project.addTrack('instrument', label, 'sampledPack');
    project.setTrackInstrumentPreset(track.id, label);
    const ok = await sampledInstrumentLoader.loadPack(ctx, packId);
    loadingPackId = null;
    project.sidebarTab = 'instruments';
    project.showToast(
      ok
        ? `Loaded ${label} pack — play with A–K or Piano Roll!`
        : `Loaded ${label} (offline synth fallback)`,
    );
  }

  onDestroy(() => {
    stopPreview();
  });
</script>

<div class="sounds-panel">
  <!-- Ref 3 clean tabbed switcher -->
  <div class="sub-tabs">
    <button
      class="st-btn"
      class:active={subTab === 'loops'}
      onclick={() => (subTab = 'loops')}
    >
      Loop Packs
    </button>
    <button
      class="st-btn"
      class:active={subTab === 'onlineInst'}
      onclick={() => (subTab = 'onlineInst')}
    >
      Online Instruments
    </button>
  </div>

  <!-- Search bar -->
  <div class="search-wrap">
    <input
      class="search-input"
      type="text"
      placeholder={subTab === 'loops' ? 'Search loops, drums, bass…' : 'Search piano, guitar, strings…'}
      bind:value={searchQuery}
    />
  </div>

  {#if subTab === 'loops'}
    <!-- Genre pills -->
    <div class="genre-row">
      {#each genres as g}
        <button
          class="genre-pill"
          class:active={selectedGenre === g}
          onclick={() => (selectedGenre = g)}
        >
          {g}
        </button>
      {/each}
    </div>

    <div class="pack-meta mono">Synced to {project.bpm} BPM</div>

    <div class="loop-list">
      {#each filteredLoops as item (item.id)}
        {@const isPlaying = previewingId === item.id}
        <div class="loop-card" class:playing={isPlaying}>
          <button
            class="play-circle"
            class:active={isPlaying}
            onclick={() => void togglePreview(item.id)}
            title={isPlaying ? 'Stop Preview' : 'Audition Loop'}
          >
            <Icons name={isPlaying ? 'stop' : 'play'} size={11} />
          </button>

          <div class="loop-info">
            <div class="loop-name">{item.name}</div>
            <div class="loop-sub">
              <span class="dot" style:background={item.color}></span>
              <span>{item.pack}</span>
              <span>·</span>
              <span>{item.category}</span>
              <span>·</span>
              <span class="mono">{item.bars}b</span>
            </div>
          </div>

          <button
            class="add-btn"
            onclick={() => void addLoopToTimeline(item.id)}
            title="Add to Timeline at Playhead"
          >
            <Icons name="plus" size={13} />
          </button>
        </div>
      {/each}
    </div>

    <button class="import-local-btn" onclick={onImportLocal}>
      <Icons name="upload" size={13} />
      <span>Import Local Audio File</span>
    </button>
  {:else}
    <div class="online-note">
      Real multi-sampled instruments streamed from the open-source FluidR3 GM library. Click to create a playable MIDI track.
    </div>

    <div class="loop-list">
      {#each filteredOnlinePacks as pack (pack.id)}
        {@const isLoading = loadingPackId === pack.id}
        <div class="loop-card">
          <div class="inst-icon">
            <Icons name="piano" size={14} />
          </div>
          <div class="loop-info">
            <div class="loop-name">{pack.label}</div>
            <div class="loop-sub">
              <span>{pack.category}</span>
              <span>·</span>
              <span>Multi-Sampled</span>
            </div>
          </div>
          <button
            class="use-btn"
            disabled={isLoading}
            onclick={() => void addOnlineInstrumentTrack(pack.id, pack.label)}
          >
            {isLoading ? 'Loading…' : '+ Use'}
          </button>
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .sounds-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .sub-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    background: var(--bg-root);
    padding: 3px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
  }

  .st-btn {
    height: 28px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 500;
    color: var(--text-muted);
    transition: background 0.12s ease, color 0.12s ease;
  }

  .st-btn:hover {
    color: var(--text-primary);
  }

  .st-btn.active {
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-weight: 600;
  }

  .search-input {
    width: 100%;
    height: 32px;
    padding: 0 11px;
    border-radius: var(--radius-pill);
    font-size: 12px;
  }

  .genre-row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .genre-pill {
    height: 24px;
    padding: 0 9px;
    border-radius: var(--radius-pill);
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    font-size: 11px;
    color: var(--text-secondary);
  }

  .genre-pill:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .genre-pill.active {
    background: var(--accent-blue);
    color: var(--text-inverse);
    border-color: transparent;
    font-weight: 600;
  }

  .pack-meta,
  .online-note {
    font-size: 10.5px;
    color: var(--text-muted);
    line-height: 1.45;
  }

  .loop-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .loop-card {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 8px 9px;
    border-radius: var(--radius-sm);
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    transition: border-color 0.12s ease, background 0.12s ease;
  }

  .loop-card:hover {
    border-color: var(--border-default);
  }

  .loop-card.playing {
    border-color: var(--accent-blue);
    background: rgba(165, 192, 255, 0.08);
  }

  .play-circle,
  .inst-icon {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-primary);
    flex-shrink: 0;
  }

  .play-circle.active {
    background: var(--accent-blue);
    color: var(--text-inverse);
    border-color: transparent;
  }

  .loop-info {
    flex: 1;
    min-width: 0;
  }

  .loop-name {
    font-size: 12px;
    font-weight: 500;
    color: var(--text-primary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .loop-sub {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 10px;
    color: var(--text-muted);
    margin-top: 2px;
  }

  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .add-btn {
    width: 26px;
    height: 26px;
    border-radius: 6px;
    background: var(--bg-input);
    border: 1px solid var(--border-subtle);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-secondary);
    flex-shrink: 0;
  }

  .add-btn:hover {
    background: var(--accent-blue);
    color: var(--text-inverse);
    border-color: transparent;
  }

  .use-btn {
    height: 26px;
    padding: 0 9px;
    border-radius: 6px;
    background: var(--accent-blue-soft);
    color: var(--accent-blue);
    font-size: 11px;
    font-weight: 600;
    flex-shrink: 0;
  }

  .use-btn:hover:not(:disabled) {
    background: var(--accent-blue);
    color: var(--text-inverse);
  }

  .import-local-btn {
    height: 32px;
    border-radius: var(--radius-sm);
    background: var(--bg-input);
    border: 1px dashed var(--border-default);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    font-size: 11px;
    color: var(--text-secondary);
  }

  .import-local-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
</style>
