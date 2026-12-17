#!/usr/bin/env python3
"""Validation tests for the Observatory snapshot. Run: python3 scripts/test_snapshot.py"""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from ingest_fbi_hate_crime import rate_per_100k, split_multi, validate  # noqa: E402

SNAPSHOT = Path(__file__).parent.parent / "apps/web/data/hate-crime-snapshot.json"


class RateMath(unittest.TestCase):
    def test_rate(self):
        self.assertAlmostEqual(rate_per_100k(100, 1_000_000), 10.0)
        self.assertAlmostEqual(rate_per_100k(0, 500_000), 0.0)
        self.assertAlmostEqual(rate_per_100k(1, 3), 33333.333, places=3)

    def test_rate_rejects_bad_population(self):
        with self.assertRaises(ValueError):
            rate_per_100k(1, 0)

    def test_split_multi(self):
        self.assertEqual(split_multi("Anti-Arab;Anti-Islamic (Muslim)"),
                         ["Anti-Arab", "Anti-Islamic (Muslim)"])
        self.assertEqual(split_multi(""), [])
        self.assertEqual(split_multi("Anti-Jewish"), ["Anti-Jewish"])


class Snapshot(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.snap = json.loads(SNAPSHOT.read_text(encoding="utf-8"))

    def test_validate_passes(self):
        self.assertEqual(validate(self.snap), [])

    def test_all_states_plus_dc_each_year(self):
        for year in self.snap["years_covered"]:
            abbrs = {s["abbr"] for s in self.snap["years"][str(year)]["states"]}
            self.assertEqual(len(abbrs), 51)
            self.assertIn("DC", abbrs)
            self.assertIn("NE", abbrs)  # FBI NB normalized
            self.assertNotIn("NB", abbrs)

    def test_2025_reconciles_to_fbi_published(self):
        y = self.snap["years"]["2025"]
        self.assertEqual(y["national_incidents_all_geographies"], 10881)
        self.assertEqual(
            y["incidents_50_states_plus_dc"]
            + sum(y["incidents_other_geographies"].values()), 10881)

    def test_anti_islamic_and_anti_arab_separate(self):
        for year in self.snap["years_covered"]:
            y = self.snap["years"][str(year)]
            self.assertEqual(y["anti_islamic_muslim_incidents"],
                             y["bias_counts"]["Anti-Islamic (Muslim)"])
            self.assertEqual(y["anti_arab_incidents"],
                             y["bias_counts"]["Anti-Arab"])
            # Religion category contains Anti-Islamic; race/ethnicity
            # category contains Anti-Arab (checked via category totals
            # being at least the individual bias count).
            self.assertGreaterEqual(y["bias_category_counts"]["Religion"],
                                    y["anti_islamic_muslim_incidents"])
            self.assertGreaterEqual(
                y["bias_category_counts"]["Race / Ethnicity / Ancestry"],
                y["anti_arab_incidents"])

    def test_bias_counts_may_exceed_incidents(self):
        # Multiple-bias incidents: summed motivations >= incidents.
        y = self.snap["years"]["2025"]
        self.assertGreaterEqual(sum(y["bias_counts"].values()),
                                y["national_incidents_all_geographies"])
        self.assertGreater(y["multiple_bias_incidents"], 0)

    def test_provenance_present(self):
        p = self.snap["provenance"]
        for key in ("primary_source", "participation_source",
                    "population_source", "methodology", "limitations"):
            self.assertIn(key, p)
        self.assertTrue(p["primary_source"]["sha256"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
