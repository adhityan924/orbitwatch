# OrbitWatch visual design

The map is the product. The first view should look like a planetarium with precise instruments. Use a full-bleed star field with a dark navy tint. Keep the Earth photorealistic, large, sunlit from the upper left and framed against open space. Pair it with one warm amber trajectory, legible direction markers, a labelled target and fine distance guides. Keep Earth lighting and asteroid shape clearly illustrative. Never imply an impact location.

## Composition

- A compact Now control beside the view selector follows UTC. Label the active time mode, the last JPL check and estimated sizes. Replay controls leave Now mode. Preserve the selected asteroid across modes.

- Place a custom orbital mark and OrbitWatch wordmark at top left. Use one wide search field with a keyboard hint. Provide an upcoming approaches browser and a compact guide.
- Keep the Earth and Solar system switch close to the scene. Use compact camera controls, tooltips and a home position. Dragging rotates the view. Make the selected point easy to click or tap.
- In the right-side inspector emphasize the name, an irregular lit rock, closest distance and human-readable units. Use fine rules between facts. Provide a direct source link. Avoid a wall of cards.
- The timeline floats along the lower edge. Give it a precise time ruler, a clearly marked playhead, speed, play/pause and a way back to the closest approach. Pause by default. Give narrow screens a compact inspector that expands on request without obscuring the map.
- Use a restrained grotesque sans serif, tabular figures and small tracked labels. White names, silver-blue secondary text, thin translucent keylines, dark glass surfaces. Reserve amber for selection and clock. Use SVG line icons with real text alternatives. Keep all actions keyboard accessible, use explicit loading and error messages, and respect reduced motion.

## References

The source of interaction ideas is [Asteroid Watch](https://github.com/TheSoloHacker47/asteroid-watch). The globe reference is [Three.js Earth](https://threejs.org/examples/webgpu_tsl_earth.html). The scientific context comes from [NASA Eyes](https://eyes.nasa.gov/apps/asteroids/). The interface is original.

## Interaction details

Amber orbital ellipses frame the rotating rock inside its inspector. They are decorative framing around the illustration and have no effect on the trajectory or camera. Switching projection or opening a search result uses a short settling motion. Keep the actual Earth and orbital path clear.

## Map scale

Changing from Earth to Solar system sends a spiral of tiny streaks outward behind the grid. Switching back draws the streaks inward. They dissolve after 820 ms and never enter the trajectory calculation. The field has 240 streaks on a phone and 720 on larger screens. Reduced motion shows the result immediately.
