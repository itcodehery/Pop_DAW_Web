import { decryptJson, encryptJson, importRoomKey } from './crypto';

export interface PeerPresence {
  peerId: string;
  name: string;
  color: string;
  isHost: boolean;
  activeTrackId: string | null;
  activeClipId: string | null;
  cursorX: number | null; // timeline seconds
  cursorY: number | null; // timeline lane pixel Y (relative to ruler bottom)
  positionSeconds: number;
  isPlaying: boolean;
  lastSeen: number;
}

export interface AudioChunkMessage {
  hash: string;
  index: number;
  total: number;
  data: string; // base64 chunk
  name: string;
}

export interface ActivityEvent {
  id: string;
  peerId: string;
  actor: string;
  color: string;
  text: string;
  timestamp: number;
  count?: number;
}

export interface ChatReference {
  kind: 'audioClip' | 'midiClip' | 'track' | 'time' | 'fx' | 'instrument' | 'sample' | 'setting';
  label: string;
  sublabel?: string;
  color?: string;
  trackId?: string;
  clipId?: string;
  fxId?: string;
  timeSec?: number;
  sidebarTab?: 'add' | 'sounds' | 'instruments' | 'inspector' | 'fx' | 'settings';
}

export interface ChatMessage {
  id: string;
  peerId: string;
  actor: string;
  color: string;
  kind: 'text' | 'gif';
  text?: string;
  gifUrl?: string;
  gifTitle?: string;
  refs?: ChatReference[];
  barBeat?: string;
  positionSeconds?: number;
  timestamp: number;
  reactions?: Record<string, string[]>; // emoji -> peerIds
}

export interface ChatReactionPayload {
  msgId: string;
  emoji: string;
  peerId: string;
}

export interface CollabCallbacks {
  onJoined: (info: { peerId: string; peerCount: number; locked: boolean; hasSnapshot: boolean }) => void;
  onDisconnected: (reason?: string) => void;
  onSnapshot: (snapshot: unknown, fromPeerId: string) => void;
  onPresence: (presence: PeerPresence) => void;
  onActivity: (event: ActivityEvent) => void;
  onChat: (message: ChatMessage) => void;
  onChatReaction: (reaction: ChatReactionPayload) => void;
  onChatUnsend: (msgId: string) => void;
  onPeerLeft: (peerId: string) => void;
  onRoomEnded: () => void;
  onLockChanged: (locked: boolean) => void;
  onAudioChunk: (chunk: AudioChunkMessage, fromPeerId: string) => void;
  onAudioRequest: (hash: string, fromPeerId: string) => void;
  onError: (msg: string) => void;
}

export class CollabClient {
  private ws: WebSocket | null = null;
  private key: CryptoKey | null = null;
  private roomId: string | null = null;
  private relayUrl: string | null = null;
  private isHostFlag = false;
  private callbacks: CollabCallbacks;
  private shouldReconnect = false;
  private reconnectTimer: number | null = null;
  private reconnectDelay = 1000;
  public peerId: string | null = null;

  constructor(callbacks: CollabCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(relayUrl: string, roomId: string, keyB64: string, isHost = false): Promise<void> {
    this.disconnect();
    this.relayUrl = relayUrl;
    this.roomId = roomId;
    this.isHostFlag = isHost;
    this.shouldReconnect = true;
    this.reconnectDelay = 1000;

    try {
      this.key = await importRoomKey(keyB64);
    } catch {
      this.callbacks.onError('Invalid room encryption key');
      return;
    }

    this.openSocket();
  }

  private openSocket(): void {
    if (!this.relayUrl || !this.roomId) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.relayUrl);
    } catch {
      this.callbacks.onError(`Cannot connect to relay: ${this.relayUrl}`);
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectDelay = 1000;
      ws.send(JSON.stringify({ type: 'join', roomId: this.roomId, isHost: this.isHostFlag }));
    };

    ws.onmessage = (event) => {
      void this.handleRawMessage(String(event.data));
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.callbacks.onDisconnected();
      if (this.shouldReconnect) this.scheduleReconnect();
    };

    ws.onerror = () => {
      this.callbacks.onError('WebSocket relay connection error');
    };
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.shouldReconnect) {
        this.reconnectDelay = Math.min(10000, this.reconnectDelay * 1.6);
        this.openSocket();
      }
    }, this.reconnectDelay);
  }

  private async handleRawMessage(raw: string): Promise<void> {
    if (!this.key) return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    switch (msg.type) {
      case 'joined': {
        this.peerId = String(msg.peerId);
        this.callbacks.onJoined({
          peerId: this.peerId,
          peerCount: Number(msg.peerCount || 1),
          locked: Boolean(msg.locked),
          hasSnapshot: Boolean(msg.hasSnapshot),
        });
        if (typeof msg.snapshot === 'string') {
          try {
            const decoded = await decryptJson(this.key, msg.snapshot);
            this.callbacks.onSnapshot(decoded, 'relay');
          } catch {
            this.callbacks.onError('Failed to decrypt room snapshot — check invite link');
          }
        }
        break;
      }
      case 'snapshot': {
        if (typeof msg.payload !== 'string') return;
        try {
          const decoded = await decryptJson(this.key, msg.payload);
          this.callbacks.onSnapshot(decoded, String(msg.from || 'peer'));
        } catch {
          this.callbacks.onError('Failed to decrypt incoming update');
        }
        break;
      }
      case 'presence': {
        if (typeof msg.payload !== 'string') return;
        try {
          const decoded = await decryptJson<PeerPresence>(this.key, msg.payload);
          this.callbacks.onPresence(decoded);
        } catch {
          // ignore malformed presence
        }
        break;
      }
      case 'activity': {
        if (typeof msg.payload !== 'string') return;
        try {
          const decoded = await decryptJson<ActivityEvent>(this.key, msg.payload);
          this.callbacks.onActivity(decoded);
        } catch {
          // ignore malformed activity
        }
        break;
      }
      case 'relay': {
        if (typeof msg.payload !== 'string') return;
        try {
          const decoded = await decryptJson<{ kind?: string; data?: unknown }>(this.key, msg.payload);
          if (decoded?.kind === 'chat' && decoded.data) {
            this.callbacks.onChat(decoded.data as ChatMessage);
          } else if (decoded?.kind === 'chat-react' && decoded.data) {
            this.callbacks.onChatReaction(decoded.data as ChatReactionPayload);
          } else if (decoded?.kind === 'chat-unsend' && decoded.data) {
            const d = decoded.data as { msgId?: string };
            if (d.msgId) this.callbacks.onChatUnsend(d.msgId);
          }
        } catch {
          // ignore malformed relay payload
        }
        break;
      }
      case 'peer-left': {
        if (typeof msg.peerId === 'string') {
          this.callbacks.onPeerLeft(msg.peerId);
        }
        break;
      }
      case 'room-ended': {
        this.shouldReconnect = false;
        this.callbacks.onRoomEnded();
        this.disconnect();
        break;
      }
      case 'lock': {
        this.callbacks.onLockChanged(Boolean(msg.locked));
        break;
      }
      case 'audio-chunk': {
        if (typeof msg.payload !== 'string') return;
        try {
          const chunk = await decryptJson<AudioChunkMessage>(this.key, msg.payload);
          this.callbacks.onAudioChunk(chunk, String(msg.from || 'peer'));
        } catch {
          // ignore
        }
        break;
      }
      case 'audio-request': {
        if (typeof msg.hash === 'string') {
          this.callbacks.onAudioRequest(msg.hash, String(msg.from || 'peer'));
        }
        break;
      }
    }
  }

  async sendSnapshot(snapshot: unknown): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.key) return;
    const payload = await encryptJson(this.key, snapshot);
    this.ws.send(JSON.stringify({ type: 'snapshot', payload }));
  }

  async sendPresence(presence: PeerPresence): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.key) return;
    const payload = await encryptJson(this.key, presence);
    this.ws.send(JSON.stringify({ type: 'presence', payload }));
  }

  async sendActivity(event: ActivityEvent): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.key) return;
    const payload = await encryptJson(this.key, event);
    this.ws.send(JSON.stringify({ type: 'activity', payload }));
  }

  async sendChat(message: ChatMessage): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.key) return;
    const payload = await encryptJson(this.key, { kind: 'chat', data: message });
    this.ws.send(JSON.stringify({ type: 'relay', payload }));
  }

  async sendChatReaction(reaction: ChatReactionPayload): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.key) return;
    const payload = await encryptJson(this.key, { kind: 'chat-react', data: reaction });
    this.ws.send(JSON.stringify({ type: 'relay', payload }));
  }

  async sendChatUnsend(msgId: string): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.key) return;
    const payload = await encryptJson(this.key, { kind: 'chat-unsend', data: { msgId } });
    this.ws.send(JSON.stringify({ type: 'relay', payload }));
  }

  sendLock(locked: boolean): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'lock', locked }));
  }

  sendEndRoom(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'end-room' }));
  }

  async sendAudioChunk(chunk: AudioChunkMessage): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.key) return;
    const payload = await encryptJson(this.key, chunk);
    this.ws.send(JSON.stringify({ type: 'audio-chunk', payload }));
  }

  requestAudio(hash: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify({ type: 'audio-request', hash }));
  }

  disconnect(): void {
    this.shouldReconnect = false;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.peerId = null;
  }
}
