# Mus

Authoritative Spanish Mus (8 reyes, 40 piedras, 3 juegos) with a frozen UI↔API contract.

## Layout

- `packages/shared` (`@mus/shared`) — frozen cards, HTTP, and WebSocket types
- `apps/server` (`@mus/server`) — HTTP + WebSocket game server, in-memory rooms
- `apps/web` (`@mus/web`) — Vite + React skeleton for the tabletop UI

## Scripts

```bash
npm install
npm run dev        # shared watch + server :3001 + web :5173
npm run typecheck
npm test
npm run build
npm start          # production: serves API, /ws, and apps/web/dist on PORT
```

`PORT` defaults to `3001`. Rooms expire after `ROOM_TTL_MS` of inactivity (default 2 hours).

## Contract

See `packages/shared/src/contract.ts`. WebSocket messages are JSON with a `type` field.

`bet_action` is sent as `{ "type": "bet_action", "action": "envido", "amount": 2 }` so the bet name does not collide with the event `type`.

Reconnect with the `sessionToken` from `room:joined` to reclaim the same seat and hand.
