# OrbitWatch data

## Saved encounters

The 22 December 2026 snapshot contains 14 nominal flybys. The [JPL Close Approach Data API](https://ssd-api.jpl.nasa.gov/doc/cad.html) supplied eight Earth passes within ten lunar distances between 22 December 2026 and 21 January 2027. Six featured objects use each object's closest Earth pass within 0.5 AU through 1 January 2100. Distances are measured from Earth's centre. Predictions change as observations improve.

The [Small-Body Database](https://ssd-api.jpl.nasa.gov/doc/sbdb.html) supplies names, orbital elements, physical parameters and the potentially hazardous asteroid classification. This classification does not establish an impact probability. The solar view uses osculating elements at the given Julian epoch. Planetary perturbations can change the orbit substantially over decades.

Diameter is in metres. When JPL has only absolute magnitude H, the estimated range assumes geometric albedos of 0.25 and 0.05. The expression is 1,329,000 × 10^(−H/5) / √albedo. These endpoints illustrate the effect of surface reflectivity.

## Coordinate and time checks

[Horizons](https://ssd-api.jpl.nasa.gov/doc/horizons.html) supplies geometric Earth-centred vectors in the J2000 ecliptic frame. The sample array stores Unix seconds followed by x, y and z in kilometres. Samples span twelve hours either side of the selected time. The step is two minutes for objects with a nominal closest approach inside 100,000 km and ten minutes otherwise.

The gateway requires each timestamp to advance by the requested step. Valid endpoints and a correct midpoint alone could hide gaps in between. This matters because the timeline expects equally spaced samples.

The close approach API reports Julian days in barycentric dynamical time. Subtracting 69.184 seconds gives approximate UTC for this snapshot, assuming no new leap seconds. Times are rounded to seconds. Horizons and close approach data may come from different orbit solutions. For Apophis the closest sample is 38,011.34 km from Earth’s centre and the nominal encounter distance is 38,011.46 km. Across all saved encounters, the midpoint has the smallest sampled radius.

## Interpreting the views

Earth view rotates each pass into a common frame. The first axis points toward the asteroid at the centre of the track. This is the UTC half-hour boundary in Now mode and the closest approach in replay. The second follows the direction of travel in the plane of the pass. The camera fits both objects and enlarges Earth by default. True scale restores a 6,371 km Earth radius. The line and marker remain visible through the globe. A short direction arrow may extend beyond the plotted points when the entire track is smaller than the marker.

Sky position rotates the interpolated Earth-centred vector through the J2000 obliquity of 23.43928 degrees. Right ascension is displayed in hours and minutes and declination in degrees. The result gives a geometric direction from Earth's centre. A surface observer needs a location, parallax and apparent-position corrections.

The solar view uses [JPL tables 2a and 2b](https://ssd.jpl.nasa.gov/planets/approx_pos.html) for approximate planet locations, with the Earth-Moon barycentre representing Earth and the UTC date approximating the ephemeris date. The asteroid marker adds the Horizons vector to the displayed Earth position. The amber ellipse uses the Small-Body Database elements at their reference epoch. Its separation from the marker can grow as the orbit changes. Use Earth view for encounter geometry.

## Optional live tracking and search

The catalogue stays local. To enable online requests, set `ORBITWATCH_CONTACT` to a contact email before starting the server. If the variable is absent the server reads one email address from the local `.contact` file. Keep that file private and out of version control. An empty environment variable forces offline mode. Missing or malformed addresses also disable network access. [JPL fair use](https://ssd-api.jpl.nasa.gov/doc/index.php) requires identification and serial requests. The address goes to JPL in the User-Agent header. The browser receives only an `online` flag.

The server makes no requests at startup. `GET /api/catalog` returns the saved list and connectivity setting. `GET /api/upcoming` returns Earth passes by asteroids within ten lunar distances over the next 30 days. The server caches live results until the next UTC hour or half hour and filters the upcoming time window on each request. A failed network request triggers a minute of backoff. Local searches remain available.

`GET /api/now?q=99942` uses the Small-Body Database even for a saved asteroid. The response includes two separate clocks. `checkedAt` records when the server started the JPL lookup. `trackCenter` is the start of that UTC half hour. The samples cover a full day centred on `trackCenter`. The browser interpolates these positions at the current time. This is a calculated trajectory. No telescope readings stream into the viewer.

The fields `date`, `distance` and `speed` describe the selected encounter. A live search prioritizes the first pass within ten lunar distances in the next 30 days. Otherwise it selects the closest future Earth pass within 0.5 AU over the next 80 years. The current speed displayed in Now mode comes from the change in interpolated position over ten seconds. `GET /api/asteroid?q=99942&fresh=1` returns a replay centred on that pass. It reuses the live orbital and encounter data within the same cache window and requests separate Horizons samples. A normal search uses a saved match first and checks JPL for other names when enabled.

Each new live search checks the cached predictions against the current UTC time. For example, a pass at 10:04:07 UTC still qualifies at that second. At 10:04:08 the same search selects another qualifying pass or returns HTTP 404 if none remain. The original `checkedAt` time stays visible when the gateway reuses cached metadata.

To select an upcoming event, send its designation and exact UTC timestamp as `q` and `date` to `GET /api/asteroid` or `GET /api/now`. This uses the current list even if the object is saved locally. If a prediction changes or the event expires, refresh the list.

## Reproducing the snapshot

To reproduce a snapshot, use request_jpl with the close approach dates and limits above, sort by distance and include full names. Convert the rows with encounters. For each selected designation request the Small-Body Database with full precision and physical parameters. Pass the record to details to retrieve and check the Horizons vectors. Save each result under data using its designation without spaces and a .json extension. The catalogue contains the same fields except orbit and samples. Validate the set with the offline checks in README.md.
