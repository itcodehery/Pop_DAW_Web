<script lang="ts">
  import { onMount } from 'svelte';
  import { collab } from '../state/collab.svelte';
  import { project } from '../state/project.svelte';
  import { boostAccent } from '../utils/color';
  import type { ChatMessage, ChatReference } from '../collab/CollabClient';
  import Icons from './Icons.svelte';

  let sidebarRefMenu = $state<{ x: number; y: number; ref: ChatReference } | null>(null);

  onMount(() => {
    const onGlobalCtx = (e: MouseEvent) => {
      if (!collab.connected) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Only intercept elements inside sidebars / mixer / instruments / FX / sounds
      const host = target.closest<HTMLElement>('[data-chat-ref], .sidepanel, .mixer-wrap');
      if (!host) return;
      // Don't hijack timeline canvas or track headers (they have their own rich menus)
      if (target.closest('.timeline-wrap, .track-headers')) return;

      const explicit = target.closest<HTMLElement>('[data-chat-ref]');
      let ref: ChatReference | null = null;

      if (explicit?.dataset.chatRef) {
        try {
          ref = JSON.parse(explicit.dataset.chatRef) as ChatReference;
        } catch {
          // ignore
        }
      }

      if (!ref) {
        // Smart auto-detection of whatever sidebar card/section/control was right-clicked
        const activeTrack = project.tracks.find((t) => t.id === project.selectedTrackId);
        const card = target.closest<HTMLElement>(
          '.fx-card, .sample-row, .card, .group, .strip, .toggle-card, .field-group',
        );
        const heading =
          card?.querySelector('.fx-name, .s-name, .card-head, .group-label, .strip-name, .label')?.textContent?.trim() ||
          target.closest('button')?.textContent?.trim() ||
          project.sidebarTab.toUpperCase();

        const tab = project.sidebarTab;
        const kind: ChatReference['kind'] =
          tab === 'fx'
            ? 'fx'
            : tab === 'instruments'
              ? 'instrument'
              : tab === 'sounds'
                ? 'sample'
                : 'setting';

        ref = {
          kind,
          label: heading.slice(0, 32),
          sublabel: activeTrack ? activeTrack.name : tab.toUpperCase(),
          color: activeTrack ? boostAccent(activeTrack.color) : '#5c8dff',
          trackId: activeTrack?.id,
          sidebarTab: tab,
        };
      }

      e.preventDefault();
      sidebarRefMenu = {
        x: Math.min(e.clientX, window.innerWidth - 210),
        y: Math.min(e.clientY, window.innerHeight - 60),
        ref,
      };
    };

    const closeRefMenu = () => {
      if (sidebarRefMenu) sidebarRefMenu = null;
    };

    window.addEventListener('contextmenu', onGlobalCtx);
    window.addEventListener('pointerdown', closeRefMenu);
    return () => {
      window.removeEventListener('contextmenu', onGlobalCtx);
      window.removeEventListener('pointerdown', closeRefMenu);
    };
  });

  let draft = $state('');
  let pickerMode = $state<'none' | 'emoji' | 'gif'>('none');
  let emojiTab = $state<'studio' | 'react' | 'vibes'>('studio');
  let gifQuery = $state('');
  let gifLoading = $state(false);
  let gifResults = $state<{ id: string; url: string; preview: string; title: string }[]>([]);
  let gifSearchTimer: number | null = null;
  let scrollEl = $state<HTMLDivElement | null>(null);
  let inputEl = $state<HTMLTextAreaElement | null>(null);

  const QUICK_REACTIONS = ['🔥', '🎹', '🎧', '👏', '❤️'];

  const EMOJI_SETS: Record<'studio' | 'react' | 'vibes', string[]> = {
    studio: [
      '🎹', '🎸', '🥁', '🎷', '🎺', '🎻', '🎤', '🎧',
      '🎛️', '🎚️', '🔊', '🎵', '🎶', '🎼', '📻', '💿',
      '⚡', '🔥', '✨', '💥', '🚀', '💎', '🪩', '🎙️',
    ],
    react: [
      '😂', '🤣', '😍', '🤩', '🤯', '😎', '🥹', '😤',
      '🙌', '👏', '🫶', '🤝', '👍', '👌', '🤙', '🫡',
      '💯', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤',
    ],
    vibes: [
      '🌙', '⭐', '🌊', '🌴', '🌆', '🌃', '☁️', '🌈',
      '☕', '🍵', '🍕', '🎉', '🎊', '🦋', '🛸', '🧠',
      '👀', '💀', '😭', '🫠', '🤫', '🎯', '🏆', '✅',
    ],
  };

  // Curated studio/music reaction GIFs (instant, works without API key)
  const CURATED_GIFS: { id: string; title: string; url: string; preview: string }[] = [
    {
      id: 'vibing-cat',
      title: 'Vibing Cat',
      url: 'https://media.giphy.com/media/GeimqsH0TLDt4tScGw/giphy.gif',
      preview: 'https://media.giphy.com/media/GeimqsH0TLDt4tScGw/200w.gif',
    },
    {
      id: 'fire-beat',
      title: 'Fire Beat',
      url: 'https://media.giphy.com/media/nrXif9YExO9EI/giphy.gif',
      preview: 'https://media.giphy.com/media/nrXif9YExO9EI/200w.gif',
    },
    {
      id: 'headphones',
      title: 'Headphones Vibe',
      url: 'https://media.giphy.com/media/blSTtZehjAZ8I/giphy.gif',
      preview: 'https://media.giphy.com/media/blSTtZehjAZ8I/200w.gif',
    },
    {
      id: 'synth-jam',
      title: 'Synth Jam',
      url: 'https://media.giphy.com/media/3o7qDEq2bMbcbPRQ2c/giphy.gif',
      preview: 'https://media.giphy.com/media/3o7qDEq2bMbcbPRQ2c/200w.gif',
    },
    {
      id: 'mind-blown',
      title: 'Mind Blown',
      url: 'https://media.giphy.com/media/26ufdipQqU2lhNA4g/giphy.gif',
      preview: 'https://media.giphy.com/media/26ufdipQqU2lhNA4g/200w.gif',
    },
    {
      id: 'chef-kiss',
      title: 'Chef Kiss',
      url: 'https://media.giphy.com/media/3o7aCWJavAgtBzLWrS/giphy.gif',
      preview: 'https://media.giphy.com/media/3o7aCWJavAgtBzLWrS/200w.gif',
    },
    {
      id: 'drums-solo',
      title: 'Drum Groove',
      url: 'https://media.giphy.com/media/4Lyd8tJk410iI/giphy.gif',
      preview: 'https://media.giphy.com/media/4Lyd8tJk410iI/200w.gif',
    },
    {
      id: 'applause',
      title: 'Applause',
      url: 'https://media.giphy.com/media/l3q2XhfQ8oCkm1Ts4/giphy.gif',
      preview: 'https://media.giphy.com/media/l3q2XhfQ8oCkm1Ts4/200w.gif',
    },
  ];

  function isLightHex(hex: string): boolean {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return false;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.56;
  }

  function isEmojiOnly(text: string | undefined): boolean {
    if (!text) return false;
    const stripped = text.replace(/\s+/g, '');
    if (stripped.length === 0 || stripped.length > 12) return false;
    return /^(?:\p{Extended_Pictographic}|\uFE0F|\u200D)+$/u.test(stripped);
  }

  function formatTime(ts: number): string {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  // Deterministic decorative waveform heights per message clip
  function clipWaveHeights(id: string): number[] {
    let h = 2166136261;
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const bars: number[] = [];
    for (let i = 0; i < 22; i++) {
      h = Math.imul(h ^ (i * 31), 16777619);
      const v = ((h >>> 0) % 100) / 100;
      bars.push(Math.round(4 + v * 14));
    }
    return bars;
  }

  function sendText() {
    if (!draft.trim() && collab.pendingChatRefs.length === 0) return;
    collab.sendChatText(draft);
    draft = '';
    pickerMode = 'none';
    queueMicrotask(() => inputEl?.focus());
  }

  function insertEmoji(em: string) {
    draft += em;
    queueMicrotask(() => inputEl?.focus());
  }

  async function searchGifs() {
    const q = gifQuery.trim();
    if (!q) {
      gifResults = CURATED_GIFS;
      return;
    }
    gifLoading = true;
    try {
      const res = await fetch(
        `${collab.relayHttpUrl}/gif-search?q=${encodeURIComponent(q)}`,
      );
      if (!res.ok) throw new Error('Relay gif-search unavailable');
      const json = (await res.json()) as {
        results?: { id: string; title: string; url: string; preview: string }[];
      };
      const mapped = (json.results ?? []).filter((x) => x.url);
      if (mapped.length > 0) {
        gifResults = mapped;
      } else {
        const lower = q.toLowerCase();
        const matched = CURATED_GIFS.filter((g) => g.title.toLowerCase().includes(lower));
        gifResults = matched.length > 0 ? matched : CURATED_GIFS;
      }
    } catch {
      const lower = q.toLowerCase();
      const matched = CURATED_GIFS.filter((g) => g.title.toLowerCase().includes(lower));
      gifResults = matched.length > 0 ? matched : CURATED_GIFS;
    } finally {
      gifLoading = false;
    }
  }

  function scheduleGifSearch() {
    if (gifSearchTimer !== null) clearTimeout(gifSearchTimer);
    gifSearchTimer = window.setTimeout(() => {
      gifSearchTimer = null;
      void searchGifs();
    }, 320);
  }

  function openGifPicker() {
    if (pickerMode === 'gif') {
      pickerMode = 'none';
      return;
    }
    pickerMode = 'gif';
    if (gifResults.length === 0) gifResults = CURATED_GIFS;
  }

  function jumpToMessageBar(msg: ChatMessage) {
    if (typeof msg.positionSeconds === 'number') {
      project.seek(msg.positionSeconds);
      project.showToast(`Jumped to Bar ${msg.barBeat ?? ''}`);
    }
  }

  // Auto-scroll to latest message
  $effect(() => {
    const len = collab.chatMessages.length;
    if (len > 0 && scrollEl) {
      queueMicrotask(() => {
        if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
      });
    }
  });
</script>

{#if collab.connected && collab.chatOpen}
  <aside class="chat-sidebar" aria-label="Multiplayer Room Chat">
    <header class="chat-head">
      <div class="head-left">
        <span class="live-dot"></span>
        <h2 class="panel-title">ROOM CHAT</h2>
        <span class="peer-pill mono">{collab.peers.length + 1}</span>
      </div>
      <button
        class="icon-btn"
        onclick={() => (collab.chatOpen = false)}
        title="Close Chat"
        aria-label="Close Chat"
      >
        <Icons name="close" size={14} />
      </button>
    </header>

    <div class="chat-scroll" bind:this={scrollEl}>
      {#if collab.chatMessages.length === 0}
        <div class="empty-chat">
          <div class="empty-clip-preview">
            <span class="empty-bars" aria-hidden="true">
              <i></i><i></i><i></i><i></i><i></i>
            </span>
            <span>No messages yet</span>
          </div>
          <p class="empty-hint">
            Messages appear as timeline clips. Send text, emojis, or GIFs — encrypted end-to-end.
          </p>
        </div>
      {:else}
        {#each collab.chatMessages as msg, idx (msg.id)}
          {@const prev = idx > 0 ? collab.chatMessages[idx - 1] : null}
          {@const grouped = Boolean(
            prev &&
              prev.peerId === msg.peerId &&
              msg.timestamp - prev.timestamp < 3 * 60 * 1000,
          )}
          {@const accent = boostAccent(msg.color)}
          {@const darkInk = isLightHex(accent)}
          {@const isMine = msg.peerId === collab.localPeerId}
          {@const bigEmoji = msg.kind === 'text' && isEmojiOnly(msg.text)}
          <div class="clip-msg-row" class:mine={isMine} class:grouped>
            <div
              class="clip-bubble"
              class:dark-ink={darkInk}
              class:gif-bubble={msg.kind === 'gif'}
              class:emoji-bubble={bigEmoji}
              class:grouped
              style:--clip-accent={accent}
            >
              <!-- Decorative hover waveform (matches timeline clips!) -->
              {#if msg.kind === 'text' && !bigEmoji}
                <div class="clip-wave-bg" aria-hidden="true">
                  {#each clipWaveHeights(msg.id) as bh}
                    <span class="w-bar" style:height={`${bh}px`}></span>
                  {/each}
                </div>
              {/if}

              <!-- Clip top header bar (shown only on first message of a consecutive group) -->
              {#if !grouped}
                <div class="clip-top">
                  <div class="clip-actor-wrap">
                    <span class="clip-badge" aria-hidden="true">
                      {#if msg.kind === 'gif'}
                        <span class="midi-glyph"><i></i><i></i><i></i></span>
                      {:else}
                        <span class="wave-glyph"><i></i><i></i><i></i><i></i></span>
                      {/if}
                    </span>
                    <span class="clip-actor">{msg.actor}</span>
                  </div>

                  <div class="clip-meta-right">
                    {#if msg.barBeat}
                      <button
                        class="bar-tag mono"
                        onclick={() => jumpToMessageBar(msg)}
                        title="Jump playhead to this bar"
                      >
                        {msg.barBeat}
                      </button>
                    {/if}
                    <span class="clip-time mono">{formatTime(msg.timestamp)}</span>
                  </div>
                </div>
              {/if}

              <!-- Attached music references (clickable to jump straight to clip/track/bar/FX/sidebar) -->
              {#if msg.refs && msg.refs.length > 0}
                <div class="msg-refs">
                  {#each msg.refs as ref}
                    <button
                      class="ref-chip"
                      onclick={() => collab.navigateToRef(ref)}
                      title={`Jump to ${ref.label}`}
                    >
                      <span
                        class="ref-dot"
                        style:background={ref.color ?? 'currentColor'}
                      ></span>
                      <span class="ref-kind mono">{ref.kind === 'audioClip' ? 'AUD' : ref.kind === 'midiClip' ? 'MIDI' : ref.kind.toUpperCase()}</span>
                      <span class="ref-label">{ref.label}</span>
                      {#if ref.sublabel}
                        <span class="ref-sub">{ref.sublabel}</span>
                      {/if}
                    </button>
                  {/each}
                </div>
              {/if}

              <!-- Clip content -->
              {#if msg.kind === 'gif' && msg.gifUrl}
                <div class="gif-frame">
                  <img src={msg.gifUrl} alt={msg.gifTitle || 'GIF'} loading="lazy" />
                  <span class="gif-loop-tag mono">↻ GIF</span>
                </div>
              {:else if msg.text}
                <div class="clip-text" class:big-emoji={bigEmoji}>
                  {msg.text}
                </div>
              {/if}

              <!-- Subtle right loop-tail cap (signature PopDAW clip detail) -->
              <span class="clip-tail" aria-hidden="true"></span>
            </div>

            <!-- Hover quick-reaction bar + Unsend for own messages -->
            <div class="quick-reacts" class:mine={isMine}>
              {#each QUICK_REACTIONS as em}
                <button
                  class="qr-btn"
                  onclick={() => collab.toggleChatReaction(msg.id, em)}
                  title={`React ${em}`}
                >
                  {em}
                </button>
              {/each}
              {#if isMine}
                <span class="qr-sep"></span>
                <button
                  class="qr-btn unsend-btn"
                  onclick={() => collab.unsendChatMessage(msg.id)}
                  title="Unsend message"
                  aria-label="Unsend message"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                  </svg>
                </button>
              {/if}
            </div>

            <!-- Active reaction pills -->
            {#if msg.reactions && Object.keys(msg.reactions).length > 0}
              <div class="react-pills" class:mine={isMine}>
                {#each Object.entries(msg.reactions) as [em, peerIds]}
                  <button
                    class="react-pill mono"
                    class:reacted={peerIds.includes(collab.localPeerId)}
                    onclick={() => collab.toggleChatReaction(msg.id, em)}
                  >
                    <span>{em}</span>
                    <span>{peerIds.length}</span>
                  </button>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      {/if}
    </div>

    <!-- Emoji / GIF Popover Tray -->
    {#if pickerMode === 'emoji'}
      <div class="tray">
        <div class="tray-tabs">
          {#each [
            { id: 'studio', label: 'STUDIO' },
            { id: 'react', label: 'REACT' },
            { id: 'vibes', label: 'VIBES' },
          ] as t}
            <button
              class="tray-tab"
              class:active={emojiTab === t.id}
              onclick={() => (emojiTab = t.id as 'studio' | 'react' | 'vibes')}
            >
              {t.label}
            </button>
          {/each}
        </div>
        <div class="emoji-grid">
          {#each EMOJI_SETS[emojiTab] as em}
            <button
              class="emoji-btn"
              onclick={() => insertEmoji(em)}
              ondblclick={() => {
                collab.sendChatText(em);
                pickerMode = 'none';
              }}
              title="Click to insert, double-click to send"
            >
              {em}
            </button>
          {/each}
        </div>
      </div>
    {:else if pickerMode === 'gif'}
      <div class="tray gif-tray">
        <div class="gif-search-row">
          <input
            class="tray-input"
            type="text"
            placeholder="Search GIFs…"
            bind:value={gifQuery}
            oninput={scheduleGifSearch}
            onkeydown={(e) => {
              if (e.key === 'Enter') void searchGifs();
            }}
          />
          <button class="tray-go" onclick={() => void searchGifs()}>
            {gifLoading ? '…' : 'GO'}
          </button>
        </div>

        <div class="gif-grid">
          {#each gifResults as g (g.id)}
            <button
              class="gif-tile"
              onclick={() => {
                collab.sendChatGif(g.url, g.title);
                pickerMode = 'none';
              }}
              title={g.title}
            >
              <img src={g.preview} alt={g.title} loading="lazy" />
            </button>
          {/each}
        </div>
      </div>
    {/if}

    <!-- Pending music references attached via Right-Click -> Reference in Chat -->
    {#if collab.pendingChatRefs.length > 0}
      <div class="pending-refs">
        {#each collab.pendingChatRefs as ref, i}
          <div class="pending-ref-chip">
            <span class="ref-dot" style:background={ref.color ?? 'var(--accent-blue)'}></span>
            <span class="p-ref-text">{ref.label}</span>
            <button
              class="p-ref-x"
              onclick={() => collab.removeChatRef(i)}
              aria-label="Remove reference"
            >
              ×
            </button>
          </div>
        {/each}
      </div>
    {/if}

    <!-- Composer -->
    <div class="composer">
      <div class="composer-tools">
        <button
          class="c-tool"
          class:active={pickerMode === 'emoji'}
          onclick={() => (pickerMode = pickerMode === 'emoji' ? 'none' : 'emoji')}
          title="Emojis"
        >
          ☺
        </button>
        <button
          class="c-tool mono"
          class:active={pickerMode === 'gif'}
          onclick={openGifPicker}
          title="GIFs"
        >
          GIF
        </button>
      </div>

      <textarea
        bind:this={inputEl}
        class="chat-input"
        rows="1"
        placeholder="Drop a note clip…"
        bind:value={draft}
        onkeydown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendText();
          }
        }}
      ></textarea>

      <button
        class="send-btn"
        disabled={!draft.trim() && collab.pendingChatRefs.length === 0}
        onclick={sendText}
        title="Send (Enter)"
        aria-label="Send message"
      >
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
          <path d="M2 8L14 2L10.5 14L8 9.2L2 8Z" fill="currentColor" />
        </svg>
      </button>
    </div>
  </aside>
{/if}

{#if sidebarRefMenu}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="ref-ctx-menu"
    style:left={`${sidebarRefMenu.x}px`}
    style:top={`${sidebarRefMenu.y}px`}
    onpointerdown={(e) => e.stopPropagation()}
  >
    <button
      class="ref-ctx-item"
      onclick={() => {
        if (sidebarRefMenu) collab.addChatRef(sidebarRefMenu.ref);
        sidebarRefMenu = null;
      }}
    >
      <span>Reference "{sidebarRefMenu.ref.label}" in Chat</span>
    </button>
  </div>
{/if}

<style>
  .chat-sidebar {
    width: 292px;
    background: var(--bg-panel);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    overflow: hidden;
    padding-bottom: 68px;
  }

  .chat-head {
    height: 46px;
    padding: 0 12px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-shrink: 0;
    background: var(--bg-surface);
  }

  .head-left {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  .live-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent-green);
    box-shadow: 0 0 8px var(--accent-green);
  }

  .peer-pill {
    font-size: 10px;
    font-weight: 700;
    color: var(--accent-green);
    background: var(--accent-green-soft);
    padding: 1px 6px;
    border-radius: 6px;
  }

  .icon-btn {
    width: 26px;
    height: 26px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--text-muted);
  }

  .icon-btn:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .chat-scroll {
    flex: 1;
    overflow-y: auto;
    padding: 12px 10px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .empty-chat {
    margin: auto 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    text-align: center;
  }

  .empty-clip-preview {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 14px;
    border-radius: 6px;
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 12px;
    font-weight: 600;
  }

  .empty-bars {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 14px;
  }

  .empty-bars i {
    display: block;
    width: 2px;
    border-radius: 1px;
    background: var(--text-muted);
  }

  .empty-bars i:nth-child(1) { height: 5px; }
  .empty-bars i:nth-child(2) { height: 11px; }
  .empty-bars i:nth-child(3) { height: 14px; }
  .empty-bars i:nth-child(4) { height: 8px; }
  .empty-bars i:nth-child(5) { height: 4px; }

  .empty-hint {
    font-size: 11.5px;
    color: var(--text-muted);
    line-height: 1.45;
  }

  /* ───── Timeline-Clip-Inspired Chat Messages ───── */
  .clip-msg-row {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
  }

  .clip-msg-row.mine {
    align-items: flex-end;
  }

  .clip-msg-row.grouped {
    margin-top: -7px;
  }

  .clip-bubble.grouped {
    border-top-left-radius: 3px;
    border-top-right-radius: 3px;
    padding-top: 6px;
  }

  .qr-sep {
    width: 1px;
    height: 14px;
    background: var(--bg-active);
    margin: 0 2px;
    align-self: center;
  }

  .unsend-btn {
    color: var(--accent-red);
  }

  .unsend-btn:hover {
    background: var(--accent-red-soft) !important;
  }

  .clip-bubble {
    position: relative;
    width: 92%;
    border-radius: 6px;
    background: var(--clip-accent);
    color: #ffffff;
    padding: 7px 14px 8px 9px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 5px;
    transition: transform 0.14s ease;
  }

  .clip-bubble.dark-ink {
    color: #141416;
  }

  .clip-bubble.emoji-bubble {
    width: auto;
    min-width: 118px;
    max-width: 85%;
  }

  .clip-bubble.gif-bubble {
    padding: 6px 6px 6px 6px;
  }

  /* Signature subtle extended-loop tail cap on right edge */
  .clip-tail {
    position: absolute;
    right: 0;
    top: 0;
    bottom: 0;
    width: 5px;
    background: rgba(0, 0, 0, 0.18);
  }

  .clip-bubble.dark-ink .clip-tail {
    background: rgba(20, 20, 22, 0.12);
  }

  /* Hover waveform background echoing timeline audio clips */
  .clip-wave-bg {
    position: absolute;
    inset: 0 8px 0 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.18s ease;
  }

  .clip-bubble:hover .clip-wave-bg {
    opacity: 0.14;
  }

  .w-bar {
    width: 2px;
    border-radius: 1px;
    background: currentColor;
  }

  .clip-top {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .clip-actor-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .clip-badge {
    width: 17px;
    height: 17px;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.24);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .clip-bubble.dark-ink .clip-badge {
    background: rgba(20, 20, 22, 0.12);
  }

  .wave-glyph {
    display: inline-flex;
    align-items: center;
    gap: 1.5px;
    height: 10px;
  }

  .wave-glyph i {
    display: block;
    width: 1.5px;
    background: currentColor;
    border-radius: 1px;
  }

  .wave-glyph i:nth-child(1) { height: 4px; }
  .wave-glyph i:nth-child(2) { height: 9px; }
  .wave-glyph i:nth-child(3) { height: 6px; }
  .wave-glyph i:nth-child(4) { height: 3px; }

  .midi-glyph {
    display: flex;
    flex-direction: column;
    gap: 1.5px;
    width: 10px;
  }

  .midi-glyph i {
    display: block;
    height: 2px;
    background: currentColor;
    border-radius: 1px;
  }

  .midi-glyph i:nth-child(1) { width: 5px; }
  .midi-glyph i:nth-child(2) { width: 6px; margin-left: 4px; }
  .midi-glyph i:nth-child(3) { width: 7px; margin-left: 1px; }

  .clip-actor {
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .clip-meta-right {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .bar-tag {
    font-size: 9px;
    font-weight: 700;
    padding: 1px 4px;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.22);
    color: inherit;
    opacity: 0.88;
  }

  .clip-bubble.dark-ink .bar-tag {
    background: rgba(20, 20, 22, 0.12);
  }

  .bar-tag:hover {
    opacity: 1;
    filter: brightness(1.08);
  }

  .clip-time {
    font-size: 9px;
    opacity: 0.72;
  }

  .clip-text {
    position: relative;
    z-index: 1;
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1.38;
    word-break: break-word;
    white-space: pre-wrap;
    user-select: text;
  }

  .clip-text.big-emoji {
    font-size: 28px;
    line-height: 1.15;
    padding: 2px 0;
  }

  .gif-frame {
    position: relative;
    z-index: 1;
    border-radius: 4px;
    overflow: hidden;
    background: rgba(0, 0, 0, 0.22);
  }

  .gif-frame img {
    display: block;
    width: 100%;
    max-height: 168px;
    object-fit: cover;
  }

  .gif-loop-tag {
    position: absolute;
    right: 5px;
    bottom: 5px;
    font-size: 9px;
    font-weight: 700;
    padding: 1px 5px;
    border-radius: 4px;
    background: rgba(14, 14, 18, 0.72);
    color: #ffffff;
  }

  .quick-reacts {
    position: absolute;
    top: -13px;
    right: 6px;
    z-index: 15;
    display: flex;
    gap: 2px;
    padding: 2px 4px;
    border-radius: 6px;
    background: var(--bg-elevated);
    box-shadow: var(--shadow-soft);
    opacity: 0;
    pointer-events: none;
    transform: translateY(3px);
    transition: opacity 0.14s ease, transform 0.14s ease;
  }

  .quick-reacts.mine {
    right: auto;
    left: 6px;
  }

  .clip-msg-row:hover {
    z-index: 10;
  }

  .clip-msg-row:hover .quick-reacts {
    opacity: 1;
    pointer-events: auto;
    transform: translateY(0);
  }

  .qr-btn {
    width: 22px;
    height: 22px;
    border-radius: 4px;
    font-size: 12px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .qr-btn:hover {
    background: var(--bg-hover);
    transform: scale(1.14);
  }

  .react-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .react-pills.mine {
    justify-content: flex-end;
  }

  .react-pill {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1.5px 6px;
    border-radius: 6px;
    background: var(--bg-input);
    font-size: 10px;
    color: var(--text-secondary);
  }

  .react-pill.reacted {
    background: var(--text-primary);
    color: var(--text-inverse);
    font-weight: 700;
  }

  /* ───── Emoji / GIF Tray ───── */
  .tray {
    margin: 0 8px 6px;
    padding: 8px;
    border-radius: 6px;
    background: var(--bg-elevated);
    box-shadow: var(--shadow-soft);
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex-shrink: 0;
  }

  .tray-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
  }

  .tray-tab {
    height: 24px;
    border-radius: 6px;
    background: var(--bg-input);
    color: var(--text-secondary);
    font-family: var(--font-display);
    font-size: 12px;
    letter-spacing: 0.06em;
  }

  .tray-tab.active {
    background: var(--text-primary);
    color: var(--text-inverse);
  }

  .emoji-grid {
    display: grid;
    grid-template-columns: repeat(8, 1fr);
    gap: 2px;
  }

  .emoji-btn {
    height: 28px;
    border-radius: 5px;
    font-size: 16px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .emoji-btn:hover {
    background: var(--bg-hover);
    transform: scale(1.14);
  }

  .gif-search-row {
    display: flex;
    gap: 5px;
  }

  .tray-input {
    flex: 1;
    min-width: 0;
    height: 28px;
    padding: 0 8px;
    border-radius: 6px;
    background: var(--bg-input);
    font-size: 11.5px;
    color: var(--text-primary);
  }

  .tray-go {
    height: 28px;
    padding: 0 9px;
    border-radius: 6px;
    background: var(--text-primary);
    color: var(--text-inverse);
    font-family: var(--font-display);
    font-size: 12px;
    letter-spacing: 0.06em;
  }

  .gif-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 5px;
    max-height: 172px;
    overflow-y: auto;
  }

  .gif-tile {
    border-radius: 5px;
    overflow: hidden;
    height: 68px;
    background: var(--bg-input);
  }

  .gif-tile img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .gif-tile:hover {
    transform: scale(1.03);
  }

  /* ───── Composer ───── */
  .composer {
    margin: 0 8px 8px;
    padding: 6px;
    border-radius: 6px;
    background: var(--bg-input);
    display: flex;
    align-items: flex-end;
    gap: 5px;
    flex-shrink: 0;
  }

  .composer-tools {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  .c-tool {
    height: 28px;
    padding: 0 6px;
    border-radius: 5px;
    font-size: 12px;
    font-weight: 700;
    color: var(--text-secondary);
  }

  .c-tool:hover,
  .c-tool.active {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .chat-input {
    flex: 1;
    min-width: 0;
    max-height: 76px;
    resize: none;
    background: transparent;
    border: none;
    outline: none;
    color: var(--text-primary);
    font-family: inherit;
    font-size: 12px;
    line-height: 1.4;
    padding: 5px 4px;
    user-select: text;
  }

  .send-btn {
    width: 28px;
    height: 28px;
    border-radius: 6px;
    background: var(--text-primary);
    color: var(--text-inverse);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .msg-refs {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .ref-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 7px;
    border-radius: 5px;
    background: rgba(14, 14, 18, 0.28);
    color: inherit;
    font-size: 10.5px;
    text-align: left;
    max-width: 100%;
  }

  .clip-bubble.dark-ink .ref-chip {
    background: rgba(20, 20, 22, 0.14);
  }

  .ref-chip:hover {
    background: rgba(14, 14, 18, 0.42);
  }

  .ref-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .ref-kind {
    font-size: 8.5px;
    font-weight: 700;
    opacity: 0.78;
    flex-shrink: 0;
  }

  .ref-label {
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .ref-sub {
    font-size: 9.5px;
    opacity: 0.7;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .pending-refs {
    margin: 0 8px 6px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    flex-shrink: 0;
  }

  .pending-ref-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 6px 3px 7px;
    border-radius: 5px;
    background: var(--bg-elevated);
    font-size: 11px;
    color: var(--text-primary);
    max-width: 100%;
  }

  .p-ref-text {
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 190px;
  }

  .p-ref-x {
    width: 16px;
    height: 16px;
    border-radius: 4px;
    font-size: 12px;
    color: var(--text-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .p-ref-x:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .ref-ctx-menu {
    position: fixed;
    min-width: 196px;
    background: var(--bg-elevated);
    border-radius: 6px;
    padding: 4px;
    box-shadow: var(--shadow-popover);
    z-index: 620;
  }

  .ref-ctx-item {
    width: 100%;
    padding: 7px 10px;
    border-radius: 5px;
    font-size: 12px;
    font-weight: 500;
    color: var(--text-primary);
    text-align: left;
  }

  .ref-ctx-item:hover {
    background: var(--bg-hover);
  }
</style>
