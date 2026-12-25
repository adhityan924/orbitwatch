# OrbitWatch

**How close is an asteroid now, and how close will it get?** A distance without a timestamp can make a flyby hard to interpret. I built OrbitWatch to put the predicted path, encounter time and distance on one clock.

[Explore the interactive replay](https://adhityan924.github.io/orbitwatch/) · [Run the live gateway](GUIDE.md) · [Data sources and assumptions](DATA.md)

![Earth and the predicted April 2029 Apophis encounter](docs/flyby.jpg)

## Follow Apophis

1. Search for **Apophis** or **99942**. Choose **Closest approach**. The saved JPL prediction puts it about 38,011 km from Earth's **center** on April 13, 2029.
2. Scrub back one hour. Press Play and watch the distance change. The predicted minimum stays fixed for this encounter.
3. Turn off **Earth enlarged** to inspect scale, then switch to **Solar system**. The same object stays selected while the frame of reference changes.
4. Search for **Bennu** and compare the shape and timing of its encounter.

The public demo uses 14 dated NASA JPL encounters. It does not query a live feed. Run the Python gateway locally for current positions and upcoming passes. All paths are predictions. OrbitWatch makes no impact-risk assessment.

## How it works

```mermaid
flowchart LR
  A[JPL close approaches] --> D[Python gateway]
  B[Small-Body Database] --> D
  C[Horizons vectors] --> D
  D --> E[Validated track]
  F[Saved encounters] --> E
  E --> G[One UTC clock]
  G --> H[Three.js globe]
  G --> I[Distance plot]
```

- **Python standard library** handles serial upstream requests, caching and input checks in [server.py](server.py).
- **JavaScript** interpolates between samples in [orbit.js](orbit.js). The tests remove positions and compare the reconstructed points with the withheld ones.
- **Three.js** renders the Earth view in [globe.js](globe.js). The rock surface and lighting are illustrations.

## Run and verify

```sh
python3 server.py
```

Open [the local tracker](http://127.0.0.1:3014/). No installation is needed. For live JPL requests, follow [the contact setup](GUIDE.md). Never commit your contact file.

Run `python3 -m unittest -v` and `node --test orbit.test.mjs` from this folder. See [validation, texture credits and licenses](GUIDE.md#science-and-credits) and [NASA's Center for Near-Earth Object Studies](https://cneos.jpl.nasa.gov/).

