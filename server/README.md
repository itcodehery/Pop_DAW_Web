# PopDAW WebSocket Relay

A tiny, **zero-dependency**, ephemeral Node.js WebSocket relay for PopDAW live collaboration.

- **No database, no disk storage, no accounts, no emails.**
- **E2E Encrypted:** Clients encrypt all project snapshots, presence updates, and audio chunks using `AES-GCM-256` with the key stored in the URL `#fragment` (`?room=...#key=...`), which is never sent to this server.
- **Auto-expiry:** Inactive rooms are cleared from memory after 24 hours.

## Running locally

```nu
# Nushell
node server/relay.mjs

# Custom port
$env.PORT = 4000; node server/relay.mjs
```

Health check: `http://localhost:3001/health`

## Using with PopDAW

1. Open PopDAW and click **LIVE** in the floating bottom dock.
2. Pick a temporary display name and color.
3. Click **CREATE ROOM LINK** and copy the generated link (`?room=...#key=...`).
4. Share the link with anyone—when they open it, they can join directly without creating an account.

For hosting over HTTPS, put this relay behind a reverse proxy (Caddy, Nginx, Cloudflare Tunnel, etc.) with WebSocket upgrades enabled and set the relay URL to `wss://your-relay.example.com` inside the **LIVE COLLAB** modal.
