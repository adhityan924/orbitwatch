"""Read-only, loopback-only gateway for the OrbitWatch viewer."""

import csv
import json
import math
import mimetypes
import os
import re
import threading
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from time import monotonic
from urllib.error import URLError
from urllib.parse import parse_qs, quote, urlencode, urlsplit
from urllib.request import Request, urlopen

ADDRESS = ("127.0.0.1", 3014)
HOST = f"{ADDRESS[0]}:{ADDRESS[1]}"
ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
AU = 149597870.7
CAD = "https://ssd-api.jpl.nasa.gov/cad.api"
SBDB = "https://ssd-api.jpl.nasa.gov/sbdb.api"
HORIZONS = "https://ssd.jpl.nasa.gov/api/horizons.api"
VERSIONS = {CAD: "1.5", SBDB: "1.3", HORIZONS: "1.2"}
SERIAL = threading.Lock()
retry_after = 0.0


def load_contact():
    value = os.environ.get("ORBITWATCH_CONTACT")
    if value is None:
        try:
            value = (ROOT / ".contact").read_text(encoding="ascii").removesuffix("\n")
        except (OSError, UnicodeError):
            return ""
    domain = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?"
    if len(value) > 254 or not re.fullmatch(rf"[\w%+-]+(?:\.[\w%+-]+)*@(?:{domain}\.)+[A-Za-z]{{2,63}}", value, re.ASCII):
        return ""
    return value


CONTACT = load_contact()


class DataError(Exception):
    def __init__(self, message, status=502):
        super().__init__(message)
        self.status = status


def request_jpl(endpoint, **params):
    global retry_after
    if monotonic() < retry_after:
        raise DataError("JPL is temporarily unavailable. Try again in a minute.", 503)
    url = endpoint + "?" + urlencode(params, quote_via=quote)
    request = Request(url, headers={"User-Agent": f"OrbitWatch/1.0 ({CONTACT})"})
    try:
        with urlopen(request, timeout=12) as response:
            doc = json.loads(response.read(3_000_000))
    except (URLError, OSError, ValueError):
        retry_after = monotonic() + 60
        raise DataError("Cannot reach JPL. Try a saved encounter or retry later.", 503) from None
    if not isinstance(doc, dict):
        raise DataError("JPL returned an unsupported data format.")
    if endpoint == SBDB and "object" not in doc:
        if str(doc.get("code")) == "200":
            raise DataError("No JPL match. Try a name or designation.", 404)
        if "list" in doc:
            raise DataError("Multiple matches. Enter a specific asteroid number.", 400)
    signature = doc.get("signature")
    if not isinstance(signature, dict) or signature.get("version") != VERSIONS[endpoint]:
        raise DataError("JPL returned an unsupported data format.")
    return doc


def date_string(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def approach(row, featured):
    # For contemporary encounters TDB leads UTC by about 69.184 s, assuming no new leap seconds.
    seconds = round((float(row["jd"]) - 2440587.5) * 86400 - 69.184)
    designation = row["des"]
    name = (row.get("fullname") or "").strip().split("(")[0].removeprefix(designation).strip()
    return dict(id=designation, name=name or designation, date=date_string(seconds),
                distance=round(float(row["dist"]) * AU, 3), speed=round(float(row["v_rel"]), 6),
                featured=featured)


def encounters(doc, featured=False):
    return [approach(dict(zip(doc["fields"], row)), featured) for row in doc.get("data", [])]


def track_center(record):
    iso = record.get("trackCenter", record["date"])
    return datetime.fromisoformat(iso.replace("Z", "+00:00"))


def vectors(record):
    center = track_center(record)
    span = timedelta(hours=12)
    step = 2 if record["distance"] < 100000 else 10
    des = record["id"]
    command = des if des.isdigit() else "DES=" + des
    result = request_jpl(
        HORIZONS, format="json", COMMAND=f"'{command};'", OBJ_DATA="NO", EPHEM_TYPE="VECTORS",
        CENTER="'500@399'", START_TIME=(center - span).strftime("'%Y-%m-%d %H:%M:%S'"),
        STOP_TIME=(center + span).strftime("'%Y-%m-%d %H:%M:%S'"), STEP_SIZE=f"'{step} m'",
        VEC_TABLE=1, CSV_FORMAT="YES", TIME_TYPE="UT", OUT_UNITS="KM-S", REF_PLANE="ECLIPTIC"
    )
    return parse_vectors(result["result"], record, step * 60)


def parse_vectors(result, record, step_seconds):
    header, marker, body = result.partition("$$SOE")
    if not marker or "$$EOE" not in body or not all(
        value in header for value in ("Earth (399)", "BODY CENTER", "Ecliptic of J2000.0", "KM-S", "JDUT")
    ):
        raise DataError("No Earth-centred path is available for this encounter.")
    lines = body.split("$$EOE")[0].strip().splitlines()
    samples = [[round((float(row[0]) - 2440587.5) * 86400), *(round(float(v), 3) for v in row[2:5])]
               for row in csv.reader(lines)]
    if not samples or any(len(p) != 4 or not all(map(math.isfinite, p)) for p in samples):
        raise DataError("Invalid trajectory data from JPL.")
    t = track_center(record).timestamp()
    mid = samples[len(samples) // 2]
    if (samples[0][0] != t - 43200 or samples[-1][0] != t + 43200 or mid[0] != t
            or any(b[0] - a[0] != step_seconds for a, b in zip(samples, samples[1:]))):
        raise DataError("JPL's trajectory does not cover the selected time window.")
    if ("trackCenter" not in record and
            abs(math.hypot(*mid[1:]) - record["distance"]) > max(10, record["distance"] * .001)):
        raise DataError("JPL's trajectory and encounter disagree. Try again after the next orbit update.")
    return samples


def details(record, sb):
    obj = sb["object"]
    if obj["des"] != record["id"]:
        raise DataError("The selected name and encounter identify different objects.")
    fields = {p["name"]: p["value"] for p in sb.get("phys_par", [])}
    elements = {p["name"]: p["value"] for p in sb["orbit"]["elements"]}
    orbit = {k: float(elements[k]) for k in ("a", "e", "i", "om", "w", "ma")}
    orbit["epoch"] = float(sb["orbit"]["epoch"])
    if not (0 <= orbit["e"] < 1 and orbit["a"] > 0 and all(map(math.isfinite, orbit.values()))):
        raise DataError("This viewer requires an elliptical orbit.")
    diameter = float(fields["diameter"]) * 1000 if fields.get("diameter") else None
    aliases = [s for s in re.findall(r"\(([^()]+)\)", obj["fullname"]) if s != obj["des"]]
    result = {**record, "diameter": diameter, "aliases": aliases,
              "className": obj["orbit_class"]["name"], "pha": obj.get("pha"), "orbit": orbit}
    if not diameter and fields.get("H"):
        scale = 1329000 * 10 ** (-float(fields["H"]) / 5)
        result["sizeRange"] = [round(scale / math.sqrt(a), 1) for a in (.25, .05)]
    result["samples"] = vectors(record)
    return result


def catalog():
    return {**json.loads((DATA / "catalog.json").read_text()), "online": bool(CONTACT)}


def half_hour(now):
    return now.replace(minute=now.minute // 30 * 30, second=0, microsecond=0)


@lru_cache(maxsize=1)
def recent_passes(slot):
    # Cover the rolling window through the next refresh, including the TDB offset.
    end = (slot + timedelta(days=30, minutes=32)).strftime("%Y-%m-%dT%H:%M:%S")
    return encounters(request_jpl(CAD, body="Earth", kind="a", sort="date", fullname="true",
                                  **{"date-min": slot.date(), "date-max": end, "dist-max": "10LD"}))


def upcoming():
    if not CONTACT:
        raise DataError("Live JPL search is disabled. Choose a saved encounter.", 404)
    with SERIAL:
        now = datetime.now(timezone.utc)
        rows = recent_passes(half_hour(now))
    start, end = date_string(now.timestamp()), date_string((now + timedelta(days=30)).timestamp())
    return {"asOf": now.date().isoformat(), "items": [r for r in rows if start <= r["date"] <= end]}


def normalize(value):
    return value.replace(" ", "").casefold()


def select_pass(rows, checked):
    future = [row for row in rows if row["date"] >= checked]
    if not future:
        raise DataError("No Earth pass within 0.5 AU in the next 80 years.", 404)
    cutoff = datetime.fromisoformat(checked.replace("Z", "+00:00")) + timedelta(days=30)
    end = date_string(cutoff.timestamp())
    soon = [row for row in future if row["date"] <= end and row["distance"] <= 10 * 384400]
    if soon:
        return min(soon, key=lambda row: row["date"])
    return min(future, key=lambda row: row["distance"])


def lookup(query, date=None, *, current=False, fresh=False):
    query = " ".join(query.split())
    if not re.fullmatch(r"[\w .()'’-]{1,60}", query) or not any(c.isalnum() for c in query):
        raise DataError("Enter a valid asteroid name or designation.", 400)
    if date is not None:
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", date):
            raise DataError("Use an encounter time from Upcoming.", 400)
        passes = upcoming()
        for item in passes["items"]:
            if item["date"] == date and normalize(query) in map(normalize, (item["id"], item["name"])):
                with SERIAL:
                    return live_pass(half_hour(datetime.now(timezone.utc)), current, **item)
        raise DataError("This pass is no longer listed. Refresh Upcoming.", 404)
    if current or fresh:
        if not CONTACT:
            raise DataError("Live JPL search is disabled. Choose a saved encounter.", 404)
        with SERIAL:
            return live_lookup(query.upper(), half_hour(datetime.now(timezone.utc)), current)
    saved_catalog = catalog()
    for item in saved_catalog["items"]:
        des, name = item["id"], item["name"]
        names = (des, name, des + name, *item["aliases"])
        if normalize(query) in map(normalize, names):
            saved = json.loads((DATA / (des.replace(" ", "") + ".json")).read_text())
            return dict(saved, snapshotDate=saved_catalog["asOf"])
    if not CONTACT:
        raise DataError("No saved match. Try a listed asteroid or enable JPL search in the server.", 404)
    with SERIAL:
        return live_lookup(query.upper(), half_hour(datetime.now(timezone.utc)), False)


@lru_cache(maxsize=64)
def metadata(query, slot):
    checked = date_string(datetime.now(timezone.utc).timestamp())
    return request_jpl(SBDB, sstr=query, **{"phys-par": 1, "full-prec": 1}), checked


@lru_cache(maxsize=32)
def live_pass(slot, current, **item):
    sb, checked = metadata(item["id"], slot)
    if current:
        item = dict(item, trackCenter=date_string(slot.timestamp()))
    return details(dict(item, checkedAt=checked), sb)


@lru_cache(maxsize=64)
def resolve(query, slot):
    sb, checked = metadata(query, slot)
    obj = sb["object"]
    if not obj["kind"].startswith("a"):
        raise DataError("This viewer supports asteroids only.", 404)
    end = slot.date() + timedelta(days=29220)
    cad = request_jpl(CAD, des=obj["des"], sort="dist", fullname="true",
                      **{"date-min": slot.date(), "date-max": end, "dist-max": "0.5"})
    return select_pass(encounters(cad), checked), sb, checked


@lru_cache(maxsize=64)
def live_lookup(query, slot, current):
    item, sb, checked = resolve(query, slot)
    if current:
        item = dict(item, trackCenter=date_string(slot.timestamp()))
    return details(dict(item, checkedAt=checked), sb)


def static_file(path):
    if path == "/":
        return ROOT / "index.html"
    if path in ("/index.html", "/style.css", "/app.js", "/orbit.js", "/globe.js", "/map.js"):
        return ROOT / path[1:]
    if re.fullmatch(r"/assets/[A-Za-z0-9][A-Za-z0-9_.-]+", path):
        return ROOT / path[1:]
    raise DataError("File not found.", 404)


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            target = urlsplit(self.path)
            foreign_request = self.headers.get("Sec-Fetch-Site") == "cross-site"
            if self.headers.get("Host") != HOST or (foreign_request and target.path.startswith("/api/")):
                raise DataError("Open OrbitWatch directly on its loopback address.", 403)
            if target.path == "/api/catalog":
                self.send_json(catalog())
            elif target.path == "/api/upcoming":
                self.send_json(upcoming())
            elif target.path in ("/api/asteroid", "/api/now"):
                params = parse_qs(target.query, keep_blank_values=True, max_num_fields=4)
                self.send_json(lookup(params.get("q", [""])[0], params.get("date", [None])[0],
                                      current=target.path == "/api/now", fresh=params.get("fresh") == ["1"]))
            else:
                file = static_file(target.path)
                if not file.is_file():
                    raise DataError("File not found.", 404)
                self.respond(file.read_bytes(), mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        except DataError as error:
            self.send_json({"error": str(error)}, error.status)
        except (OSError, KeyError, IndexError, TypeError, ValueError, OverflowError):
            self.send_json({"error": "Unable to load encounter data. Check the source and retry."}, 502)

    def send_json(self, payload, status=200):
        self.respond(json.dumps(payload, allow_nan=False).encode(), "application/json", status)

    def respond(self, body, content_type, status=200):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store" if content_type == "application/json" else "no-cache")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(body)


if __name__ == "__main__":
    with ThreadingHTTPServer(ADDRESS, Handler) as httpd:
        print(f"OrbitWatch at http://{HOST}/", flush=True)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
