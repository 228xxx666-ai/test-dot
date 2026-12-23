# Rear bodywork and mirror mounts

The mirror weighs 1.5 kg and is carried by a three-foot pedestal on its front door. It has no connection to a world-space target: it can travel with a detached door, or its own foot can tear away under local prying load. Which side was hit matters. The 14 kg deck lid is held by two hinges and a centre latch, with finite-load locating pads and unilateral bump stops. Both 13 kg rear quarters are attached to the sill, pillar base, apron and wheelhouse at multiple flanges. Away from the flanges, the deck and wheel-arch sheet can yield and retain curvature. These are physical masses, forces and material changes, not animation offsets.

## Repeat the measurements

```sh
node tests/mount-r4.bench.mjs
node tests/mount-r4.bench.mjs /path/to/old-checkout/s4-proving-ground
node --test tests/mount-r4.test.mjs
```

The baseline is Git commit `ac89e52c4321d473331dcb1d0145a62807bd908e`. The car is held on the game's asphalt for three seconds, then a separate car drives across the actual corrugation lane. Its wheels sample terrain up to 160 mm high. Markers are located against independent nearby triangles on the door or chassis, not against the simulated fastener's own target. Values below are *maximum* deviation from unloaded design position across both sides and all sampled frames, not distances from world origin.

| Part | At rest: R3 → R4 | Corrugations: R3 → R4 |
| --- | ---: | ---: |
| Mirror | 465 → 2.4 mm | 467 → 12 mm |
| Rear quarter | 15 → 0.4 mm | 48 → 1.6 mm |
| Deck lid | 8.3 → 2.0 mm | 215 → 7.4 mm |

No broken members or detached parts on either road run. Speed alone must not trigger damage. The rear-impact sled is initialized at 10 or 42 km/h against a flat wall, with real vehicle mass, contact, suspension and tyre slip. After 1.7 seconds, the 10 km/h tap leaves the lid and rail within 1 mm of their original length. In the 42 km/h run, R3's rear rail shortened about 56 cm but its lid only 4 cm. R4's rail and lid shorten together; the lid retains roughly 40 cm of shortening, the local beams in both quarter panels have yielded, the lid and quarters remain attached, and the two mirrors keep their fasteners. The test samples physical coordinates and permanent material strain rather than damage percentages.

The isolated sideswipe rig uses the actual outer edge of the game's Barrier 01. The body is deliberately offset so the collision query records contact with *only* the left mirror shell. In this fixed alignment it stays attached at 10 km/h; at 20 and 45 km/h it detaches as one connected housing. The door and the other mirror retain every mounting. These are particular test cases for a fictional vehicle, not thresholds or crash-safety predictions for real vehicles.

The general spring/damper and grouped-fastener principle is described in the official [BeamNG modding documentation](https://documentation.beamng.com/modding/vehicle/sections/beams/). The geometry, material constants, contacts, tests and implementation in S4 are independent; these checks establish regression behaviour, not simulator or real-car equivalence.
