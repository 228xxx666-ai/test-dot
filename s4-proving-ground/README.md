# S4 / Proving Ground

[**Drive the S4**](https://s4-proving-ground.leonid-farm.workers.dev/) · [Download the static game](release/s4-static.zip) · [SHA-256](release/s4-static.zip.sha256)

One original, front-wheel-drive sedan in a closed-course browser simulator. The body, detachable assemblies, suspension and pneumatic tyres carry forces through moving masses. Metal can fold and retain its shape without a panel falling off. No login, third-party runtime assets, or paid service is required to play.

![S4 at the proving ground](docs/s4-preview.jpg)

### Drive

| | Desktop | Touch |
|---|---|---|
| Forward / reverse | W / S or ↑ / ↓ | Gas / Brake |
| Steer | A / D or ← / → | Drag the wheel |
| Handbrake | Space | Handbrake |
| Driver / hood / chase | C | Camera |
| Look | Drag | Swipe outside the controls |
| Repair / pause | R / Esc | Repair / Pause |
| Inspect / show structure | F / X | Tap Front crush / Frame |
| Lights / dusk | L / N | Lights menu |
| Left / right / hazard | < / > / / (comma, period, slash keys) | Lights menu |

The second pedal first brakes forward travel, then engages reverse if held near rest. Gas does the opposite when reversing. There is no separate reverse switch. Brake lamps use actual service braking, not the label of the button; reversing lights use the selected gear.

![Real light pools on the same road, off, dipped and high beam](docs/s4-lamps.jpg)

### Four bays

- **Barrier:** acceleration starts from rest. Try 13 m, reverse clear of the wall and inspect the deformation. Repeat from 90 m. The dashed frame is the original geometry; front crush is the change in distance between physical front and firewall stations.
- **Suspension:** drive the alternating ripples and the ramp. No animation sets the wheel travel.
- **Free drive:** start on dry asphalt, wet asphalt, gravel or grass. Cross the boundary to change grip; the road under each tyre determines it.
- **Glass:** drive straight at an instrumented swing head. The windshield can keep its star around the point of contact. The side-window lane lets you see tempered glazing crack, granulate and leave an opening. Other windows respond to their own loads, not a global crash effect.

Open **Widgets** to show, hide or resize the analog speed/RPM cluster, compact digital speed, top-down damage map, test data and status feed. **Arrange** moves the boxes. Layouts are saved in this browser, with separate spaces for desktop and both phone orientations.

**Pause → Environment** changes time of day, the position and colour of the sun, shadows, fog and the car’s actual gravity. Try a Moon-like 0.15× Earth setting on the ramp, or switch to night and compare dipped and high beams. A day takes three minutes if you turn on the accelerated clock; pause stops it.

![Driver's view](docs/s4-cockpit.jpg)

[Widget layout editor](docs/s4-widgets.jpg) · [Environment at night](docs/s4-environment.jpg) · [Touch controls](docs/s4-phone.png) · [Laminated windshield after an impact](docs/s4-glass.jpg)

### What is simulated

* 1,350 kg; 376 mass points, 1,214 structural links, 70 shape-retaining folds and 320 additional tyre links. The 960 Hz solver and 120 Hz driving ticks are independent of display refresh. Rendering interpolates real point positions; it never pushes display positions back into the solver.
* Six independently monitored windows. Bonded laminated glass and tempered glass fail differently. The falling granules are a bounded visual approximation, not individually simulated shards.
* The mild frontal fixture at 30.2 km/h retains roughly 14.5 cm of permanent front compression while the hood and bumper stay attached. In the 40 km/h braking fixture the measured distances to 1 km/h were 7.6 m dry, 11.0 m wet, 12.4 m gravel and 19.5 m grass. These describe this game, not a validated production vehicle.
* Sound is generated locally: four-cylinder combustion, intake, road, tyres, loose parts and metal/glass impacts. The browser unlocks Web Audio on the Start gesture. Pausing or hiding the game mutes every bus.

This is an independent simulation, **not a BeamNG.drive port**. There is no source or art from that game. The track does not include other vehicles, fully general deformable self-collision, soft soil, hydroplaning, ABS/ESC or validation against a real sedan. Weak devices can fall behind real time; touch-emulated Chromium is not a benchmark of any particular phone.

[Physics / official references](docs/PHYSICS.md) · [Handling and frame pacing](docs/ROAD-TESTS.md) · [Body attachment and crush](docs/SHELL-TESTS.md) · [Rendered damage](docs/VISUAL.md) · [Vehicle validation](docs/VALIDATION.md) · [Glazing tests](docs/GLASS-TESTS.md)

### Build and test

From this directory (Node 20+):

~~~sh
npm ci
npm run dev         # http://127.0.0.1:4179/
npm test            # component and integration regressions
npm run bench       # complete physical vehicle, no renderer
npm run build       # self-contained site in dist/
npm run pack        # deterministic ZIP + per-file SHA-256, Python 3
~~~

For the downloaded game, extract the ZIP, run `python -m http.server 8000` **inside the extracted folder**, then open http://127.0.0.1:8000. Opening index.html directly is not equivalent to serving its ES module. Cloudflare Workers Static Assets configuration is supplied. The ZIP includes the complete Three.js MIT notice.

Browser checks exercise the actual compiled game through keys and independent touch pointers; `?inspect=1` exposes an optional read-only diagnostic view.

~~~sh
python -m pip install playwright pillow numpy
python -m playwright install chromium
python tests/desktop-smoke.py --local
python tests/mobile-smoke.py portrait landscape
python tests/crash-tour.py --local
python tests/glazing-lanes.py
python tests/widget-smoke.py
python tests/lights-tour.py
python tests/environment-tour.py desktop phone
~~~
