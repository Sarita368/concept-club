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
| `src/event.ts` | The event being counted down to, and what follows it |
| `src/booking.ts` | The demo booking panel: VIP list, tables and tickets |
| `src/clock.ts` | The countdown as sharp vector shapes over the room |
| `src/digits.ts` | The countdown numerals and labels |
| `src/crowd.ts` | Loads the dancers and places them in the room |
| `src/dance.ts` | The dance moves |
| `tools/build-people.py`, `tools/build-moves.py` | Rebuild the dancers and recorded moves; not needed to run the site |
| `src/gels.ts` | The light colours; add a line to add a look |
| `src/sound.ts` | Plays `public/desires.mp3`, the muffled-door effect and the beat clock |
| `src/tempo.ts` | Finds the track's beat, so the lights and dancers follow it |

Add `#inside` to the address to go straight to the room.

## Changing the event

Edit `opening` and `special` in `src/event.ts`. Times are London times. When the special ends,
the page counts down to the next Saturday night by itself.

## Booking is a demo

The booking panel runs entirely in the browser. Nothing is sent, stored or charged.
`public/share.jpg` is the picture shown when the link is shared.

## Accessibility

- Follows the device's reduced-motion setting, and the Motion button overrides it.
- Lights swell about twice a second at partial contrast. Keep it that way: no strobing.
- Sound is off until the visitor turns it on.
- With motion off, liquid stays where you put it and nothing moves by itself.
- Without WebGL, a still version of the room is shown.

## Hosting

`netlify.toml` holds the build settings, so Netlify needs no manual configuration.

## Credits

The dancers are built from the MakeHuman base mesh, whose assets are CC0 (public domain).
Some dance moves come from the Carnegie Mellon motion capture database (mocap.cs.cmu.edu), free for any
use. The database was created with funding from NSF EIA-0196217.
The music is [DESIRES (RnB Type Beat)](https://pixabay.com/music/beats-desires-rnb-type-beat-277125/) by
Pixabay user 42698505, under the
[Pixabay Content License](https://pixabay.com/service/license-summary/).
Three.js is MIT licensed and the Sora typeface is under the SIL Open Font License (`src/fonts/OFL.txt`).
