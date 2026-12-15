# CARTEL WAR (Cartel Play build)

Vendored source of the CARTEL WAR game bundle with Cartel Play online support.

Changes from the original build:

- `src/firebase.ts` — replaces the game's Firebase service with the Cartel Play
  `/api/cw/*` API client. The game receives a short-lived Cartel Play game token
  (`cpToken`) and platform origin (`cpOrigin`) in its URL; the token is kept per
  tab in `sessionStorage`.
- `src/network.ts` — keeps `BroadcastChannel` for same-browser tabs and adds a
  room-scoped WebSocket relay (`/ws?role=cw&token=...`) so lobby, match, and
  gameplay packets work across devices. Inbound duplicates from both transports
  are dropped.
- `src/hud.ts`, `src/platform.ts`, `src/types.ts` — `cartel` auth mode and the
  Cartel Play cloud status badge.

## Rebuilding the bundle

From the repository root:

```powershell
node_modules/.bin/esbuild games/cartel-war/src/main.ts --bundle --format=esm --target=es2020 --sourcemap `
  --external:three --external:three/addons/* --external:@dimforge/rapier3d-compat `
  --outfile=games/cartel-war/dist/bundle.js
```

Copy `dist/bundle.js` (and `dist/bundle.js.map`) over the deployed build in
`storage/games/a3f8d1c4-6b2e-4f7a-9c10-2d84e5b6f901/1/dist/`. The static HTML,
vendored `three`/`rapier` modules, and assets live in that storage folder.
