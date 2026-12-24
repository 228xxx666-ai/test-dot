# Inter-car solver: R6 → R7

Only `src/fleet-contacts.js` changed in this subsystem. No change to speculative horizon, frequency, allowed group pairs, physical radii, live/torn material, friction, impulse law, sleep policy, or impulse ordering. Packed double-precision swept boxes and conservative candidate bitsets replace repeated full scans. A group plan is rebuilt if *any* member's exact swept box exits its stored envelope; this envelope is never itself used as a contact. Plans are weakly keyed by the other physical group. Every retained candidate still passes its exact current AABB and physical narrow phase.

## Measurements and equivalence

Node v24.24.0, interleaved R6/R7, same actual fleet entry and substeps. Timings are monotonic wall milliseconds per 1/120-s tick on a shared cloud host, **not displayed FPS**. The first-15 and pushing phases are small samples with load-sensitive tails; use the browser A/B for user-facing frame performance.

- **Loaded rear-end collision (12 m/s seeded speed, continued throttle):** 458 measured ticks. Inter-car coordination outside both physical integrators: p50 **4.823 → 1.696 ms**, p95 **10.955 → 2.496 ms**. Whole tick: p50 **8.630 → 5.040 ms**, p95 **20.747 → 13.006 ms**.
- R6 and R7 each accumulated **165,235** inter-car impulses (98,194.22616951684 N·s). The complete mass coordinates and velocities, beam rest lengths and breaks, self contacts, glass, impact records, sleep states and fleet counters matched at all 19 checkpoints. Yielded members: 154 + 128; broken members 1 + 1; guards 0.
- **Pedals from rest, then brake and reverse (no seeded velocities):** peer-coordination p50 R6 → R7 in ms: approach 0.029 → 0.031; first 15 impact ticks 2.012 → 1.476; pushing 3.947 → 1.478; braking/reversing while near 2.349 → 0.726; after broad-phase separation 0.033 → 0.029. Whole-tick p50 while braking/reversing near: 6.763 → 4.610 ms.
- The other car woke on tick 186; first actual peer impulse at 189; last at 532. At 720 the centres were 10.124 m apart, no pair work or impulses. There were 61,101 peer impulses and 75 + 93 yielded members. State digests matched R6 at all 15 checkpoints, including the final one; no guards. This demonstrates separation in a moderate collision, not that any severely interlocked wreck will always uncouple.
- **Candidate counts** on the gentle run (one 480-Hz solve pass each). At tick 219: the baseline traversal had 8,425 face + 8,627 node slots, the conservative plan retained 2,180 + 734, exact bounds overlapped for 1,098 + 134. At tick 240: 8,033 + 9,293 → 1,847 + 697 (85.3% fewer tested slots), 745 + 80 exact box overlaps. At tick 720: 0 → 0. Slots and box overlaps are neither final narrow-phase contacts nor impulses.

## Regression and reproduction

```
node --test --test-concurrency=1 tests/fleet.test.mjs tests/r7-contacts.test.mjs
node tests/r7-contacts-ab.mjs <R6-game-source>
node tests/r7-contacts-phases.mjs <R6-game-source>
```

13/13 tests passed. New targeted cases cover late bitset indices (sphere/facet and sphere/sphere), reopening/repair, a broken material edge and a separated material island, swept fast debris outside its chassis, exact momentum transfer, and separating masses with overlapping padded bounds. Untouched fleet tests additionally cover sleep/wake, damage, no tunnel and 960-Hz world coordination.

Raw proof: [loaded impact](R7-intercar-push-exact.json), [pedal-driven contact](R7-intercar-pedals-exact.json). Final pedal-run physical-state digest shared by both revisions: `3f2298420e1743adfd68f8499c58082846dd79ba3ead325be92825ff1f5f4267`.
R6 solver SHA-256: `467fb8d81e5be224aaeed86711d558d5227fe29c347561e1985b6a7303d51ca3`. R7 solver SHA-256: `a8a6497ffd8cd34173c163020276862ab5249fbd7a6b9de6e679dfc025259857`.
