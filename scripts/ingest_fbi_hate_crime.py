#!/usr/bin/env python3
"""Build the Community Safety Observatory static snapshot (Option A).

Downloads primary-source files and aggregates them into a versioned JSON
snapshot consumed by the Next.js app. Stdlib only.

Sources
-------
1. FBI Crime Data Explorer (CDE) downloadable hate-crime incident file
   (additional-datasets/hate-crime/hate_crime.zip) via the CDE signed-url
   endpoint. One row per reported incident; bias_desc / offense_name may
   contain ';'-separated multiple values.
2. FBI UCR participation file (ucr_participation_1960_2025.csv) for
   state agency-participation context.
3. U.S. Census Bureau NST-EST2025-ALLDATA.csv population estimates
   (2020-2025 vintage) for per-100,000 denominators.

Never fabricates: if a download or validation fails, the script exits
non-zero and writes nothing.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import sys
import urllib.parse
import urllib.request
import zipfile
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

YEARS = list(range(2020, 2026))
SIGNED_URL_ENDPOINT = "https://cde.ucr.cjis.gov/LATEST/s3/signedurl"
HATE_CRIME_KEY = "additional-datasets/hate-crime/hate_crime.zip"
PARTICIPATION_KEY = "additional-datasets/ucr/ucr_participation_1960_2025.csv"
CENSUS_URL = (
    "https://www2.census.gov/programs-surveys/popest/datasets/"
    "2020-2025/state/totals/NST-EST2025-ALLDATA.csv"
)
FBI_PRESS_RELEASE_URL = (
    "https://www.fbi.gov/news/press-releases/"
    "fbi-releases-2025-reported-crimes-in-the-nation-statistics"
)
# FBI-published 2025 headline figures (press release, 2026-08-14), used only
# as a reconciliation check / KPI provenance, never as computed data.
FBI_PUBLISHED_2025 = {
    "incidents": 10881,
    "offenses": 13026,
    "participating_agencies_hate_crime": 16791,
    "population_coverage_pct": 95.3,
    "publication_date": "2026-08-14",
    "source_url": FBI_PRESS_RELEASE_URL,
}

# FBI uses NB for Nebraska; FS = federal agencies, GM = Guam, etc.
STATE_NAMES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas",
    "CA": "California", "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware",
    "DC": "District of Columbia", "FL": "Florida", "GA": "Georgia",
    "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana",
    "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana",
    "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan",
    "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri", "MT": "Montana",
    "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire", "NJ": "New Jersey",
    "NM": "New Mexico", "NY": "New York", "NC": "North Carolina",
    "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon",
    "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina",
    "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah",
    "VT": "Vermont", "VA": "Virginia", "WA": "Washington",
    "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}
FBI_TO_USPS = {"NB": "NE"}

BIAS_CATEGORY = {}
for _b in [
    "Anti-Black or African American", "Anti-White", "Anti-Hispanic or Latino",
    "Anti-Asian", "Anti-American Indian or Alaska Native",
    "Anti-Native Hawaiian or Other Pacific Islander", "Anti-Arab",
    "Anti-Other Race/Ethnicity/Ancestry", "Anti-Multiple Races, Group",
]:
    BIAS_CATEGORY[_b] = "Race / Ethnicity / Ancestry"
for _b in [
    "Anti-Jewish", "Anti-Islamic (Muslim)", "Anti-Catholic", "Anti-Protestant",
    "Anti-Other Christian", "Anti-Sikh", "Anti-Hindu", "Anti-Buddhist",
    "Anti-Eastern Orthodox (Russian, Greek, Other)", "Anti-Jehovah's Witness",
    "Anti-Church of Jesus Christ", "Anti-Atheism/Agnosticism",
    "Anti-Other Religion", "Anti-Multiple Religions, Group",
]:
    BIAS_CATEGORY[_b] = "Religion"
for _b in [
    "Anti-Gay (Male)", "Anti-Lesbian (Female)", "Anti-Bisexual",
    "Anti-Heterosexual",
    "Anti-Lesbian, Gay, Bisexual, or Transgender (Mixed Group)",
]:
    BIAS_CATEGORY[_b] = "Sexual Orientation"
for _b in ["Anti-Transgender", "Anti-Gender Non-Conforming"]:
    BIAS_CATEGORY[_b] = "Gender Identity"
for _b in ["Anti-Female", "Anti-Male"]:
    BIAS_CATEGORY[_b] = "Gender"
for _b in ["Anti-Physical Disability", "Anti-Mental Disability"]:
    BIAS_CATEGORY[_b] = "Disability"


def rate_per_100k(incidents: int, population: int) -> float:
    if population <= 0:
        raise ValueError("population must be positive")
    return round(incidents / population * 100_000, 3)


def split_multi(value: str) -> list[str]:
    return [v.strip() for v in (value or "").split(";") if v.strip()]


def fetch(url: str, timeout: int = 120) -> bytes:
    req = urllib.request.Request(
        url, headers={"User-Agent": "CommunitySafetyObservatory/0.1 (+research)"}
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def signed_url(key: str) -> str:
    url = SIGNED_URL_ENDPOINT + "?" + urllib.parse.urlencode({"key": key})
    payload = json.loads(fetch(url, timeout=60))
    if key not in payload:
        raise RuntimeError(f"CDE signed-url endpoint returned no URL for {key}")
    return payload[key]


def load_population(csv_bytes: bytes) -> dict[str, dict[int, int]]:
    text = io.TextIOWrapper(io.BytesIO(csv_bytes), encoding="utf-8-sig", newline="")
    by_name: dict[str, dict[int, int]] = {}
    for row in csv.DictReader(text):
        if row.get("SUMLEV") != "040":  # state level only
            continue
        by_name[row["NAME"]] = {
            y: int(row[f"POPESTIMATE{y}"]) for y in YEARS
        }
    pop: dict[str, dict[int, int]] = {}
    for abbr, name in STATE_NAMES.items():
        if name not in by_name:
            raise RuntimeError(f"Census file missing {name}")
        pop[abbr] = by_name[name]
    return pop


def load_participation(csv_bytes: bytes) -> dict[tuple[int, str], dict]:
    text = io.TextIOWrapper(io.BytesIO(csv_bytes), encoding="utf-8-sig", newline="")
    out: dict[tuple[int, str], dict] = {}
    name_to_abbr = {v: k for k, v in STATE_NAMES.items()}
    for row in csv.DictReader(text):
        year = int(row["data_year"])
        abbr = name_to_abbr.get(row["state_name"])
        if year in YEARS and abbr:
            out[(year, abbr)] = {
                "total_agencies": int(row["total_agencies"] or 0),
                "participating_agencies": int(row["participation_agencies"] or 0),
                "participating_agencies_pct": round(
                    float(row["participating_agencies_pct"] or 0) * 100, 1
                ),
            }
    return out


def aggregate(zip_bytes: bytes, population, participation) -> dict:
    zf = zipfile.ZipFile(io.BytesIO(zip_bytes))
    national: dict[int, dict] = {}
    states: dict[int, dict[str, dict]] = {}
    other_geo: dict[int, Counter] = defaultdict(Counter)
    unknown_bias: Counter = Counter()

    for year in YEARS:
        national[year] = {
            "incidents": 0, "single_bias_incidents": 0,
            "multiple_bias_incidents": 0, "bias_counts": Counter(),
            "bias_category_counts": Counter(), "offense_type_counts": Counter(),
        }
        states[year] = {
            abbr: {
                "abbr": abbr, "name": name, "incidents": 0,
                "bias_counts": Counter(), "bias_category_counts": Counter(),
                "offense_type_counts": Counter(),
            }
            for abbr, name in STATE_NAMES.items()
        }

    with zf.open("hate_crime.csv") as fh:
        reader = csv.DictReader(
            io.TextIOWrapper(fh, encoding="utf-8-sig", newline="")
        )
        for row in reader:
            year = int(row["data_year"])
            if year not in YEARS:
                continue
            nat = national[year]
            nat["incidents"] += 1
            if row["multiple_bias"] == "M":
                nat["multiple_bias_incidents"] += 1
            else:
                nat["single_bias_incidents"] += 1
            biases = split_multi(row["bias_desc"])
            offenses = split_multi(row["offense_name"])
            for b in biases:
                nat["bias_counts"][b] += 1
                cat = BIAS_CATEGORY.get(b)
                if cat:
                    nat["bias_category_counts"][cat] += 1
                else:
                    unknown_bias[b] += 1
            for o in offenses:
                nat["offense_type_counts"][o] += 1

            abbr = FBI_TO_USPS.get(row["state_abbr"], row["state_abbr"])
            if abbr in states[year]:
                st = states[year][abbr]
                st["incidents"] += 1
                for b in biases:
                    st["bias_counts"][b] += 1
                    cat = BIAS_CATEGORY.get(b)
                    if cat:
                        st["bias_category_counts"][cat] += 1
                for o in offenses:
                    st["offense_type_counts"][o] += 1
            else:
                other_geo[year][row["state_name"] or abbr] += 1

    years_out = {}
    for year in YEARS:
        nat = national[year]
        state_rows = []
        for abbr in sorted(states[year]):
            st = states[year][abbr]
            pop = population[abbr][year]
            part = participation.get((year, abbr), {})
            state_rows.append({
                "abbr": abbr, "name": st["name"],
                "is_dc": abbr == "DC",
                "incidents": st["incidents"],
                "population": pop,
                "rate_per_100k": rate_per_100k(st["incidents"], pop),
                "anti_islamic_muslim_incidents": st["bias_counts"].get(
                    "Anti-Islamic (Muslim)", 0),
                "anti_arab_incidents": st["bias_counts"].get("Anti-Arab", 0),
                "bias_counts": dict(st["bias_counts"].most_common()),
                "bias_category_counts": dict(
                    st["bias_category_counts"].most_common()),
                "offense_type_counts": dict(
                    st["offense_type_counts"].most_common()),
                "participation": part,
            })
        fifty_plus_dc = sum(r["incidents"] for r in state_rows)
        other = dict(other_geo[year])
        years_out[str(year)] = {
            "year": year,
            "national_incidents_all_geographies": nat["incidents"],
            "incidents_50_states_plus_dc": fifty_plus_dc,
            "incidents_other_geographies": other,
            "single_bias_incidents": nat["single_bias_incidents"],
            "multiple_bias_incidents": nat["multiple_bias_incidents"],
            "anti_islamic_muslim_incidents": nat["bias_counts"].get(
                "Anti-Islamic (Muslim)", 0),
            "anti_arab_incidents": nat["bias_counts"].get("Anti-Arab", 0),
            "bias_counts": dict(nat["bias_counts"].most_common()),
            "bias_category_counts": dict(nat["bias_category_counts"].most_common()),
            "offense_type_counts": dict(nat["offense_type_counts"].most_common()),
            "states": state_rows,
        }
    return {"years": years_out, "unknown_bias_labels": dict(unknown_bias)}


def validate(snapshot: dict) -> list[str]:
    problems = []
    for year in YEARS:
        y = snapshot["years"][str(year)]
        if len(y["states"]) != 51:
            problems.append(f"{year}: expected 51 state rows, got {len(y['states'])}")
        reconciled = y["incidents_50_states_plus_dc"] + sum(
            y["incidents_other_geographies"].values())
        if reconciled != y["national_incidents_all_geographies"]:
            problems.append(
                f"{year}: state sum {reconciled} != national "
                f"{y['national_incidents_all_geographies']}")
        if y["single_bias_incidents"] + y["multiple_bias_incidents"] != \
                y["national_incidents_all_geographies"]:
            problems.append(f"{year}: single+multiple bias != incidents")
        for st in y["states"]:
            expected = rate_per_100k(st["incidents"], st["population"])
            if abs(expected - st["rate_per_100k"]) > 0.001:
                problems.append(f"{year} {st['abbr']}: rate mismatch")
    pub = FBI_PUBLISHED_2025["incidents"]
    got = snapshot["years"]["2025"]["national_incidents_all_geographies"]
    if got != pub:
        problems.append(
            f"2025 incidents {got} != FBI published {pub} "
            "(CDE file may have been updated since the Aug 14, 2026 release; "
            "investigate before publishing)")
    return problems


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="apps/web/data/hate-crime-snapshot.json")
    ap.add_argument("--cache-dir", default=None,
                    help="reuse previously downloaded raw files from this dir")
    args = ap.parse_args()
    retrieved = datetime.now(timezone.utc).isoformat()

    def get(name: str, url_fn) -> bytes:
        if args.cache_dir:
            p = Path(args.cache_dir) / name
            if p.exists():
                print(f"cache: {p}")
                return p.read_bytes()
        data = fetch(url_fn())
        print(f"downloaded {name}: {len(data)} bytes")
        return data

    hate_zip = get("hate_crime.zip", lambda: signed_url(HATE_CRIME_KEY))
    part_csv = get("ucr_participation_1960_2025.csv",
                   lambda: signed_url(PARTICIPATION_KEY))
    census_csv = get("NST-EST2025-ALLDATA.csv", lambda: CENSUS_URL)

    population = load_population(census_csv)
    participation = load_participation(part_csv)
    agg = aggregate(hate_zip, population, participation)

    snapshot = {
        "schema_version": 1,
        "generated_at": retrieved,
        "years_covered": YEARS,
        "provenance": {
            "primary_source": {
                "organization": "Federal Bureau of Investigation, UCR Program",
                "dataset": "Crime Data Explorer downloadable hate-crime "
                           "incident file (hate_crime.zip / hate_crime.csv)",
                "source_url": "https://cde.ucr.cjis.gov/LATEST/webapp/#/pages/downloads",
                "object_key": HATE_CRIME_KEY,
                "retrieval_timestamp": retrieved,
                "sha256": hashlib.sha256(hate_zip).hexdigest(),
                "reporting_period": f"{YEARS[0]}-01-01 to {YEARS[-1]}-12-31",
                "geographic_granularity": "incident, aggregated to state",
                "verification_status": "2025 incident total reconciled to "
                    "FBI press release of 2026-08-14 (10,881 incidents, "
                    "13,026 offenses, 16,791 agencies, 95.3% population "
                    "coverage). Victim/offense totals use FBI victim-level "
                    "counting and are not recomputed from the flattened "
                    "incident file.",
                "fbi_published_2025": FBI_PUBLISHED_2025,
            },
            "participation_source": {
                "organization": "Federal Bureau of Investigation, UCR Program",
                "dataset": "UCR participation by state (1960-2025)",
                "object_key": PARTICIPATION_KEY,
                "retrieval_timestamp": retrieved,
                "sha256": hashlib.sha256(part_csv).hexdigest(),
                "note": "Agency participation context for the UCR program; "
                        "not a hate-crime-specific coverage rate.",
            },
            "population_source": {
                "organization": "U.S. Census Bureau, Population Estimates Program",
                "dataset": "NST-EST2025-ALLDATA (2020-2025 vintage, "
                           "July 1 estimates)",
                "source_url": CENSUS_URL,
                "retrieval_timestamp": retrieved,
                "sha256": hashlib.sha256(census_csv).hexdigest(),
            },
            "methodology": [
                "One row in hate_crime.csv = one reported incident.",
                "bias_desc may list up to five bias motivations separated "
                "by ';'. Bias counts count each motivation, so they can "
                "sum to more than the incident total.",
                "Anti-Islamic (Muslim) is an FBI religion bias; Anti-Arab "
                "is a separate FBI race/ethnicity/ancestry bias. They are "
                "never combined or inferred from each other.",
                "Rate = reported incidents / Census July 1 population "
                "estimate for the same year x 100,000.",
                "National total includes federal and territory reports; "
                "the 50-state + DC subtotal and other geographies are "
                "shown separately so sums reconcile exactly.",
                "Nebraska appears as NB in FBI files; normalized to NE.",
            ],
            "limitations": [
                "Reporting is voluntary for state/local/tribal agencies; "
                "coverage varies by state and year. Counts are reported "
                "incidents, not a census of all hate crimes.",
                "The 2021 NIBRS transition changed agency participation; "
                "year-over-year changes partly reflect reporting changes.",
                "FBI advises against ranking states with this data; this "
                "dashboard shows counts and rates with coverage context "
                "and no league table.",
                "Offense-type counts count distinct offense types listed "
                "per incident in the flattened file, not FBI victim-level "
                "offense totals.",
                "CDE data are updated as agencies resubmit; figures may "
                "differ from the static annual release after retrieval.",
            ],
        },
        "unknown_bias_labels": agg["unknown_bias_labels"],
        "years": agg["years"],
    }

    problems = validate(snapshot)
    if problems:
        print("VALIDATION FAILED:", file=sys.stderr)
        for p in problems:
            print(" -", p, file=sys.stderr)
        return 1
    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(snapshot, indent=1), encoding="utf-8")
    for year in YEARS:
        y = snapshot["years"][str(year)]
        print(year, "national", y["national_incidents_all_geographies"],
              "50+DC", y["incidents_50_states_plus_dc"],
              "other", y["incidents_other_geographies"],
              "anti-Islamic", y["anti_islamic_muslim_incidents"],
              "anti-Arab", y["anti_arab_incidents"])
    print(f"wrote {out} ({out.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
