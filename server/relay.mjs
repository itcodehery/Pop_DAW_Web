/**
 * PopDAW Web — Zero-Dependency Ephemeral WebSocket Relay
 *
 * Usage:
 *   node server/relay.mjs
 *   PORT=4000 node server/relay.mjs
 *
 * Privacy & Security:
 *   - No database, no disk persistence, no user accounts, no email addresses.
 *   - All room payloads are E2E-encrypted by clients (AES-GCM-256) using a key
 *     kept in the URL `#fragment`, which never reaches this server.
 *   - Rooms expire automatically after 24h of inactivity.
 */

import http from 'node:http';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';
const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PAYLOAD_BYTES = 8 * 1024 * 1024; // 8 MB safety limit
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/** @typedef {{ id: string; socket: import('node:net').Socket; roomId: string | null; alive: boolean; buffer: Buffer }} Peer */
/** @typedef {{ peers: Map<string, Peer>; hostPeerId: string | null; snapshot: string | null; locked: boolean; updatedAt: number }} Room */

/** @type {Map<string, Room>} */
const rooms = new Map();
/** @type {Map<string, number>} */
const closedRooms = new Map();

function getOrCreateRoom(roomId) {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      peers: new Map(),
      hostPeerId: null,
      snapshot: null,
      locked: false,
      updatedAt: Date.now(),
    };
    rooms.set(roomId, room);
  }
  room.updatedAt = Date.now();
  return room;
}

function encodeFrame(opcode, payloadBuf) {
  const len = payloadBuf.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payloadBuf]);
}

function sendJson(peer, obj) {
  if (peer.socket.destroyed) return;
  try {
    const buf = Buffer.from(JSON.stringify(obj), 'utf8');
    peer.socket.write(encodeFrame(0x1, buf));
  } catch {
    // ignore broken pipe
  }
}

function broadcast(room, obj, excludePeerId = null) {
  const buf = Buffer.from(JSON.stringify(obj), 'utf8');
  const frame = encodeFrame(0x1, buf);
  for (const [id, peer] of room.peers) {
    if (id === excludePeerId || peer.socket.destroyed) continue;
    try {
      peer.socket.write(frame);
    } catch {
      // ignore
    }
  }
}

function parseFrames(peer, onMessage) {
  let buf = peer.buffer;
  while (buf.length >= 2) {
    const byte0 = buf[0];
    const byte1 = buf[1];
    const opcode = byte0 & 0x0f;
    const masked = (byte1 & 0x80) !== 0;
    let payloadLen = byte1 & 0x7f;
    let offset = 2;

    if (payloadLen === 126) {
      if (buf.length < 4) break;
      payloadLen = buf.readUInt16BE(2);
      offset = 4;
    } else if (payloadLen === 127) {
      if (buf.length < 10) break;
      const bigLen = buf.readBigUInt64BE(2);
      if (bigLen > BigInt(MAX_PAYLOAD_BYTES)) {
        peer.socket.destroy();
        return;
      }
      payloadLen = Number(bigLen);
      offset = 10;
    }

    if (payloadLen > MAX_PAYLOAD_BYTES) {
      peer.socket.destroy();
      return;
    }

    const maskLen = masked ? 4 : 0;
    if (buf.length < offset + maskLen + payloadLen) break;

    let payload = buf.subarray(offset + maskLen, offset + maskLen + payloadLen);
    if (masked) {
      const mask = buf.subarray(offset, offset + 4);
      const unmasked = Buffer.allocUnsafe(payloadLen);
      for (let i = 0; i < payloadLen; i++) {
        unmasked[i] = payload[i] ^ mask[i & 3];
      }
      payload = unmasked;
    }

    buf = buf.subarray(offset + maskLen + payloadLen);

    if (opcode === 0x8) {
      // Close frame
      peer.socket.end(encodeFrame(0x8, Buffer.alloc(0)));
      return;
    } else if (opcode === 0x9) {
      // Ping -> Pong
      peer.socket.write(encodeFrame(0xA, payload));
    } else if (opcode === 0xA) {
      peer.alive = true;
    } else if (opcode === 0x1) {
      // UTF-8 text frame
      onMessage(payload.toString('utf8'));
    }
  }
  peer.buffer = buf;
}

function removePeer(peer) {
  if (!peer.roomId) return;
  const room = rooms.get(peer.roomId);
  if (!room) return;
  room.peers.delete(peer.id);
  room.updatedAt = Date.now();
  broadcast(room, { type: 'peer-left', peerId: peer.id });
  peer.roomId = null;
}

function handleMessage(peer, raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (!msg || typeof msg.type !== 'string') return;

  if (msg.type === 'join') {
    const roomId = String(msg.roomId || '').trim();
    if (!roomId || roomId.length > 64) return;
    if (closedRooms.has(roomId)) {
      sendJson(peer, { type: 'room-ended', roomId });
      try {
        peer.socket.end(encodeFrame(0x8, Buffer.alloc(0)));
      } catch {
        // ignore
      }
      return;
    }
    if (peer.roomId && peer.roomId !== roomId) removePeer(peer);

    const room = getOrCreateRoom(roomId);
    peer.roomId = roomId;
    room.peers.set(peer.id, peer);
    if (msg.isHost || !room.hostPeerId) {
      room.hostPeerId = peer.id;
    }

    sendJson(peer, {
      type: 'joined',
      roomId,
      peerId: peer.id,
      peerCount: room.peers.size,
      locked: room.locked,
      hasSnapshot: Boolean(room.snapshot),
      snapshot: room.snapshot,
    });

    broadcast(
      room,
      {
        type: 'peer-joined',
        peerId: peer.id,
        peerCount: room.peers.size,
      },
      peer.id,
    );
    return;
  }

  if (!peer.roomId) return;
  const room = rooms.get(peer.roomId);
  if (!room) return;
  room.updatedAt = Date.now();

  if (msg.type === 'snapshot') {
    // Store opaque encrypted snapshot in RAM for late joiners
    if (typeof msg.payload === 'string') {
      room.snapshot = msg.payload;
      broadcast(room, { type: 'snapshot', from: peer.id, payload: msg.payload }, peer.id);
    }
    return;
  }

  if (msg.type === 'end-room') {
    const roomId = peer.roomId;
    closedRooms.set(roomId, Date.now());
    broadcast(room, { type: 'room-ended', roomId }, peer.id);
    for (const [, p] of room.peers) {
      p.roomId = null;
      if (p.id !== peer.id) {
        try {
          p.socket.end(encodeFrame(0x8, Buffer.alloc(0)));
        } catch {
          // ignore
        }
      }
    }
    room.peers.clear();
    rooms.delete(roomId);
    return;
  }

  if (msg.type === 'lock') {
    room.locked = Boolean(msg.locked);
    broadcast(room, { type: 'lock', from: peer.id, locked: room.locked }, peer.id);
    return;
  }

  if (
    msg.type === 'relay' ||
    msg.type === 'presence' ||
    msg.type === 'audio-chunk' ||
    msg.type === 'activity'
  ) {
    broadcast(
      room,
      {
        type: msg.type,
        from: peer.id,
        payload: msg.payload,
      },
      peer.id,
    );
    return;
  }

  if (msg.type === 'audio-request') {
    broadcast(
      room,
      {
        type: 'audio-request',
        from: peer.id,
        hash: msg.hash,
      },
      peer.id,
    );
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  if (req.url && req.url.startsWith('/gif-search')) {
    try {
      const parsed = new URL(req.url, `http://localhost:${PORT}`);
      const q = (parsed.searchParams.get('q') || 'music').trim().slice(0, 60);
      const slug = encodeURIComponent(q.replace(/\s+/g, '-').toLowerCase());
      const upstream = await fetch(`https://tenor.com/search/${slug}-gifs`, {
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      const html = await upstream.text();
      const urls = [...new Set([...html.matchAll(/https:\/\/media\d*\.tenor\.com\/[^"'\s<>]+\.gif/g)].map((m) => m[0]))];
      const results = urls.slice(0, 18).map((url, idx) => {
        const slugName = url.split('/').pop()?.replace(/\.gif$/i, '').replace(/-/g, ' ') || q;
        return { id: `tn_${idx}_${slugName.slice(0, 12)}`, title: slugName, url, preview: url };
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ results }));
    } catch {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ results: [] }));
    }
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('PopDAW WebSocket Relay — connect via ws://');
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }

  const accept = crypto
    .createHash('sha1')
    .update(key + WS_GUID)
    .digest('base64');

  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n',
    ].join('\r\n'),
  );

  /** @type {Peer} */
  const peer = {
    id: crypto.randomBytes(6).toString('hex'),
    socket,
    roomId: null,
    alive: true,
    buffer: Buffer.alloc(0),
  };

  socket.on('data', (chunk) => {
    peer.alive = true;
    peer.buffer = Buffer.concat([peer.buffer, chunk]);
    parseFrames(peer, (text) => handleMessage(peer, text));
  });

  socket.on('close', () => removePeer(peer));
  socket.on('end', () => removePeer(peer));
  socket.on('error', () => removePeer(peer));
});

// Keepalive ping & room TTL cleanup
const interval = setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of rooms) {
    for (const [peerId, peer] of room.peers) {
      if (!peer.alive || peer.socket.destroyed) {
        room.peers.delete(peerId);
        broadcast(room, { type: 'peer-left', peerId });
        try {
          peer.socket.destroy();
        } catch {
          // ignore
        }
        continue;
      }
      peer.alive = false;
      try {
        peer.socket.write(encodeFrame(0x9, Buffer.alloc(0)));
      } catch {
        // ignore
      }
    }
    if (room.peers.size === 0 && now - room.updatedAt > ROOM_TTL_MS) {
      rooms.delete(roomId);
    }
  }
  for (const [closedId, closedAt] of closedRooms) {
    if (now - closedAt > ROOM_TTL_MS) closedRooms.delete(closedId);
  }
}, 25000);

interval.unref();

server.listen(PORT, HOST, () => {
  console.log(`PopDAW relay listening on ws://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`Health check: http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}/health`);
});
