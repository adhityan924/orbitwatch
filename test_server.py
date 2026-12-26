import math
import os
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

import server


def setUpModule():
    offline = patch.object(server, "urlopen", side_effect=AssertionError("Network disabled in tests"))
    offline.start()
    unittest.addModuleCleanup(offline.stop)


class ConfigurationTests(unittest.TestCase):
    @patch.dict(os.environ, clear=True)
    @patch.object(server, "ROOT")
    def test_contact_source_and_validation(self, root):
        file = root.__truediv__.return_value
        file.read_text.return_value = "operator@example.org\n"
        self.assertTrue(server.load_contact())
        for value in ("", "no-domain", "é@example.org", "a@example.org\nX: y", "a@-invalid.com"):
            os.environ["ORBITWATCH_CONTACT"] = value
            self.assertFalse(server.load_contact())
        os.environ["ORBITWATCH_CONTACT"] = "operator+dev@example.org"
        self.assertTrue(server.load_contact())
        file.read_text.assert_called_once()


class SnapshotTests(unittest.TestCase):
    def test_all_paths_center_on_closest_approach(self):
        for item in server.catalog()["items"]:
            with self.subTest(asteroid=item["id"]):
                record = server.lookup(item["id"])
                self.assertEqual({key: record[key] for key in item}, item)
                track = record["samples"]
                mid = len(track) // 2
                step = 120 if item["distance"] < 100000 else 600
                self.assertEqual(track[-1][0] - track[0][0], 86400)
                self.assertTrue(all(b[0] - a[0] == step for a, b in zip(track, track[1:])))
                self.assertEqual(server.date_string(track[mid][0]), item["date"])
                radii = [math.hypot(*point[1:]) for point in track]
                self.assertEqual(min(radii), radii[mid])
                self.assertAlmostEqual(radii[mid], item["distance"], delta=max(1, item["distance"] * 5e-6))
                speed = math.dist(track[mid-1][1:], track[mid+1][1:]) / (2 * step)
                self.assertAlmostEqual(speed, item["speed"], delta=.001)

    def test_saved_names_and_designations(self):
        for query in ("apophis", "99942", "99942 Apophis", "2004mn4"):
            self.assertEqual(server.lookup(query)["id"], "99942")
        self.assertEqual(server.lookup("  2026   yp ")["id"], "2026 YP")

    @patch.object(server, "CONTACT", "")
    def test_invalid_and_unknown_queries(self):
        for query, status in [("", 400), ("https://jpl.nasa.gov", 400), ("x"*61, 400), ("unknown", 404)]:
            with self.assertRaises(server.DataError) as error:
                server.lookup(query)
            self.assertEqual(error.exception.status, status)

    def test_static_paths_are_restricted(self):
        self.assertEqual(server.static_file("/").name, "index.html")
        for path in ("/.contact", "/server.py", "/assets/../server.py", "/assets/.hidden", "/data/catalog.json"):
            with self.assertRaises(server.DataError):
                server.static_file(path)


class JplTests(unittest.TestCase):
    def test_imminent_pass_wins_over_closer_distant_flyby(self):
        near = server.lookup("2026 YO1")
        later = {"date": "2058-12-23T12:39:09Z", "distance": 949006}
        rows = [later, near]
        self.assertIs(server.select_pass(rows, "2026-12-22T09:15:41Z"), near)
        self.assertIs(server.select_pass(rows, "2025-01-01T00:00:00Z"), later)
        self.assertIs(server.select_pass(rows, "2026-12-24T00:00:00Z"), later)
        with self.assertRaises(server.DataError):
            server.select_pass(rows, "2059-01-01T00:00:00Z")

    @patch.object(server, "CONTACT", "")
    @patch.object(server, "request_jpl")
    def test_offline_has_no_upcoming_calls(self, request):
        self.assertFalse(server.catalog()["online"])
        with self.assertRaises(server.DataError):
            server.upcoming()
        with self.assertRaises(server.DataError):
            server.lookup("2026 YP", "2026-12-27T10:04:07Z")
        with self.assertRaises(server.DataError):
            server.lookup("Apophis", current=True)
        with self.assertRaises(server.DataError):
            server.lookup("Apophis", fresh=True)
        request.assert_not_called()

    @patch.object(server, "CONTACT", "configured")
    @patch.object(server, "datetime")
    @patch.object(server, "request_jpl")
    @patch.object(server, "details")
    def test_live_pass_bypasses_saved_record_and_reuses_half_hour_cache(self, details, request, clock):
        self.addCleanup(server.recent_passes.cache_clear)
        self.addCleanup(server.live_pass.cache_clear)
        self.addCleanup(server.metadata.cache_clear)
        clock.fromtimestamp = datetime.fromtimestamp
        clock.now.return_value = datetime(2026, 12, 22, tzinfo=timezone.utc)
        request.return_value = {
            "fields": ["des", "jd", "dist", "v_rel"],
            "data": [["2026 YP", "2461401.920323138", "0.00363128811550881", "2.32212392172884"]]
        }
        self.assertTrue(server.catalog()["online"])
        request.assert_not_called()
        feed = server.upcoming()
        self.assertEqual(feed["asOf"], "2026-12-22")
        self.assertEqual(request.call_args.kwargs["kind"], "a")
        self.assertEqual(request.call_args.kwargs["dist-max"], "10LD")
        event = feed["items"][0]
        for _ in range(2):
            self.assertIs(server.lookup("2026YP", event["date"]), details.return_value)
        details.assert_called_once_with(dict(event, checkedAt="2026-12-22T00:00:00Z"), request.return_value)
        server.lookup("2026 yp", event["date"], current=True)
        self.assertEqual(details.call_args.args[0]["trackCenter"], "2026-12-22T00:00:00Z")
        self.assertEqual(details.call_args.args[0]["date"], event["date"])
        self.assertEqual(request.call_count, 2)
        self.assertEqual(request.call_args.args[0], server.SBDB)
        with self.assertRaises(server.DataError):
            server.lookup("2026 YP", "2026-12-27T10:04:08Z")
        with self.assertRaises(server.DataError):
            server.lookup("2026 YP", "")
        clock.now.return_value = datetime(2026, 12, 22, 0, 30, tzinfo=timezone.utc)
        server.upcoming()
        self.assertEqual(request.call_count, 3)
        clock.now.return_value = datetime(2026, 12, 27, 11, tzinfo=timezone.utc)
        self.assertEqual(server.upcoming()["items"], [])

    @patch.object(server, "CONTACT", "configured")
    @patch.object(server, "datetime")
    @patch.object(server, "request_jpl")
    @patch.object(server, "parse_vectors")
    def test_now_and_fresh_jump_use_separate_horizons_windows(self, parse, request, clock):
        self.addCleanup(server.candidate_passes.cache_clear)
        self.addCleanup(server.metadata.cache_clear)
        self.addCleanup(server.live_pass.cache_clear)
        clock.fromtimestamp = datetime.fromtimestamp
        clock.fromisoformat = datetime.fromisoformat
        clock.now.return_value = datetime(2026, 12, 22, 15, 44, 2, tzinfo=timezone.utc)
        saved = server.lookup("2026 YP")
        orbit = saved["orbit"]
        sb = {"object": {"des": saved["id"], "kind": "au", "fullname": "(2026 YP)",
                         "orbit_class": {"name": saved["className"]}},
              "orbit": {"epoch": orbit["epoch"], "elements": [{"name": k, "value": v} for k, v in orbit.items()]}}
        cad = {"fields": ["des", "jd", "dist", "v_rel"],
               "data": [["2026 YP", "2461401.920323138", "0.00363128811550881", "2.32212392172884"]]}
        responses = {server.SBDB: sb, server.CAD: cad, server.HORIZONS: {"result": ""}}
        request.side_effect = lambda endpoint, **params: responses[endpoint]
        live = server.lookup("2026 YP", current=True)
        self.assertEqual(request.call_args_list[0].kwargs["sstr"], "2026 YP")
        self.assertEqual(live["checkedAt"], "2026-12-22T15:44:02Z")
        self.assertEqual(live["trackCenter"], "2026-12-22T15:30:00Z")
        for field in ("date", "distance", "speed"):
            self.assertEqual(live[field], saved[field])
        self.assertEqual(request.call_args.kwargs["START_TIME"], "'2026-12-22 03:30:00'")
        self.assertEqual(request.call_args.kwargs["STOP_TIME"], "'2026-12-23 03:30:00'")
        self.assertIs(server.lookup("2026 yp", current=True), live)
        replay = server.lookup("2026 YP", fresh=True)
        self.assertNotIn("trackCenter", replay)
        self.assertEqual(request.call_args.kwargs["START_TIME"], "'2026-12-26 22:04:07'")
        self.assertEqual([c.args[0] for c in request.call_args_list],
                         [server.SBDB, server.CAD, server.HORIZONS, server.HORIZONS])
        clock.now.return_value = datetime(2026, 12, 22, 16, tzinfo=timezone.utc)
        self.assertEqual(server.lookup("2026 YP", current=True)["trackCenter"], "2026-12-22T16:00:00Z")
        self.assertEqual(request.call_count, 7)
        self.assertEqual(parse.call_count, 3)

    @patch.object(server, "CONTACT", "configured")
    @patch.object(server, "datetime", wraps=datetime)
    @patch.object(server, "request_jpl")
    @patch.object(server, "details", side_effect=lambda record, sb: record)
    def test_live_search_reselects_after_a_pass_in_the_same_half_hour(self, details, request, clock):
        for cache in (server.candidate_passes, server.metadata, server.live_pass):
            self.addCleanup(cache.cache_clear)
        request.side_effect = [
            {"object": {"des": "2026 YP", "kind": "au"}},
            {"fields": ["des", "jd", "dist", "v_rel"],
             "data": [["2026 YP", "2461401.920323138", "0.00363128811550881", "2.32212392172884"]]},
        ]
        clock.now.return_value = datetime(2026, 12, 27, 10, 4, 7, tzinfo=timezone.utc)
        live = server.lookup("2026 YP", current=True)
        self.assertEqual(live["date"], "2026-12-27T10:04:07Z")
        clock.now.return_value = datetime(2026, 12, 27, 10, 4, 8, tzinfo=timezone.utc)
        for mode in ({"current": True}, {"fresh": True}):
            with self.assertRaises(server.DataError) as error:
                server.lookup("2026 YP", **mode)
            self.assertEqual(error.exception.status, 404)
        self.assertEqual(request.call_count, 2)
        self.assertEqual(details.call_count, 1)

    def test_close_approach_units_and_epoch(self):
        row = {"des": "2026 YP", "jd": "2461401.920323138", "dist": "0.00363128811550881",
               "v_rel": "2.32212392172884", "fullname": "       (2026 YP)"}
        approach = server.approach(row, False)
        self.assertEqual(approach["date"], "2026-12-27T10:04:07Z")
        self.assertEqual(approach["distance"], 543232.97)
        self.assertEqual(approach["name"], "2026 YP")

    def test_apophis_horizons_excerpt(self):
        excerpt = """Earth (399) BODY CENTER Ecliptic of J2000.0 KM-S JDUT
$$SOE
2462239.906296297, A.D. 2029-Apr-13 09:45:04.0000, -2.241709769816101E+05, -1.398214329437307E+05, -7.054297103488720E+04,
2462240.406296297, A.D. 2029-Apr-13 21:45:04.0000, -1.910371747270226E+04,  3.230358890708960E+04,  6.032277225010130E+03,
2462240.906296297, A.D. 2029-Apr-14 09:45:04.0000,  2.416190850689113E+05,  1.103667480517629E+05,  6.503667716416612E+04,
$$EOE"""
        record = server.lookup("Apophis")
        self.assertEqual(server.parse_vectors(excerpt, record, 43200)[1], [1870811104, -19103.717, 32303.589, 6032.277])
        for wrong in ("KM-S", "Earth (399)", "$$EOE", "JDUT"):
            with self.assertRaises(server.DataError):
                server.parse_vectors(excerpt.replace(wrong, ""), record, 43200)
        with self.assertRaises(server.DataError):
            server.parse_vectors(excerpt, dict(record, distance=1000000), 43200)
        live = dict(record, trackCenter=record["date"], date="2030-01-01T00:00:00Z", distance=1000000)
        self.assertEqual(server.parse_vectors(excerpt, live, 43200)[1][0], 1870811104)
        with self.assertRaises(server.DataError):
            server.parse_vectors(excerpt, dict(live, trackCenter=live["date"]), 43200)

    @patch.object(server, "request_jpl")
    def test_missing_interior_samples_rejected_even_with_correct_endpoints_and_center(self, request):
        for name in ("Apophis", "2026 YP"):
            record = server.lookup(name)
            rows = [f"{t / 86400 + 2440587.5},,{x},{y},{z}" for t,x,y,z in record["samples"]]
            for samples in (rows, rows[::2]):
                request.return_value = {"result": "\n".join([
                    "Earth (399) BODY CENTER Ecliptic of J2000.0 KM-S JDUT", "$$SOE", *samples, "$$EOE"
                ])}
                if samples is rows:
                    self.assertEqual(server.vectors(record), record["samples"])
                else:
                    with self.assertRaisesRegex(server.DataError, "cover"):
                        server.vectors(record)

    @patch.object(server, "retry_after", 0)
    @patch.object(server, "urlopen")
    def test_unexpected_response_shape_is_a_data_error(self, fetch):
        for raw in (b"[]", b"null", b'{"signature":null}'):
            fetch.return_value.__enter__.return_value.read.return_value = raw
            with self.assertRaisesRegex(server.DataError, "unsupported"):
                server.request_jpl(server.CAD)

    @patch.object(server, "retry_after", 0)
    @patch.object(server, "urlopen", side_effect=TimeoutError)
    def test_timeout_stops_repeated_requests(self, fetch):
        for _ in range(2):
            with self.assertRaises(server.DataError) as error:
                server.request_jpl(server.SBDB, sstr="Icarus")
            self.assertEqual(error.exception.status, 503)
        fetch.assert_called_once()
