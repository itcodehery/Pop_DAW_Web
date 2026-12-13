<script lang="ts">
  import { collab } from '../state/collab.svelte';

  let visibleFeed = $derived(collab.activityFeed.slice(-7));

  function formatAgo(ts: number): string {
    const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 5) return 'now';
    if (sec < 60) return `${sec}s`;
    return `${Math.floor(sec / 60)}m`;
  }
</script>

{#if collab.connected}
  <aside class="collab-feed" aria-label="Live Activity Feed">
    <div class="feed-header">
      <button
        class="feed-pill"
        onclick={() => (collab.modalOpen = true)}
        title="Open Live Collab"
      >
        <span class="pulse-dot"></span>
        <span class="feed-title">LIVE</span>
        <span class="feed-count mono">{collab.peers.length + 1}</span>
      </button>
      <button
        class="feed-min-btn mono"
        onclick={() => (collab.feedMinimized = !collab.feedMinimized)}
        title={collab.feedMinimized ? 'Show activity log' : 'Hide activity log'}
      >
        {collab.feedMinimized ? 'SHOW' : 'HIDE'}
      </button>
    </div>

    {#if !collab.feedMinimized && visibleFeed.length > 0}
      <div class="feed-list">
        {#each visibleFeed as ev (ev.id)}
          <div class="feed-item" style:--actor-color={ev.color}>
            <span class="actor-bar"></span>
            <span class="actor-name" style:color={ev.color}>{ev.actor}</span>
            <span class="action-text">{ev.text}</span>
            {#if (ev.count ?? 1) > 1}
              <span class="repeat-badge mono" style:background={ev.color}>×{ev.count}</span>
            {/if}
            <span class="time-ago mono">{formatAgo(ev.timestamp)}</span>
          </div>
        {/each}
      </div>
    {/if}
  </aside>
{/if}

<style>
  .collab-feed {
    position: fixed;
    top: 12px;
    right: 12px;
    width: 264px;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    z-index: 120;
    pointer-events: none;
  }

  .feed-header {
    display: flex;
    align-items: center;
    gap: 4px;
    pointer-events: auto;
  }

  .feed-pill {
    height: 26px;
    padding: 0 9px;
    border-radius: 6px;
    background: var(--dock-bg);
    backdrop-filter: blur(14px);
    box-shadow: var(--shadow-soft);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-primary);
  }

  .feed-pill:hover {
    background: var(--bg-hover);
  }

  .pulse-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent-green);
    box-shadow: 0 0 8px var(--accent-green);
    animation: livePulse 1.8s ease-in-out infinite;
  }

  @keyframes livePulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.82); }
  }

  .feed-title {
    font-family: var(--font-display);
    font-size: 13px;
    letter-spacing: 0.06em;
  }

  .feed-count {
    font-size: 10.5px;
    font-weight: 700;
    color: var(--accent-green);
  }

  .feed-min-btn {
    height: 26px;
    padding: 0 7px;
    border-radius: 6px;
    background: var(--dock-bg);
    backdrop-filter: blur(14px);
    box-shadow: var(--shadow-soft);
    font-size: 9.5px;
    font-weight: 600;
    color: var(--text-muted);
  }

  .feed-min-btn:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .feed-list {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
    width: 100%;
    pointer-events: none;
  }

  .feed-item {
    position: relative;
    max-width: 100%;
    display: flex;
    align-items: baseline;
    gap: 5px;
    padding: 5px 8px 5px 10px;
    border-radius: 6px;
    background: var(--dock-bg);
    backdrop-filter: blur(14px);
    box-shadow: var(--shadow-soft);
    font-size: 11px;
    line-height: 1.3;
    overflow: hidden;
    animation: slideIn 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  }

  @keyframes slideIn {
    from {
      opacity: 0;
      transform: translateX(14px);
    }
    to {
      opacity: 1;
      transform: translateX(0);
    }
  }

  .actor-bar {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 3px;
    background: var(--actor-color);
  }

  .actor-name {
    font-weight: 700;
    flex-shrink: 0;
    max-width: 82px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .action-text {
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .repeat-badge {
    font-size: 9px;
    font-weight: 700;
    color: #141416;
    padding: 0 5px;
    border-radius: 4px;
    flex-shrink: 0;
    line-height: 1.5;
  }

  .time-ago {
    font-size: 9px;
    color: var(--text-muted);
    flex-shrink: 0;
    margin-left: 2px;
  }
</style>
