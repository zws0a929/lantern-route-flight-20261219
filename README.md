# Lantern Route — ring-runner flight over the estuary

[![make.fun competition](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/zws0a929/lantern-route-flight-20261219/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/zws0a929/lantern-route-flight-20261219/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

Entry for the make.fun bounty [Best Flight Game](https://make.fun/bounty/best-flight-game-20261219-1200).

Golden hour over the estuary. You are the evening pilot for the Estuary
Flying Club, and the lanterns along the club route need lighting before
dark. Take off from the home strip, thread ten glowing lantern rings over
the coast, the harbour, patchwork fields, the winding river, the tiled
roofs of the town and the mountain shoulder — then bring the little orange
monoplane back and land her on the strip.

## How to play

1. Press **Enter** (or click) on the title screen.
2. Throttle up with **W**, keep her straight with **A/D**, and pull up
   with **↑** once the airspeed passes 78 knots.
3. Follow the gold guidance arrow and the estuary chart to the next
   lantern ring. Only the next ring counts, so the route has an order;
   the ring's light pillar and name pennant make it findable from afar.
4. Threading a ring scores points — more for a centred pass and for
   keeping a combo alive. Watch the stall warning: below 52 knots she
   mushes downward, so nose down and add power.
5. After the Final Approach ring, line up on the strip (the edge lanterns
   help at dusk), flare gently, touch down along the centreline and brake
   with **Space**. A smooth, centred landing grades best; a hard arrival
   off the tarmac ends the flight.

Touch-and-go landings mid-route are allowed — throttle up and keep flying.

## Controls

| Key | Action |
| --- | --- |
| **W / S** or **Shift / Ctrl** | Throttle up / down |
| **← / →** or **A / D** | Bank and turn (rudder steer on the ground) |
| **↑ / ↓** | Climb / descend |
| **Mouse** | Steers pitch and bank when the keyboard is idle |
| **Space** | Wheel brake on the ground |
| **P** | Pause |
| **M** | Mute / unmute |
| **R** | Restart to the title screen |
| **Enter** | Start / fly again |

## The instruments

The glass cockpit is drawn on the same canvas as the world: a compass tape
with digital heading, round airspeed (with red stall arc) and altimeter
gauges, an artificial horizon with pitch ladder, a throttle bar, a
vertical-speed indicator, a route score panel with ring pips, and a live
estuary chart minimap showing coast, river, town, the dashed route, every
ring and your own aircraft arrow.

## Layout

```
game/
  index.html          page shell, loads the module entry point
  styles/main.css     dusk page frame around the canvas
  src/config.js       view/flight constants, palette, seeded RNG
  src/world.js        estuary layout: coast, river, town, peaks, rings
  src/render.js       pseudo-3D chase-camera renderer (sky to runway)
  src/plane.js        the monoplane, drawn with canvas paths
  src/hud.js          instruments, minimap, title/finish/crash panels
  src/audio.js        WebAudio engine, wind, chimes (muted until input)
  src/main.js         state, flight model, input, screenshot modes
screenshots/          cover + title, landing and finish captures
shots.json            screenshot queries (?shot=flight etc.)
main.ts / serve.ts    kit harness: dossier builder and local server
vendor/               vendored make.fun dossier library (unchanged)
```

Everything is plain static files with no network requests and no external
libraries: open `game/index.html` in a desktop browser, or serve it with
`node serve.ts` and visit <http://localhost:8080>. Screenshot scenes are
deterministic via `?shot=title`, `?shot=flight`, `?shot=landing` and
`?shot=finish`.
