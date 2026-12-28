# CHHATRAPATI: THE SWARAJYA SAGA (छत्रपती: स्वराज्यगाथा)

**A Product of HackifyPro**

Phase 1 playable 3D historical action-adventure browser prototype built with **TypeScript**, **React**, **Tailwind CSS**, and **Babylon.js**.

## Implemented Phase 1 Scope

- Modular architecture under `src/game/`, `src/components/`, `src/types/`, and `src/i18n/`
- Babylon.js 3D Shivneri-inspired fort plateau (Maha Darwaza gateway, bastions, curtain walls, kangura battlements, Darbar pavilion, waving Bhagwa Zenda, cistern water basin, burning braziers, Sahyadri mountain ridges, circling birds)
- Seamless generated PBR textures paired with procedural bump maps
- Playable **Maratha Mavla** character (walk, sprint, jump with coyote time & jump buffer, 3-step Talwar sword combo, Dhal shield block with timed parry window, evasive dodge roll)
- Independent **Chhatrapati Shivaji Maharaj AI** observer on the raised Darbar terrace (calm breathing, battlefield gaze tracking, interactable with `E` key)
- 3 distinct enemy AI archetypes (**Swordsman**, **Shield-Bearer**, **Spearman**) with windup telegraph rings and an attack token pool
- Terrain elevation matching and circle-vs-AABB collision with camera wall pull-in
- Procedural Web Audio synthesizer (Sahyadri wind, distant war drum pulse, sword/shield/parry SFX, outcome stings)
- Adaptive graphics quality presets (`Low` / `Medium` / `High`), render scale, shadow toggle, fog toggle, sensitivity, invert Y, EN/MR/HI localization, dark/light UI theme saved to `localStorage`
- Responsive desktop keyboard/mouse controls and mobile touch controls (virtual joystick + right drag pad + combat buttons)
- Prepared authoritative multiplayer interfaces in `src/types/multiplayer.ts` (no simulated online players)

## Dependencies

- `@babylonjs/core` — 3D WebGL game engine
- `react` / `react-dom` — Game shell & accessible HUD overlays
- `tailwindcss` / `@tailwindcss/vite` — Styling & dark/light theme tokens
- `vite` / `typescript` / `tsx` — Build toolchain & unit test runner

## Setup & Development

```bash
npm install
npm run dev
```

Run pure simulation unit tests:

```bash
npx --yes tsx --test src/game/rules.test.ts
```

Run type-check and production build:

```bash
npm run lint
npm run build
```

## Deployment

The production build outputs static assets to `dist/` (including `/src/assets/images/*` copied automatically by `vite.config.ts`). Serve `dist/` over HTTPS via any static CDN/hosting platform or Node/Express static server.

## Pending Roadmap (Phase 2+)

- Dedicated authoritative WebSocket multiplayer server with server-side combat validation
- Party system, lobby matchmaking, reconnection, RBAC, and 2FA authentication
- Recorded studio voice acting tracks in Marathi and Hindi
- Full multi-chapter campaign (Torna, Pratapgad, Panhala, Sinhagad, Raigad), horseback riding, and cloth simulation
