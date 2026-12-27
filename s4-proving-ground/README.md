# S4 / Proving Ground

[**Drive the S4**](https://s4-proving-ground.leonid-farm.workers.dev/) · [Download the static game](release/s4-static.zip) · [SHA-256](release/s4-static.zip.sha256) · [Source & reproducible tests](release/s4-source.zip)

A free-drive soft-body sandbox. Put up to four independently configured S4 sedans on the same closed course, switch between them, and compare what an impact actually did. The body, detachable assemblies, suspension and pneumatic tyres carry forces through moving masses. Metal can fold and retain its shape without a panel falling off. No login, third-party runtime assets, or paid service is required to play.

![The S4 in Vermilion, in the actual game](docs/s4-r4-paint.jpg)

### R10: a firmer S4 without throttle-camera lurch

The road springs are 50% stiffer and the assembled shell is about 49% stiffer in torsion. The chase camera travels with the interpolated car instead of falling behind it and chasing it on lift-off. Cabin occupants still move relative to the gauges in a crash. Pausing or removing another vehicle no longer throws away your view. [Measurements, reproduction and limits (по-русски)](docs/R10.md) · [Test checklist](docs/R10-TODO.md).

### R9: the car from the driver's seat

The instrument panel follows the two ends of the cowl; the driver's viewpoint follows the front seat and can move a limited distance under acceleration. In a hard stop, watch the gauges move **relative to your eyes**, not just the scenery moving around a fixed dashboard. Press **C** on desktop or tap **Camera** until you are in the cabin.

The floor now carries twist through short boxed sections. Changing direction on dry pavement no longer creates a spurious roll couple inside the suspension links. The sedan still banks, slides, crushes and can tip when physically tripped. It is an original simulation, not BeamNG's engine. [R8 vs. R9 results and limits (по-русски)](docs/R9.md) · [Vehicle-system audit](docs/R9-REFERENCE.md) · [Player-entry checks](docs/R9-ENTRY.md).

### R8: two cars in contact

A slow shunt should move the other car, not let its wheel or cabin disappear inside the first one. Opposing panel edges and the exposed bumper reinforcements now load the sedan's actual deforming masses. The stronger fast test still permanently crumples both front ends. Small areas of trim can still overlap; this is not a continuous, zero-penetration solver. [What changed and what we measured](docs/R8.md).

### R7: car-to-car impact performance

A second sedan still wakes, exchanges impulses through its actual panels and tyres, takes permanent damage, and can be pushed or driven away. R7 cuts the cost of checking repeated contact and updating both damaged body meshes. It does not lower resolution or swap in a rigid collision box. On a device that cannot keep up, long physics catch-up bursts yield to drawing and input; the optional [FPS meter](https://s4-proving-ground.leonid-farm.workers.dev/?fps=1) now reports simulation speed separately. [Measured before/after, physics equivalence and limits](docs/R7.md).

### R6: sandbox and damaged-run performance

Start driving immediately, or set up your first car on the welcome screen. **Free flight** (**V**) leaves the car in the world. Fly to a clear patch and point in the direction the new car should face: **Spawn here** puts it on the ground directly below you. A red footprint means the car would overlap another vehicle or an obstacle. **Setup** (**B**) offers real drivetrains, engine curves, tyres and paint before placement. The old station and run-up selectors are gone; all areas are still physically connected.

Use **Fleet** (**G**) to compare setups and measured damage side by side, drive a particular car or confirm its removal. **J** cycles cars. Switching does not fix a wreck, forget its setup, halt a moving car, or reset the world. Remove all the cars and you can still fly around and spawn again. The fleet is local to the current session, not multiplayer; reloading the page creates a new session.

Free flight: **WASD** or **arrows** move across the ground, **E/Q** move up/down and **Shift** moves faster. Drag to look. Phones have a round movement stick, separate height buttons, and a free camera swipe area. The spawn marker always follows the observer, not the mouse cursor.

[Performance protocol, measurements and remaining limits](docs/R6.md) · [phone: free flight](docs/s4-r6-flight.jpg) · [phone: comparing two cars](docs/s4-r6-fleet.jpg). Optional on-device [FPS meter](https://s4-proving-ground.leonid-farm.workers.dev/?fps=1) is entirely local.

The initial display resolution is fixed by default, including after impacts. For a GPU-limited device you may opt into **Pause → Environment → Adaptive resolution**. Turning it off immediately restores the initial resolution.

### R5: why the original crash cell felt too hard

[Изменения и проверка (по-русски)](docs/R5.md) · [Разбор конструкции](docs/R5-AUDIT.md) · [Crash laboratory: measured before/after](docs/R5-LAB.md) · [Numerical methods](docs/R5-NUMERICS.md) · [Dynamics and broken running gear](docs/R5-DRIVE.md) · [Physics debug / JSON recording](docs/R5-DEBUG.md).

Press **X** (on a phone, **Frame**) to hide the bodywork and inspect the actual masses, connecting members, mount loads, contacts and forces. The crash laboratory compares the same sedan against the same physical wall from 10 to 200 km/h. The figures belong to this model, not to a certified real-world crash test.

### Choose your S4

Open **Setup** before entering the sandbox or while flying. The pause menu can also save a preset for the next car. Pick front-, rear- or all-wheel drive; a 1.8 L touring, 2.4 L sport or 2.0 L turbo engine; road or drift tyres; and one of six body colours. **Spawn** in flight adds a separate vehicle; **Save setup** keeps the draft for later. Opening the garage or cancelling a draft leaves the current car alone. Repair keeps the chosen setup; the last accepted build is saved in this browser.

![Vehicle setup: a turbo AWD sedan on drift tyres](docs/s4-garage.jpg)

The choices are not skins on a fixed car. FWD/RWD send torque only to the selected axle; AWD splits it 45% front / 55% rear with both axles intact. The engines have separate torque curves and shift points. The drift package retains front grip and uses a higher-pressure, lower-grip rear pair. Paint follows the physical body panels, even after they detach.

### Drive

| | Desktop | Touch |
|---|---|---|
| Forward / reverse | W / S or ↑ / ↓ | Gas / Brake |
| Steer | A / D or ← / → | Drag the wheel |
| Handbrake | Space | Handbrake |
| Driver / hood / chase | C | Camera |
| Look | Drag | Swipe outside the controls |
| Repair / pause | R / Esc | Repair / Pause |
| Inspect / show structure | F / X | Inspect (magnifier) / Frame |
| Lights / dusk | L / N | Lights menu |
| Left / right / hazard | < / > / / (comma, period, slash keys) | Lights menu |

The second pedal first brakes forward travel, then engages reverse if held near rest. Gas does the opposite when reversing. There is no separate reverse switch. Brake lamps use actual service braking, not the label of the button; reversing lights use the selected gear.

![Real light pools on the same road, off, dipped and high beam](docs/s4-lamps.jpg)

### Four bays

- **Barrier:** acceleration starts from rest. Fly to a short or long run-up of your own choosing, spawn facing the barrier, and inspect the deformation after impact. The dashed frame is the original geometry; front crush is the change in distance between physical front and firewall stations.
- **Suspension:** drive the alternating ripples and the ramp. No animation sets the wheel travel.
- **Free drive:** start on dry asphalt, wet asphalt, gravel or grass. Cross the boundary to change grip; the road under each tyre determines it.
- **Glass:** drive straight at an instrumented swing head. The windshield can keep its star around the point of contact. The side-window lane lets you see tempered glazing crack, granulate and leave an opening. Other windows respond to their own loads, not a global crash effect.

Open **Widgets** to show, hide or resize the analog speed/RPM cluster, compact digital speed, top-down damage map and status feed. **Arrange** moves the boxes. Layouts are saved in this browser, with separate spaces for desktop and both phone orientations.

**Pause → Environment** changes time of day, the position and colour of the sun, shadows, fog and the car’s actual gravity. Try a Moon-like 0.15× Earth setting on the ramp, or switch to night and compare dipped and high beams. A day takes three minutes if you turn on the accelerated clock; pause stops it.

![Driver's view](docs/s4-cockpit.jpg)

[Widget layout editor](docs/s4-widgets.jpg) · [Environment at night](docs/s4-environment.jpg) · [Touch controls](docs/s4-phone.png) · [Laminated windshield after an impact](docs/s4-glass.jpg)

### What is simulated

* 1,350 kg, including the moving wheels and tyres. The body uses deforming mass points and structural links; separate fold constraints retain permanent creases. The 960 Hz solver and 120 Hz driving ticks are independent of display refresh. Rendering interpolates real point positions; it never pushes display positions back into the solver.
* Six independently monitored windows. Bonded laminated glass and tempered glass fail differently. The falling granules are a bounded visual approximation, not individually simulated shards.
* Physical panel and chassis surfaces can react against each other, even after an assembly separates. A detached hood falling onto the roof now lands on the car instead of passing through to the ground. This is a node-on-panel approximation, not collision detection for every decorative polygon.
* Sound is generated locally: four-cylinder combustion, intake, road, tyres, loose parts and metal/glass impacts. The browser unlocks Web Audio on the Start gesture. Pausing or hiding the game mutes every bus.

This is an independent simulation, **not a BeamNG.drive port**. There is no source or art from that game. This version simulates contact between fleet cars using their physical mass points and structural surfaces, not every decorative polygon. It does not include AI traffic, exhaustive self-collision of every mesh/fold, soft soil, hydroplaning, ABS/ESC or validation against a real sedan. Weak devices can fall behind real time; touch-emulated Chromium is not a benchmark of any particular phone.

[Garage, contact and attachment tests](docs/R4.md) · [Physics / official references](docs/PHYSICS.md) · [Handling and frame pacing](docs/ROAD-TESTS.md) · [Body attachment and crush](docs/SHELL-TESTS.md) · [Rendered damage](docs/VISUAL.md) · [Vehicle validation](docs/VALIDATION.md) · [Glazing tests](docs/GLASS-TESTS.md)

### Build and test

From this directory (Node 20+):

~~~sh
npm ci
npm run dev         # http://127.0.0.1:4179/
npm test            # component and integration regressions
npm run bench       # complete physical vehicle, no renderer
npm run build       # self-contained site in dist/
npm run pack        # deterministic playable ZIP + per-file SHA-256, Python 3
npm run pack:source # complete editable source, reports and tests (no node_modules)
~~~

For the downloaded game, extract the ZIP, run `python -m http.server 8000` **inside the extracted folder**, then open http://127.0.0.1:8000. Opening index.html directly is not equivalent to serving its ES module. Cloudflare Workers Static Assets configuration is supplied. The ZIP includes the complete Three.js MIT notice.

Browser checks exercise the actual compiled game through keys and independent touch pointers; `?inspect=1` exposes an optional read-only diagnostic view.

~~~sh
python -m pip install playwright pillow numpy
python -m playwright install chromium
python tests/r6-sandbox-browser.py desktop portrait landscape
~~~

Earlier R4/R5 browser tours that explicitly select a numbered station are archived historical protocols for those releases; the R6 entry test navigates the sandbox itself. The physical unit and lab fixtures still address the exact same locations directly.

