# Liquid State

A night-club website concept by [Bescode](https://bescode.co.uk). Liquid State is not a real venue.

You scan in at a white doorway, the only way through the doors, then scroll through one huge building: the hall, the bar, the balcony and the
stage. Liquid chrome covers every floor. It ripples when touched, rises as you scroll, fills the room to the
ceiling and lifts away to show the next one.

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
| `index.html` | All the page text, buttons and the booking panel |
| `src/style.css` | How the words, buttons and booking panel look |
| `src/main.ts` | The event name, countdown and booking |
| `src/event.ts` | The event being counted down to, and what follows it |
| `src/booking.ts` | The demo booking panel: VIP list, tables and tickets |
| `src/club/journey.js` | The scroll journey: rooms, walking, rising liquid, sharpness |
| `src/club/shaders.js` | How the rooms, liquid, chrome wave and stage lights are drawn |
| `src/club/entry.js` | The scanner by the doors |
| `src/club/sound.js` | The music, and how it changes from room to room |
| `public/rooms/` | The pictures and depth maps of each room (`_w` for wide screens, `_t` for phones) |
| `tools/build-rooms.py` | The 3D model of the building, rendered with Blender's `bpy` |
| `tools/bar_kit.py`, `tools/labels/` | The bottles, glasses and bar fittings, and the made-up house labels |
| `tools/real.py` | Lights, ducts, speakers, decks, signs and ropes |
| `tools/pack-rooms.py` | Turns finished renders into the files in `public/rooms/` |

Add `#bar`, `#balcony` or `#stage` to the address to start in that room.

## How it works

Each room is a path-traced picture with an exact depth map, taken from several places along a walk. The browser
pushes every point back out to its real distance and blends the views, so you can move through it. The
liquid is then worked out per pixel: it reflects the room around it, and a small wave simulation carries ripples.

## Changing the event

Edit `opening` and `special` in `src/event.ts`. Times are London times. When the special ends,
the page counts down to the next Saturday night by itself.

## Demo parts

The booking panel runs entirely in the browser. Nothing is sent, stored or charged.
The fingerprint scanner is only for show. Nothing is read.
`public/share.jpg` is the picture shown when the link is shared.

## Accessibility

- With reduced motion on, rooms fade from one to the next, and nothing sways, rises or ripples by itself.
- The scanner works with one press from a keyboard, and the room links skip past it.
- Music starts as soon as the browser allows, usually on the first tap. Mute is always on screen, and is remembered next time.
- Lights swell with the music at partial contrast. Keep it that way: no strobing.
- Without WebGL 2, the rooms are shown as still pictures.

## Hosting

`netlify.toml` holds the build settings, so Netlify needs no manual configuration.

## Credits

The music is [DESIRES (RnB Type Beat)](https://pixabay.com/music/beats-desires-rnb-type-beat-277125/) by
Pixabay user 42698505, under the
[Pixabay Content License](https://pixabay.com/service/license-summary/).
The Sora typeface is under the SIL Open Font License (`src/fonts/OFL.txt`).
