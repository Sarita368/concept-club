# Liquid State

A night-club website concept by [Bescode](https://bescode.co.uk). Liquid State is not a real venue.

## Run it

Needs Node 22.12 or newer.

```
npm install
npm run dev         # http://localhost:5173
npm run dev:phone   # also prints an address to open on a phone on the same Wi-Fi
npm run build       # type-check and build to dist/
```

## Where things are

| File | What it does |
| --- | --- |
| `index.html` | All the page text and buttons |
| `src/main.ts` | Stages (`door`, `opening`, `inside`), buttons, touch and keyboard |
| `src/scene.ts` | The 3D room: door, camera, lights, crowd |
| `src/liquid.ts` | The liquid simulation for the floor and walls |
| `src/drops.ts` | Liquid in the air: falling, thrown, splashing |
| `src/shaders.ts` | How each surface is drawn |
| `src/gels.ts` | The light colours; add a line to add a look |
| `src/sound.ts` | The synthesised club loop and the beat clock |

Add `#inside` to the address to go straight to the room.

## Accessibility

- Follows the device's reduced-motion setting, and the Motion button overrides it.
- Lights swell about twice a second at partial contrast. Keep it that way: no strobing.
- Sound is off until the visitor turns it on.
- With motion off, liquid stays where you put it and nothing moves by itself.
- Without WebGL, a still version of the room is shown.

## Hosting

`netlify.toml` holds the build settings, so Netlify needs no manual configuration.
