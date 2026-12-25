# OrbitWatch

How close is an asteroid **right now**, and how close will it come? OrbitWatch puts those two answers on one interactive map. Search by name or designation, rotate the Earth, follow the asteroid around the Sun and replay the encounter.

![2026 YO1 tracked at the current UTC time with its upcoming miss distance and estimated diameter](docs/now.jpg)

## Run locally

From this directory, run the following command with Python 3.9 or newer.

```sh
python3 server.py
```

Open [OrbitWatch](http://127.0.0.1:3014/). Stop with Control-C. The app includes its JavaScript, textures, font and **14 saved JPL encounters**. No installation, API key, build step or database is needed. The server binds only to the local computer.

**Enable live tracking.** Before starting the server, put a contact email on one line in a private file named `.contact` in this directory, or set the `ORBITWATCH_CONTACT` environment variable. The server sends that address to JPL in its User-Agent header under [JPL’s fair-use policy](https://ssd-api.jpl.nasa.gov/doc/index.php). Keep the file out of repositories and shared archives. An empty environment variable forces offline mode.

## A 30-second demo

1. Open the app. With live tracking enabled, it finds the next close pass. Compare the changing **Distance from Earth** with the **Miss distance** for the encounter. Check the UTC timestamp under the view selector.
2. Search for **Apophis** and switch to **Solar system**. The amber marker follows the position at the selected time. The ellipse shows an approximate orbit.
3. Choose **Earth view** and **Closest approach**. Drag the timeline back an hour, play at 900× and toggle **Earth enlarged** to see the true scale. Select **Now** to return to the current time.

Offline, open the [saved Apophis replay](http://127.0.0.1:3014/?id=99942&mode=saved). Press / to search, R to reset the camera, or tap the summary on a [phone](docs/mobile-live.jpg).

| Apophis in the solar system | The April 2029 encounter |
| --- | --- |
| ![Apophis at its December 2026 position](docs/orbit-now.jpg) | ![Apophis at a predicted 38,011 km from Earth's centre](docs/flyby.jpg) |

## How it works

Three JPL sources answer different questions. Close Approach Data selects the encounter. The Small-Body Database supplies orbital elements and physical data. Horizons supplies positions relative to Earth. The server checks object identity, units, coordinate frame, timestamps and coverage before returning a track.

- **Two clocks.** Now interpolates a 24-hour track at the current UTC time once a second. Replay requests a different track centred on the encounter. Both maps and the inspector share the same selected time. Positions are computed from JPL predictions. They are not direct telescope readings.
- **Bounded requests.** The Python gateway serializes upstream requests, reuses results within each UTC half hour and backs off after errors. The visible Now view checks for updates at the next half hour. A failed refresh shows a warning. Saved replays remain available when offline.
- **Rendering.** Three.js draws the textured globe and an illustrative asteroid. Canvas draws the orbit projections and charts. Sky direction is measured from Earth’s centre. The map cannot identify a surface impact site. The diameter field distinguishes a published value from a brightness-based estimate.

See [data assumptions and limitations](DATA.md) and [design decisions](DESIGN.md).

## How accurate is the interpolation?

The test removes alternate points from each saved Horizons track and reconstructs those positions from the remaining samples. It measures three-dimensional distance to each withheld point. Root-mean-square error gives larger misses more weight.

| Data set | Withheld points | Linear interpolation | Cubic interpolation |
| --- | ---: | ---: | ---: |
| Apophis | 360 | 642.15 m | 1.64 m |
| All 14 encounters, including Apophis | 1,296 | 352.73 m | 8.17 m |

Cubic interpolation reduced error on all 14 tracks. The pooled result weights each point equally. Apophis has more samples because its pass is close. This experiment measures reconstruction of the saved JPL solutions. It cannot establish the uncertainty of future asteroid positions.

## Verification

Run both suites offline from this directory. The second command needs Node 22.12 or newer for tests only.

```sh
python3 -m unittest -v
node --test orbit.test.mjs
```

On 23 December 2026 UTC, 14 Python tests and 6 JavaScript tests passed offline. The tests cover the half-hour cache boundary, exact pass selection, invalid input, timeouts, source checks, coordinate transforms, orbital bounds and the interpolation benchmark.

Both sparse tracks and malformed source responses now fail before display. Automatic fallback to a saved replay preserves the original error message. That message still needs a browser check.

In the earlier in-app browser session, a live search and the Upcoming list identified the same 2026 YO1 encounter. The [desktop capture](docs/now.jpg) shows 1,195,955 km at 09:18:42 UTC on 22 December 2026. Replay showed 958,652 km on 23 December at 18:43:14 UTC. Returning to Now resumed the moving track. The browser checks included desktop and phone-sized viewports, playback, search, zoom and rotation. The saved snapshot is dated 22 December 2026. Its Upcoming list empties as those events pass.

## Science and credits

[Close Approach Data](https://ssd-api.jpl.nasa.gov/doc/cad.html) provides encounters. [JPL Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons.html) supplies Earth-centred positions. [Small-Body Database](https://ssd-api.jpl.nasa.gov/doc/sbdb.html) supplies orbital and physical parameters. [JPL usage rules](https://ssd-api.jpl.nasa.gov/doc/index.php) apply. Orbits and dates are estimates which can change. Consult [CNEOS](https://cneos.jpl.nasa.gov/) for official information.

[Three.js r160](https://github.com/mrdoob/three.js/tree/r160) is distributed under its [MIT license](assets/three.LICENSE.txt). [Solar System Scope](https://www.solarsystemscope.com/textures/) textures used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Earth maps were resized and combined by the Three.js example authors. The star background and fictional Eris surface are used for visual context. The rock and illumination are artistic representations.

[Geist](https://github.com/vercel/geist-font) is distributed under the [SIL Open Font License](assets/geist.LICENSE.txt). [JPL approximate positions](https://ssd.jpl.nasa.gov/planets/approx_pos.html) provides the planetary coefficients and equatorial rotation.

## Browser check on port 3014

The [live view](docs/port-live.jpg) loaded a JPL track for 2026 YO1. Searching for Apophis, switching to [Solar system](docs/port-solar.jpg) and returning to Earth preserved the selection. The closest-approach replay displayed 38,011 km on April 13, 2029. Play, pause, zoom, [phone layout](docs/port-mobile.jpg) and returning to Now were exercised.
