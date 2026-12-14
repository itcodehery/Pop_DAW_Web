<script lang="ts">
  import { collab } from '../state/collab.svelte';

  let visibleFeed = $derived(collab.activityFeed.slice(-7));
  let unreadPeers = $derived(
    collab.peers
      .map((p) => ({ peer: p, count: collab.unreadByPeer[p.peerId] ?? 0 }))
      .filter((x) => x.count > 0),
  );

  function formatAgo(ts: number): string {
    const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 5) return 'now';
    if (sec < 60) return `${sec}s`;
    return `${Math.floor(sec / 60)}m`;
  }
</script>

{#if collab.connected}
  <aside
    class="collab-feed"
    class:chat-open={collab.chatOpen}
    aria-label="Live Activity Feed"
  >
    <div class="feed-header">
      <button
        class="feed-pill"
        onclick={() => (collab.modalOpen = true)}
        title="Open Live Collab"
      >
        <span class="pulse-dot"></span>
        <svg class="ind-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9" />
          <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5" />
          <circle cx="12" cy="12" r="2" fill="currentColor" />
          <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5" />
          <path d="M19.1 4.9C23 8.8 23 15.1 19.1 19" />
        </svg>
        <span class="feed-title">LIVE</span>
        <span class="feed-count mono">{collab.peers.length + 1}</span>
      </button>

      <button
        class="feed-chat-btn"
        class:active={collab.chatOpen}
        onclick={() => collab.toggleChat()}
        title="Toggle Room Chat"
      >
        <svg class="ind-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span class="feed-title">CHAT</span>
        {#if unreadPeers.length > 0}
          <span class="peer-unread-strip">
            {#each unreadPeers as item (item.peer.peerId)}
              <span
                class="peer-unread-badge mono"
                style:background={item.peer.color}
                title={`${item.peer.name}: ${item.count} unread`}
              >
                {item.count}
              </span>
            {/each}
          </span>
        {:else if collab.unreadChatCount > 0}
          <span class="unread-badge mono">{collab.unreadChatCount}</span>
        {/if}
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
    transition: right 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .collab-feed.chat-open {
    right: 304px;
  }

  .feed-chat-btn {
    height: 34px;
    padding: 0 12px;
    border-radius: 6px;
    background: var(--dock-bg);
    backdrop-filter: blur(14px);
    box-shadow: var(--shadow-soft);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--text-primary);
  }

  .feed-chat-btn:hover {
    background: var(--bg-hover);
  }

  .feed-chat-btn.active {
    background: var(--text-primary);
    color: var(--text-inverse);
  }

  .ind-icon {
    flex-shrink: 0;
    opacity: 0.9;
  }

  .peer-unread-strip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .peer-unread-badge {
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 700;
    color: #141416;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.3);
  }

  .unread-badge {
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 700;
    background: var(--accent-blue);
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .feed-header {
    display: flex;
    align-items: center;
    gap: 5px;
    pointer-events: auto;
  }

  .feed-pill {
    height: 34px;
    padding: 0 12px;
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
    font-size: 15px;
    letter-spacing: 0.06em;
    line-height: 1;
  }

  .feed-count {
    font-size: 11.5px;
    font-weight: 700;
    color: var(--accent-green);
  }

  .feed-min-btn {
    height: 34px;
    padding: 0 9px;
    border-radius: 6px;
    background: var(--dock-bg);
    backdrop-filter: blur(14px);
    box-shadow: var(--shadow-soft);
    font-size: 10px;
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
