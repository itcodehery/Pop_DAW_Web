import { audioEngine } from '../audio/AudioEngine';
import { encodeWav } from '../audio/OfflineRenderer';
import {
  CollabClient,
  type ActivityEvent,
  type AudioChunkMessage,
  type ChatMessage,
  type ChatReactionPayload,
  type ChatReference,
  type PeerPresence,
} from '../collab/CollabClient';
import { playKlingSound } from '../collab/sound';
import {
  base64ToBytes,
  bytesToBase64,
  generateKeyString,
  generateRoomId,
} from '../collab/crypto';
import type { Track } from '../audio/types';
import { project } from './project.svelte';

const PEER_COLORS = [
  '#2f66f3',
  '#2d8a68',
  '#e08e36',
  '#d94848',
  '#6c5ce7',
  '#2b9eb3',
  '#d6336c',
];

const CHUNK_BYTES = 48 * 1024; // 48 KB raw bytes per encrypted chunk

interface CollabSnapshot {
  name: string;
  bpm: number;
  timeSigNumerator: number;
  timeSigDenominator: number;
  isLooping: boolean;
  loopStart: number;
  loopEnd: number;
  masterVolumeDb: number;
  scaleRoot: number;
  scaleId: string;
  scaleHighlightEnabled: boolean;
  tracks: Track[];
  updatedAt: number;
  updatedBy: string;
  lastActivity?: ActivityEvent;
}

function defaultRelayUrl(): string {
  if (typeof window === 'undefined') return 'ws://localhost:3001';
  const saved = localStorage.getItem('popdaw-relay-url');
  if (saved) return saved;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.hostname || 'localhost';
  return `${proto}//${host}:3001`;
}

function savedName(): string {
  if (typeof localStorage === 'undefined') return '';
  return localStorage.getItem('popdaw-collab-name') ?? '';
}

function randomColor(): string {
  return PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)];
}

class CollabStore {
  modalOpen = $state(false);
  connected = $state(false);
  connecting = $state(false);
  error = $state<string | null>(null);

  relayUrl = $state(defaultRelayUrl());
  roomId = $state<string | null>(null);
  roomKey = $state<string | null>(null);
  shareUrl = $state('');
  isHost = $state(false);
  roomLocked = $state(false);
  followHost = $state(false);

  localName = $state(savedName() || 'Guest');
  localColor = $state(randomColor());
  peers = $state<PeerPresence[]>([]);
  activityFeed = $state<ActivityEvent[]>([]);
  feedMinimized = $state(false);
  chatOpen = $state(false);
  chatMessages = $state<ChatMessage[]>([]);
  unreadChatCount = $state(0);
  unreadByPeer = $state<Record<string, number>>({});
  pendingChatRefs = $state<ChatReference[]>([]);
  syncingAudioCount = $state(0);

  // Pending invite detected from URL (?room=...#key=...)
  pendingInvite = $state<{ roomId: string; key: string } | null>(null);

  private client: CollabClient;
  private applyingRemote = false;
  private lastBroadcastSig = '';
  private lastSnapshotObj: CollabSnapshot | null = null;
  private lastActionLogAt = 0;
  private syncTimer: number | null = null;
  private presenceTimer: number | null = null;
  private localCursorX: number | null = null;
  private localCursorY: number | null = null;
  private lastPresenceSent = 0;

  private incomingAudio = new Map<
    string,
    { name: string; total: number; received: Map<number, string> }
  >();
  private requestedAudio = new Set<string>();
  private sendingAudio = new Set<string>();

  constructor() {
    this.client = new CollabClient({
      onJoined: ({ peerId, locked, hasSnapshot }) => {
        this.connecting = false;
        this.connected = true;
        this.error = null;
        this.roomLocked = locked;
        if (this.isHost || !hasSnapshot) {
          void this.broadcastSnapshotNow();
        }
        this.startLoops();
        void this.sendPresenceNow();
        this.emitActivity(this.isHost ? 'started the live session' : 'joined the session', true);
        project.showToast(`Collab connected (${peerId.slice(0, 4)})`);
      },
      onDisconnected: () => {
        this.connected = false;
        this.connecting = false;
        this.stopLoops();
      },
      onSnapshot: (raw) => {
        this.applyRemoteSnapshot(raw as CollabSnapshot);
      },
      onPresence: (p) => {
        const existed = this.peers.some((x) => x.peerId === p.peerId);
        this.upsertPeer(p);
        if (!existed) {
          this.pushFeed({
            id: `join_${p.peerId}_${Date.now()}`,
            peerId: p.peerId,
            actor: p.name,
            color: p.color,
            text: 'joined the room',
            timestamp: Date.now(),
          });
        }
        if (this.followHost && p.isHost && !this.isHost) {
          if (Math.abs(project.positionSeconds - p.positionSeconds) > 0.25) {
            project.seek(p.positionSeconds);
          }
          if (p.isPlaying && !project.isPlaying) {
            void project.togglePlay();
          } else if (!p.isPlaying && project.isPlaying) {
            project.stop();
          }
        }
      },
      onActivity: (event) => {
        this.pushFeed(event);
      },
      onChat: (message) => {
        this.ingestChatMessage(message, true);
      },
      onChatReaction: (reaction) => {
        this.applyChatReaction(reaction);
      },
      onChatUnsend: (msgId) => {
        this.chatMessages = this.chatMessages.filter((m) => m.id !== msgId);
      },
      onPeerLeft: (peerId) => {
        const left = this.peers.find((p) => p.peerId === peerId);
        if (left) {
          this.pushFeed({
            id: `left_${peerId}_${Date.now()}`,
            peerId,
            actor: left.name,
            color: left.color,
            text: 'left the room',
            timestamp: Date.now(),
          });
        }
        this.peers = this.peers.filter((p) => p.peerId !== peerId);
      },
      onRoomEnded: () => {
        this.connected = false;
        this.connecting = false;
        this.roomId = null;
        this.roomKey = null;
        this.shareUrl = '';
        this.isHost = false;
        this.roomLocked = false;
        this.followHost = false;
        this.peers = [];
        this.activityFeed = [];
        this.chatMessages = [];
        this.unreadChatCount = 0;
        this.unreadByPeer = {};
        this.pendingChatRefs = [];
        this.chatOpen = false;
        this.lastSnapshotObj = null;
        this.incomingAudio.clear();
        this.requestedAudio.clear();
        this.syncingAudioCount = 0;
        this.stopLoops();
        this.error = 'The host ended this session. This room link is no longer active.';
        if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
          window.history.replaceState({}, '', window.location.pathname);
        }
        project.stop();
        project.resetProject('Untitled Song');
        project.view = 'welcome';
        this.modalOpen = true;
        project.showToast('Host ended the live session');
      },
      onLockChanged: (locked) => {
        this.roomLocked = locked;
        project.showToast(locked ? 'Room locked (read-only)' : 'Room unlocked');
      },
      onAudioChunk: (chunk) => {
        void this.handleIncomingAudioChunk(chunk);
      },
      onAudioRequest: (hash) => {
        void this.handleAudioRequest(hash);
      },
      onError: (msg) => {
        this.error = msg;
      },
    });
  }

  get peerColors(): string[] {
    return PEER_COLORS;
  }

  get localPeerId(): string {
    return this.client.peerId ?? 'local';
  }

  get relayHttpUrl(): string {
    return this.relayUrl.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:').replace(/\/+$/, '');
  }

  openChat(): void {
    this.chatOpen = true;
    this.unreadChatCount = 0;
    this.unreadByPeer = {};
  }

  toggleChat(): void {
    this.chatOpen = !this.chatOpen;
    if (this.chatOpen) {
      this.unreadChatCount = 0;
      this.unreadByPeer = {};
    }
  }

  addChatRef(ref: ChatReference): void {
    if (!this.connected) {
      project.showToast('Start or join a LIVE room to reference in chat');
      return;
    }
    this.pendingChatRefs = [...this.pendingChatRefs.slice(-3), ref];
    this.openChat();
  }

  removeChatRef(index: number): void {
    this.pendingChatRefs = this.pendingChatRefs.filter((_, i) => i !== index);
  }

  navigateToRef(ref: ChatReference): void {
    if (ref.trackId) {
      project.selectTrack(ref.trackId, 'single');
    }
    if (ref.kind === 'midiClip' && ref.trackId && ref.clipId) {
      project.selectMidiClip(ref.trackId, ref.clipId, true);
    } else if (ref.kind === 'audioClip' && ref.trackId && ref.clipId) {
      project.selectClip(ref.trackId, ref.clipId);
    }
    if (typeof ref.timeSec === 'number') {
      project.seek(ref.timeSec);
    }
    if (ref.sidebarTab) {
      project.sidebarOpen = true;
      project.sidebarTab = ref.sidebarTab;
    }
    project.showToast(`Jumped to ${ref.label}`);
  }

  private currentBarBeat(): string {
    const beat = project.positionSeconds / project.beatDurationSeconds;
    const bar = Math.floor(beat / project.timeSigNumerator) + 1;
    const sub = Math.floor(beat % project.timeSigNumerator) + 1;
    return `${bar}.${sub}`;
  }

  private ingestChatMessage(msg: ChatMessage, isRemote: boolean): void {
    if (this.chatMessages.some((m) => m.id === msg.id)) return;
    this.chatMessages = [...this.chatMessages.slice(-149), msg];
    if (isRemote && !this.chatOpen) {
      this.unreadChatCount += 1;
      this.unreadByPeer = {
        ...this.unreadByPeer,
        [msg.peerId]: (this.unreadByPeer[msg.peerId] ?? 0) + 1,
      };
      void playKlingSound();
    }
  }

  private applyChatReaction(r: ChatReactionPayload): void {
    this.chatMessages = this.chatMessages.map((m) => {
      if (m.id !== r.msgId) return m;
      const reactions = { ...(m.reactions ?? {}) };
      const list = [...(reactions[r.emoji] ?? [])];
      const idx = list.indexOf(r.peerId);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(r.peerId);
      if (list.length === 0) delete reactions[r.emoji];
      else reactions[r.emoji] = list;
      return { ...m, reactions };
    });
  }

  sendChatText(rawText: string): void {
    const trimmed = rawText.trim();
    const refs = this.pendingChatRefs.length > 0 ? [...this.pendingChatRefs] : undefined;
    if ((!trimmed && !refs) || !this.connected) return;
    // Auto-detect direct GIF URL pasted into text box
    if (!refs && /^https?:\/\/\S+\.(gif|webp)(\?\S*)?$/i.test(trimmed)) {
      this.sendChatGif(trimmed, 'GIF');
      return;
    }
    this.pendingChatRefs = [];
    const msg: ChatMessage = {
      id: `chat_${this.localPeerId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      peerId: this.localPeerId,
      actor: this.localName.trim() || 'Guest',
      color: this.localColor,
      kind: 'text',
      text: trimmed || undefined,
      refs,
      barBeat: this.currentBarBeat(),
      positionSeconds: project.positionSeconds,
      timestamp: Date.now(),
      reactions: {},
    };
    this.ingestChatMessage(msg, false);
    void this.client.sendChat(msg);
  }

  sendChatGif(gifUrl: string, gifTitle = 'GIF'): void {
    const clean = gifUrl.trim();
    if (!clean || !this.connected) return;
    const refs = this.pendingChatRefs.length > 0 ? [...this.pendingChatRefs] : undefined;
    this.pendingChatRefs = [];
    const msg: ChatMessage = {
      id: `chat_${this.localPeerId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      peerId: this.localPeerId,
      actor: this.localName.trim() || 'Guest',
      color: this.localColor,
      kind: 'gif',
      gifUrl: clean,
      gifTitle,
      refs,
      barBeat: this.currentBarBeat(),
      positionSeconds: project.positionSeconds,
      timestamp: Date.now(),
      reactions: {},
    };
    this.ingestChatMessage(msg, false);
    void this.client.sendChat(msg);
  }

  toggleChatReaction(msgId: string, emoji: string): void {
    if (!this.connected) return;
    const payload: ChatReactionPayload = {
      msgId,
      emoji,
      peerId: this.localPeerId,
    };
    this.applyChatReaction(payload);
    void this.client.sendChatReaction(payload);
  }

  unsendChatMessage(msgId: string): void {
    if (!this.connected) return;
    const target = this.chatMessages.find((m) => m.id === msgId);
    if (!target || target.peerId !== this.localPeerId) return;
    this.chatMessages = this.chatMessages.filter((m) => m.id !== msgId);
    void this.client.sendChatUnsend(msgId);
  }

  get isReadOnly(): boolean {
    return this.connected && this.roomLocked && !this.isHost;
  }

  detectInviteFromUrl(): void {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    const hash = window.location.hash;
    const keyMatch = hash.match(/key=([A-Za-z0-9_-]+)/);
    if (room && keyMatch?.[1]) {
      this.pendingInvite = { roomId: room, key: keyMatch[1] };
      this.modalOpen = true;
    }
  }

  setRelayUrl(url: string): void {
    this.relayUrl = url.trim();
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('popdaw-relay-url', this.relayUrl);
    }
  }

  setLocalName(name: string): void {
    this.localName = name;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('popdaw-collab-name', name);
    }
  }

  private buildShareUrl(roomId: string, key: string): string {
    if (typeof window === 'undefined') return `?room=${roomId}#key=${key}`;
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}?room=${encodeURIComponent(roomId)}#key=${encodeURIComponent(key)}`;
  }

  private buildSnapshot(): CollabSnapshot {
    const tracks = JSON.parse(JSON.stringify(project.tracks)) as Track[];
    for (const t of tracks) t.level = 0;
    return {
      name: project.name,
      bpm: project.bpm,
      timeSigNumerator: project.timeSigNumerator,
      timeSigDenominator: project.timeSigDenominator,
      isLooping: project.isLooping,
      loopStart: project.loopStart,
      loopEnd: project.loopEnd,
      masterVolumeDb: project.masterVolumeDb,
      scaleRoot: project.scaleRoot,
      scaleId: project.scaleId,
      scaleHighlightEnabled: project.scaleHighlightEnabled,
      tracks,
      updatedAt: Date.now(),
      updatedBy: this.client.peerId ?? 'local',
    };
  }

  private computeSignature(snap: CollabSnapshot): string {
    return JSON.stringify({
      name: snap.name,
      bpm: snap.bpm,
      timeSigNumerator: snap.timeSigNumerator,
      timeSigDenominator: snap.timeSigDenominator,
      isLooping: snap.isLooping,
      loopStart: snap.loopStart,
      loopEnd: snap.loopEnd,
      masterVolumeDb: snap.masterVolumeDb,
      scaleRoot: snap.scaleRoot,
      scaleId: snap.scaleId,
      scaleHighlightEnabled: snap.scaleHighlightEnabled,
      tracks: snap.tracks,
    });
  }

  async hostSession(): Promise<void> {
    this.error = null;
    this.isHost = true;
    this.connecting = true;
    const roomId = generateRoomId();
    const key = generateKeyString();
    this.roomId = roomId;
    this.roomKey = key;
    this.shareUrl = this.buildShareUrl(roomId, key);
    this.pendingInvite = null;
    this.peers = [];
    this.lastBroadcastSig = '';
    if (project.view !== 'studio') project.view = 'studio';
    await this.client.connect(this.relayUrl, roomId, key, true);
  }

  async joinSession(roomId: string, key: string): Promise<void> {
    this.error = null;
    this.isHost = false;
    this.connecting = true;
    this.roomId = roomId;
    this.roomKey = key;
    this.shareUrl = this.buildShareUrl(roomId, key);
    this.pendingInvite = null;
    this.peers = [];
    this.lastBroadcastSig = '';
    if (project.view !== 'studio') project.view = 'studio';
    await this.client.connect(this.relayUrl, roomId, key, false);
  }

  async joinFromInviteInput(input: string): Promise<void> {
    const trimmed = input.trim();
    try {
      const url = new URL(trimmed, window.location.origin);
      const room = url.searchParams.get('room');
      const keyMatch = url.hash.match(/key=([A-Za-z0-9_-]+)/);
      if (room && keyMatch?.[1]) {
        await this.joinSession(room, keyMatch[1]);
        return;
      }
    } catch {
      // fall through
    }
    this.error = 'Invalid invite link — expected ?room=...#key=...';
  }

  async regenerateLink(): Promise<void> {
    if (!this.isHost) return;
    await this.hostSession();
    project.showToast('New collab link generated');
  }

  toggleLock(): void {
    if (!this.isHost) return;
    this.roomLocked = !this.roomLocked;
    this.client.sendLock(this.roomLocked);
    this.emitActivity(this.roomLocked ? 'locked the room' : 'unlocked the room', true);
  }

  private pushFeed(event: ActivityEvent): void {
    if (this.activityFeed.some((e) => e.id === event.id)) return;
    const last = this.activityFeed[this.activityFeed.length - 1];
    if (
      last &&
      last.peerId === event.peerId &&
      last.text === event.text &&
      event.timestamp - last.timestamp < 30_000
    ) {
      const merged: ActivityEvent = {
        ...last,
        color: event.color,
        actor: event.actor,
        timestamp: event.timestamp,
        count: (last.count ?? 1) + (event.count ?? 1),
      };
      this.activityFeed = [...this.activityFeed.slice(0, -1), merged];
      return;
    }
    this.activityFeed = [...this.activityFeed.slice(-19), { ...event, count: event.count ?? 1 }];
  }

  private emitActivity(text: string, force = false): void {
    if (!this.connected || !this.client.peerId) return;
    const now = Date.now();
    if (!force && now - this.lastActionLogAt < 450) return;
    this.lastActionLogAt = now;
    const ev: ActivityEvent = {
      id: `act_${this.client.peerId}_${now}_${Math.random().toString(36).slice(2, 6)}`,
      peerId: this.client.peerId,
      actor: this.localName.trim() || 'Guest',
      color: this.localColor,
      text,
      timestamp: now,
    };
    this.pushFeed(ev);
    void this.client.sendActivity(ev);
  }

  private describeDiff(prev: CollabSnapshot | null, next: CollabSnapshot): string | null {
    if (!prev) return null;
    if (prev.bpm !== next.bpm) return `BPM → ${next.bpm}`;
    if (prev.timeSigNumerator !== next.timeSigNumerator || prev.timeSigDenominator !== next.timeSigDenominator) {
      return `time sig → ${next.timeSigNumerator}/${next.timeSigDenominator}`;
    }
    if (prev.scaleRoot !== next.scaleRoot || prev.scaleId !== next.scaleId || prev.scaleHighlightEnabled !== next.scaleHighlightEnabled) {
      return next.scaleHighlightEnabled ? `updated scale (${next.scaleId})` : 'toggled scale guide';
    }
    if (prev.name !== next.name) return `renamed project → "${next.name}"`;
    if (next.tracks.length > prev.tracks.length) {
      const added = next.tracks.find((t) => !prev.tracks.some((p) => p.id === t.id));
      return added ? `added track "${added.name}"` : 'added a track';
    }
    if (next.tracks.length < prev.tracks.length) {
      const removed = prev.tracks.find((p) => !next.tracks.some((t) => t.id === p.id));
      return removed ? `deleted track "${removed.name}"` : 'deleted a track';
    }
    for (const nt of next.tracks) {
      const pt = prev.tracks.find((t) => t.id === nt.id);
      if (!pt) continue;
      if (pt.mute !== nt.mute) return nt.mute ? `muted "${nt.name}"` : `unmuted "${nt.name}"`;
      if (pt.solo !== nt.solo) return nt.solo ? `soloed "${nt.name}"` : `unsoloed "${nt.name}"`;
      if (nt.clips.length > pt.clips.length) return `added audio clip on "${nt.name}"`;
      if (nt.clips.length < pt.clips.length) return `deleted clip on "${nt.name}"`;
      const nMidi = nt.midiClips ?? [];
      const pMidi = pt.midiClips ?? [];
      if (nMidi.length > pMidi.length) return `added MIDI clip on "${nt.name}"`;
      if (nMidi.length < pMidi.length) return `deleted MIDI clip on "${nt.name}"`;
      if (nt.effects.length !== pt.effects.length) return `updated FX chain on "${nt.name}"`;
      for (const nc of nt.clips) {
        const pc = pt.clips.find((c) => c.id === nc.id);
        if (!pc) continue;
        if (Math.abs(pc.startTime - nc.startTime) > 0.02) return `moved "${nc.name}"`;
        if (pc.name !== nc.name) return `renamed clip → "${nc.name}"`;
        if (Math.abs(pc.duration - nc.duration) > 0.02) return `resized "${nc.name}"`;
      }
      for (const nm of nMidi) {
        const pm = pMidi.find((c) => c.id === nm.id);
        if (!pm) continue;
        if (pm.notes.length !== nm.notes.length || JSON.stringify(pm.notes) !== JSON.stringify(nm.notes)) {
          return `edited MIDI in "${nm.name}"`;
        }
        if (Math.abs(pm.startTime - nm.startTime) > 0.02) return `moved "${nm.name}"`;
        if (pm.name !== nm.name) return `renamed clip → "${nm.name}"`;
      }
      if (JSON.stringify(pt.automations) !== JSON.stringify(nt.automations)) {
        return `edited automation on "${nt.name}"`;
      }
      if (Math.abs(pt.volumeDb - nt.volumeDb) > 0.4) return `adjusted vol on "${nt.name}"`;
      if (pt.name !== nt.name) return `renamed track → "${nt.name}"`;
    }
    return null;
  }

  leaveSession(): void {
    const wasGuest = !this.isHost;
    if (this.isHost && this.connected) {
      this.client.sendEndRoom();
    }
    this.client.disconnect();
    this.connected = false;
    this.connecting = false;
    this.roomId = null;
    this.roomKey = null;
    this.shareUrl = '';
    this.isHost = false;
    this.roomLocked = false;
    this.followHost = false;
    this.peers = [];
    this.activityFeed = [];
    this.chatMessages = [];
    this.unreadChatCount = 0;
    this.unreadByPeer = {};
    this.pendingChatRefs = [];
    this.chatOpen = false;
    this.lastSnapshotObj = null;
    this.incomingAudio.clear();
    this.requestedAudio.clear();
    this.syncingAudioCount = 0;
    this.stopLoops();
    if (typeof window !== 'undefined' && window.location.search.includes('room=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    if (wasGuest) {
      project.stop();
      project.resetProject('Untitled Song');
      this.modalOpen = false;
      project.view = 'welcome';
      project.showToast('Left live room');
    }
  }

  updateCursor(timelineSec: number | null, laneY: number | null): void {
    this.localCursorX = timelineSec;
    this.localCursorY = laneY;
    if (!this.connected) return;
    const now = performance.now();
    if (now - this.lastPresenceSent > 48) {
      this.lastPresenceSent = now;
      void this.sendPresenceNow();
    }
  }

  private async sendPresenceNow(): Promise<void> {
    if (!this.connected || !this.client.peerId) return;
    await this.client.sendPresence({
      peerId: this.client.peerId,
      name: this.localName.trim() || 'Guest',
      color: this.localColor,
      isHost: this.isHost,
      activeTrackId: project.selectedTrackId,
      activeClipId: project.selectedClipId ?? project.selectedMidiClipId,
      cursorX: this.localCursorX,
      cursorY: this.localCursorY,
      positionSeconds: project.positionSeconds,
      isPlaying: project.isPlaying,
      lastSeen: Date.now(),
    });
  }

  private upsertPeer(p: PeerPresence): void {
    if (p.peerId === this.client.peerId) return;
    const idx = this.peers.findIndex((x) => x.peerId === p.peerId);
    if (idx >= 0) {
      const next = [...this.peers];
      next[idx] = { ...p, lastSeen: Date.now() };
      this.peers = next;
    } else {
      this.peers = [...this.peers, { ...p, lastSeen: Date.now() }];
    }
  }

  private startLoops(): void {
    this.stopLoops();
    this.syncTimer = window.setInterval(() => {
      if (!this.connected || this.applyingRemote || this.isReadOnly) return;
      const snap = this.buildSnapshot();
      const sig = this.computeSignature(snap);
      if (sig !== this.lastBroadcastSig) {
        const diffMsg = this.describeDiff(this.lastSnapshotObj, snap);
        let ev: ActivityEvent | undefined;
        if (diffMsg && this.client.peerId) {
          ev = {
            id: `act_${this.client.peerId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            peerId: this.client.peerId,
            actor: this.localName.trim() || 'Guest',
            color: this.localColor,
            text: diffMsg,
            timestamp: Date.now(),
          };
          snap.lastActivity = ev;
          this.pushFeed(ev);
          void this.client.sendActivity(ev);
        }
        this.lastBroadcastSig = sig;
        this.lastSnapshotObj = snap;
        void this.client.sendSnapshot(snap);
      }
    }, 180);

    this.presenceTimer = window.setInterval(() => {
      void this.sendPresenceNow();
    }, 700);
  }

  private stopLoops(): void {
    if (this.syncTimer !== null) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.presenceTimer !== null) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
  }

  private async broadcastSnapshotNow(): Promise<void> {
    const snap = this.buildSnapshot();
    this.lastBroadcastSig = this.computeSignature(snap);
    this.lastSnapshotObj = snap;
    await this.client.sendSnapshot(snap);
  }

  private applyRemoteSnapshot(snap: CollabSnapshot): void {
    if (!snap || !Array.isArray(snap.tracks)) return;
    this.applyingRemote = true;
    try {
      project.name = snap.name ?? project.name;
      if (snap.bpm && snap.bpm !== project.bpm) {
        project.bpm = snap.bpm;
        audioEngine.setBpm(snap.bpm);
      }
      if (snap.timeSigNumerator) {
        project.timeSigNumerator = snap.timeSigNumerator;
        project.timeSigDenominator = snap.timeSigDenominator ?? 4;
        audioEngine.setTimeSignature(snap.timeSigNumerator);
      }
      project.isLooping = Boolean(snap.isLooping);
      project.loopStart = snap.loopStart ?? project.loopStart;
      project.loopEnd = snap.loopEnd ?? project.loopEnd;
      audioEngine.setLoop(project.isLooping, project.loopStart, project.loopEnd);

      project.masterVolumeDb = snap.masterVolumeDb ?? project.masterVolumeDb;
      audioEngine.setMasterVolumeDb(project.masterVolumeDb);

      project.scaleRoot = snap.scaleRoot ?? project.scaleRoot;
      project.scaleId = snap.scaleId ?? project.scaleId;
      project.scaleHighlightEnabled = Boolean(snap.scaleHighlightEnabled);

      // Preserve live local meter levels when replacing tracks
      const prevLevels = new Map(project.tracks.map((t) => [t.id, t.level]));
      project.tracks = snap.tracks.map((t) => ({
        ...t,
        level: prevLevels.get(t.id) ?? 0,
      }));
      audioEngine.syncTracks(project.tracks);

      const nextSnap = this.buildSnapshot();
      this.lastBroadcastSig = this.computeSignature(nextSnap);
      this.lastSnapshotObj = nextSnap;

      // Also ingest activity piggybacked on the encrypted snapshot (works even on older relay instances)
      if (snap.lastActivity) {
        this.pushFeed(snap.lastActivity);
      }

      // Check for any missing audio clip buffers and request them from peers
      for (const t of project.tracks) {
        for (const c of t.clips) {
          if (
            c.bufferId &&
            !audioEngine.getBuffer(c.bufferId) &&
            !this.requestedAudio.has(c.bufferId)
          ) {
            this.requestedAudio.add(c.bufferId);
            this.syncingAudioCount = this.requestedAudio.size;
            this.client.requestAudio(c.bufferId);
          }
        }
      }
    } finally {
      this.applyingRemote = false;
    }
  }

  private async handleAudioRequest(hash: string): Promise<void> {
    if (this.sendingAudio.has(hash)) return;
    const buf = audioEngine.getBuffer(hash);
    if (!buf) return;
    this.sendingAudio.add(hash);
    try {
      const wavBlob = encodeWav(buf, 16);
      const bytes = new Uint8Array(await wavBlob.arrayBuffer());
      const total = Math.max(1, Math.ceil(bytes.length / CHUNK_BYTES));
      for (let i = 0; i < total; i++) {
        const slice = bytes.subarray(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES);
        await this.client.sendAudioChunk({
          hash,
          index: i,
          total,
          data: bytesToBase64(slice),
          name: hash,
        });
      }
    } finally {
      this.sendingAudio.delete(hash);
    }
  }

  private async handleIncomingAudioChunk(chunk: AudioChunkMessage): Promise<void> {
    if (audioEngine.getBuffer(chunk.hash)) return;
    let entry = this.incomingAudio.get(chunk.hash);
    if (!entry) {
      entry = { name: chunk.name, total: chunk.total, received: new Map() };
      this.incomingAudio.set(chunk.hash, entry);
    }
    entry.received.set(chunk.index, chunk.data);
    if (entry.received.size < entry.total) return;

    // Reassemble all chunks in order
    const parts: Uint8Array[] = [];
    let totalLen = 0;
    for (let i = 0; i < entry.total; i++) {
      const b64 = entry.received.get(i);
      if (!b64) return;
      const bytes = base64ToBytes(b64);
      parts.push(bytes);
      totalLen += bytes.length;
    }
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const part of parts) {
      merged.set(part, offset);
      offset += part.length;
    }

    this.incomingAudio.delete(chunk.hash);
    try {
      const ctx = await audioEngine.ensureContext();
      const decoded = await ctx.decodeAudioData(merged.buffer.slice(0));
      audioEngine.registerBuffer(chunk.hash, decoded);
      audioEngine.syncTracks(project.tracks);
      this.requestedAudio.delete(chunk.hash);
      this.syncingAudioCount = this.requestedAudio.size;
      project.showToast('Synced audio clip');
    } catch {
      this.requestedAudio.delete(chunk.hash);
      this.syncingAudioCount = this.requestedAudio.size;
    }
  }
}

export const collab = new CollabStore();
