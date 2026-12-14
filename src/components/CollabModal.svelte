<script lang="ts">
  import { collab } from '../state/collab.svelte';
  import { project } from '../state/project.svelte';
  import Icons from './Icons.svelte';

  let inviteInput = $state('');
  let copied = $state(false);
  let showRelayConfig = $state(false);

  async function copyLink() {
    if (!collab.shareUrl) return;
    try {
      await navigator.clipboard.writeText(collab.shareUrl);
      copied = true;
      project.showToast('Collab link copied');
      setTimeout(() => (copied = false), 1600);
    } catch {
      project.showToast('Copy failed — select URL manually');
    }
  }
</script>

{#if collab.modalOpen}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="collab-backdrop"
    onpointerdown={() => (collab.modalOpen = false)}
  >
    <div
      class="collab-card"
      onpointerdown={(e) => e.stopPropagation()}
      role="dialog"
      aria-label="Live Collaboration"
    >
      <div class="collab-head">
        <div class="head-left">
          <span class="status-dot" class:live={collab.connected} class:busy={collab.connecting}></span>
          <h2 class="panel-title">LIVE COLLAB</h2>
        </div>
        <button
          class="close-btn"
          onclick={() => (collab.modalOpen = false)}
          aria-label="Close"
        >
          <Icons name="close" size={14} />
        </button>
      </div>

      {#if collab.error}
        <div class="err-bar">{collab.error}</div>
      {/if}

      <!-- Ephemeral Display Name & Color (no auth / no email) -->
      <div class="field-block">
        <span class="group-label">YOUR IDENTITY</span>
        <div class="id-row">
          <input
            class="text-input"
            type="text"
            maxlength="24"
            placeholder="Display name"
            value={collab.localName}
            oninput={(e) => collab.setLocalName((e.target as HTMLInputElement).value)}
          />
          <div class="swatch-row">
            {#each collab.peerColors as color}
              <button
                class="swatch"
                class:active={collab.localColor === color}
                style:background={color}
                onclick={() => (collab.localColor = color)}
                aria-label={`Color ${color}`}
              ></button>
            {/each}
          </div>
        </div>
      </div>

      {#if !collab.connected}
        {#if collab.pendingInvite}
          <!-- Direct join prompt when opening ?room=...#key=... -->
          <div class="invite-banner">
            <span class="mono inv-tag">ROOM {collab.pendingInvite.roomId}</span>
            <p class="inv-desc">You've been invited to collaborate live. E2E encrypted via link fragment.</p>
            <button
              class="btn primary full"
              disabled={collab.connecting}
              onclick={() =>
                collab.pendingInvite &&
                void collab.joinSession(collab.pendingInvite.roomId, collab.pendingInvite.key)}
            >
              {collab.connecting ? 'CONNECTING...' : 'JOIN SESSION'}
            </button>
          </div>
        {:else}
          <div class="action-grid">
            <button
              class="btn primary"
              disabled={collab.connecting}
              onclick={() => void collab.hostSession()}
            >
              {collab.connecting ? 'STARTING...' : 'CREATE ROOM LINK'}
            </button>
          </div>

          <div class="field-block">
            <span class="group-label">JOIN WITH LINK</span>
            <div class="join-row">
              <input
                class="text-input mono"
                type="text"
                placeholder="Paste ?room=...#key=... link"
                bind:value={inviteInput}
                onkeydown={(e) => {
                  if (e.key === 'Enter') void collab.joinFromInviteInput(inviteInput);
                }}
              />
              <button
                class="btn"
                disabled={!inviteInput.trim() || collab.connecting}
                onclick={() => void collab.joinFromInviteInput(inviteInput)}
              >
                Join
              </button>
            </div>
          </div>
        {/if}
      {:else}
        <!-- Active Session -->
        <div class="field-block">
          <div class="label-split">
            <span class="group-label">SHARE LINK</span>
            <span class="mono e2e-tag">AES-GCM</span>
          </div>
          <div class="join-row">
            <input
              class="text-input mono"
              type="text"
              readonly
              value={collab.shareUrl}
              onclick={(e) => (e.target as HTMLInputElement).select()}
            />
            <button class="btn primary" onclick={copyLink}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        {#if collab.syncingAudioCount > 0}
          <div class="sync-note mono">
            Syncing {collab.syncingAudioCount} audio clip{collab.syncingAudioCount === 1 ? '' : 's'}...
          </div>
        {/if}

        <div class="field-block">
          <span class="group-label">
            COLLABORATORS ({collab.peers.length + 1})
          </span>
          <div class="peer-list">
            <div class="peer-row">
              <span class="peer-dot" style:background={collab.localColor}></span>
              <span class="peer-name">{collab.localName || 'You'}</span>
              <span class="peer-badge mono">{collab.isHost ? 'HOST' : 'YOU'}</span>
            </div>
            {#each collab.peers as peer (peer.peerId)}
              <div class="peer-row">
                <span class="peer-dot" style:background={peer.color}></span>
                <span class="peer-name">{peer.name}</span>
                {#if peer.isHost}
                  <span class="peer-badge mono">HOST</span>
                {/if}
              </div>
            {/each}
          </div>
        </div>

        <div class="toggle-list">
          {#if !collab.isHost}
            <div class="toggle-row">
              <span>Follow Host Playback</span>
              <button
                class="switch"
                class:on={collab.followHost}
                onclick={() => (collab.followHost = !collab.followHost)}
                aria-label="Follow Host Playback"
              >
                <span class="knob"></span>
              </button>
            </div>
          {/if}

          {#if collab.isHost}
            <div class="toggle-row">
              <span>Lock Room (Read-Only)</span>
              <button
                class="switch"
                class:on={collab.roomLocked}
                onclick={() => collab.toggleLock()}
                aria-label="Lock Room"
              >
                <span class="knob"></span>
              </button>
            </div>
          {/if}
        </div>

        <div class="footer-row">
          <button
            class="btn"
            onclick={() => {
              collab.openChat();
              collab.modalOpen = false;
            }}
          >
            Room Chat
          </button>
          {#if collab.isHost}
            <button class="btn" onclick={() => void collab.regenerateLink()}>
              New Link
            </button>
          {/if}
          <button class="btn danger" onclick={() => collab.leaveSession()}>
            {collab.isHost ? 'End Session' : 'Leave'}
          </button>
        </div>
      {/if}

      <!-- Collapsible Relay URL config -->
      <button
        class="relay-toggle mono"
        onclick={() => (showRelayConfig = !showRelayConfig)}
      >
        Relay: {collab.relayUrl} {showRelayConfig ? '▲' : '▼'}
      </button>

      {#if showRelayConfig}
        <div class="relay-box">
          <input
            class="text-input mono"
            type="text"
            placeholder="ws://localhost:3001"
            value={collab.relayUrl}
            oninput={(e) => collab.setRelayUrl((e.target as HTMLInputElement).value)}
          />
          <span class="relay-hint">Run locally with: <code>node server/relay.mjs</code></span>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .collab-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.35);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 500;
    padding: 16px;
  }

  .collab-card {
    width: min(410px, 100%);
    background: var(--bg-elevated);
    border-radius: 6px;
    padding: 16px;
    box-shadow: var(--shadow-popover);
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .collab-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .head-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--text-muted);
    opacity: 0.5;
  }

  .status-dot.busy {
    background: var(--accent-amber);
    opacity: 1;
  }

  .status-dot.live {
    background: var(--accent-green);
    opacity: 1;
  }

  .close-btn {
    width: 26px;
    height: 26px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-muted);
  }

  .close-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .err-bar {
    background: var(--accent-red-soft);
    color: var(--accent-red);
    font-size: 11.5px;
    padding: 7px 10px;
    border-radius: 6px;
  }

  .field-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .label-split {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .e2e-tag {
    font-size: 9.5px;
    font-weight: 600;
    color: var(--accent-green);
    background: var(--accent-green-soft);
    padding: 2px 6px;
    border-radius: 6px;
  }

  .id-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .join-row {
    display: flex;
    gap: 6px;
  }

  .text-input {
    flex: 1;
    min-width: 0;
    height: 32px;
    padding: 0 10px;
    background: var(--bg-input);
    border-radius: 6px;
    font-size: 12px;
    color: var(--text-primary);
  }

  .swatch-row {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .swatch {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    opacity: 0.65;
  }

  .swatch.active {
    opacity: 1;
    transform: scale(1.18);
    box-shadow: 0 0 0 2px var(--bg-elevated), 0 0 0 3.5px var(--text-primary);
  }

  .invite-banner {
    background: var(--bg-input);
    border-radius: 6px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .inv-tag {
    font-size: 11px;
    font-weight: 600;
    color: var(--text-primary);
  }

  .inv-desc {
    font-size: 11.5px;
    color: var(--text-secondary);
    line-height: 1.4;
  }

  .action-grid {
    display: flex;
    gap: 8px;
  }

  .btn {
    height: 32px;
    padding: 0 12px;
    border-radius: 6px;
    background: var(--bg-input);
    color: var(--text-primary);
    font-size: 11.5px;
    font-weight: 600;
    white-space: nowrap;
  }

  .btn:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .btn.primary {
    background: var(--text-primary);
    color: var(--text-inverse);
    flex: 1;
  }

  .btn.primary:hover:not(:disabled) {
    opacity: 0.9;
  }

  .btn.full {
    width: 100%;
  }

  .btn.danger {
    background: var(--accent-red-soft);
    color: var(--accent-red);
  }

  .sync-note {
    font-size: 11px;
    color: var(--text-secondary);
    background: var(--bg-input);
    padding: 6px 10px;
    border-radius: 6px;
  }

  .peer-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .peer-row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 8px;
    border-radius: 6px;
    background: var(--bg-input);
  }

  .peer-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .peer-name {
    flex: 1;
    font-size: 12px;
    font-weight: 500;
  }

  .peer-badge {
    font-size: 9.5px;
    font-weight: 600;
    color: var(--text-muted);
  }

  .toggle-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .toggle-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    padding: 4px 2px;
  }

  .switch {
    width: 34px;
    height: 19px;
    border-radius: 999px;
    background: var(--bg-active);
    position: relative;
    padding: 2px;
  }

  .switch.on {
    background: var(--text-primary);
  }

  .switch .knob {
    display: block;
    width: 15px;
    height: 15px;
    border-radius: 50%;
    background: var(--bg-elevated);
  }

  .switch.on .knob {
    transform: translateX(15px);
  }

  .footer-row {
    display: flex;
    justify-content: flex-end;
    gap: 6px;
  }

  .relay-toggle {
    align-self: flex-start;
    font-size: 10px;
    color: var(--text-muted);
    padding: 2px 4px;
    border-radius: 6px;
  }

  .relay-toggle:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .relay-box {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .relay-hint {
    font-size: 10.5px;
    color: var(--text-muted);
  }

  .relay-hint code {
    font-family: var(--font-mono);
    background: var(--bg-input);
    padding: 1px 5px;
    border-radius: 4px;
  }
</style>
