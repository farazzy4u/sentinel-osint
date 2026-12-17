'use client';

import { useMemo, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import statesTopo from 'us-atlas/states-albers-10m.json';
import {
  CalendarRange, Database, Landmark, MapPin, Scale, ShieldCheck, Users,
} from 'lucide-react';
import { KpiCard } from './KpiCard';
import {
  FIPS_TO_ABBR, LATEST_YEAR, YEARS, fmt, fmtRate, snapshot, yearData,
  type StateYear,
} from '@/lib/observatory';

type Metric = 'rate' | 'count';

// Calm sequential blue scale (no fear colors). Quantile-ish fixed breaks.
const RATE_BREAKS = [0.5, 1, 2, 3.5, 5, 8];
const COUNT_BREAKS = [25, 75, 150, 300, 600, 1000];
const SHADES = ['#12293d', '#17405e', '#1d5a80', '#2a7aa8', '#4aa3c7', '#8fcbe0', '#cfeaf4'];

function shade(value: number, metric: Metric): string {
  const breaks = metric === 'rate' ? RATE_BREAKS : COUNT_BREAKS;
  let i = 0;
  while (i < breaks.length && value >= breaks[i]) i += 1;
  return SHADES[i];
}

interface GeoFeature {
  id?: string | number;
  properties: { name: string };
  geometry: { type: string; coordinates: unknown };
}

function ringPath(ring: number[][]): string {
  return ring.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join('') + 'Z';
}
function geometryPath(geom: GeoFeature['geometry']): string {
  if (geom.type === 'Polygon') {
    return (geom.coordinates as number[][][]).map(ringPath).join('');
  }
  if (geom.type === 'MultiPolygon') {
    return (geom.coordinates as number[][][][])
      .map((poly) => poly.map(ringPath).join('')).join('');
  }
  return '';
}

const geoFeatures = (
  feature(
    statesTopo as unknown as Topology,
    (statesTopo as unknown as Topology).objects.states as GeometryCollection,
  ) as unknown as { features: GeoFeature[] }
).features.filter((f) => FIPS_TO_ABBR[String(f.id).padStart(2, '0')]);

function topEntries(rec: Record<string, number>, n: number) {
  return Object.entries(rec).slice(0, n).map(([name, value]) => ({ name, value }));
}

export function Observatory() {
  const [year, setYear] = useState(LATEST_YEAR);
  const [metric, setMetric] = useState<Metric>('rate');
  const [selected, setSelected] = useState<string>('IL');
  const data = yearData(year);
  const byAbbr = useMemo(
    () => new Map(data.states.map((s) => [s.abbr, s])), [data]);
  const sel: StateYear = byAbbr.get(selected) ?? data.states[0];
  const prev = year > YEARS[0]
    ? yearData(year - 1).states.find((s) => s.abbr === sel.abbr)
    : undefined;
  const published = snapshot.provenance.primary_source.fbi_published_2025;
  const otherTotal = Object.values(data.incidents_other_geographies)
    .reduce((a, b) => a + b, 0);

  const trend = YEARS.map((y) => ({
    year: y,
    incidents: yearData(y).national_incidents_all_geographies,
    antiIslamic: yearData(y).anti_islamic_muslim_incidents,
    antiArab: yearData(y).anti_arab_incidents,
    stateIncidents: yearData(y).states.find((s) => s.abbr === sel.abbr)?.incidents ?? 0,
  }));
  const biasChart = topEntries(data.bias_category_counts, 7);
  const selBias = topEntries(sel.bias_counts, 8);
  const breaks = metric === 'rate' ? RATE_BREAKS : COUNT_BREAKS;

  return (
    <main className="inner main-stack">
      <section className="hero-row">
        <div>
          <span className="eyebrow hero-eyebrow">US COMMUNITY SAFETY OBSERVATORY</span>
          <h1>Reported hate crimes, mapped with their context.</h1>
          <p>
            FBI-reported hate-crime incidents across all 50 states and the
            District of Columbia, {YEARS[0]}–{LATEST_YEAR}. Counts and
            population-adjusted rates are shown together, with reporting
            coverage — because a count without context misleads.
          </p>
        </div>
        <div className="environment-card">
          <span className="live-beacon"><i />VERIFIED STATIC SNAPSHOT</span>
          <strong>FBI Crime Data Explorer incident file, retrieved {snapshot.generated_at.slice(0, 10)}</strong>
          <small>
            No live feed, no synthetic fallback. If the source is unavailable
            this page still shows the dated, reconciled snapshot — never
            substituted numbers. See <a className="inline-link" href="/methodology">methodology &amp; provenance</a>.
          </small>
        </div>
      </section>

      <section className="controls-row" aria-label="Dashboard controls">
        <label>
          Reporting year
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <div className="toggle-group" role="group" aria-label="Map shading metric">
          <button type="button" className={metric === 'rate' ? 'active' : ''}
            onClick={() => setMetric('rate')}>Rate per 100k</button>
          <button type="button" className={metric === 'count' ? 'active' : ''}
            onClick={() => setMetric('count')}>Incident count</button>
        </div>
        <label>
          State drill-down
          <select value={selected} onChange={(e) => setSelected(e.target.value)}>
            {data.states.map((s) => (
              <option key={s.abbr} value={s.abbr}>{s.name}{s.is_dc ? ' (district)' : ''}</option>
            ))}
          </select>
        </label>
      </section>

      <section className="kpi-grid">
        <KpiCard label={`Reported incidents, ${year}`} icon={Database}
          value={fmt(data.national_incidents_all_geographies)}
          helper={`${fmt(data.incidents_50_states_plus_dc)} in 50 states + DC; ${fmt(otherTotal)} federal/territory`} />
        <KpiCard label="Single / multiple bias" icon={Scale}
          value={`${fmt(data.single_bias_incidents)} / ${fmt(data.multiple_bias_incidents)}`}
          helper="Multiple-bias incidents carry 2+ motivations" />
        <KpiCard label="Anti-Islamic (Muslim)" icon={ShieldCheck}
          value={fmt(data.anti_islamic_muslim_incidents)}
          helper="FBI religion bias; incidents incl. multiple-bias" />
        <KpiCard label="Anti-Arab (separate)" icon={Users}
          value={fmt(data.anti_arab_incidents)}
          helper="FBI race/ethnicity/ancestry bias; never merged above" />
        <KpiCard label="Reporting coverage, 2025" icon={Landmark}
          value={`${published.population_coverage_pct}%`}
          helper={`${fmt(published.participating_agencies_hate_crime)} agencies in Hate Crime Data Collection (FBI)`} />
        <KpiCard label="FBI-published offenses, 2025" icon={CalendarRange}
          value={fmt(published.offenses)}
          helper="Victim-level counting; not recomputed from incident file" />
      </section>

      <section className="dashboard-grid">
        <div className="panel map-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">NATIONAL MAP</span>
              <h2>{metric === 'rate'
                ? 'Reported incidents per 100,000 residents'
                : 'Reported incident counts'} — {year}</h2>
            </div>
            <span className="top-signal">Select a state for detail</span>
          </div>
          <div className="choropleth-wrap">
            <svg viewBox="0 0 975 610" role="img" className="choropleth"
              aria-label={`US choropleth of reported hate-crime ${metric === 'rate' ? 'rates per 100,000 residents' : 'incident counts'} by state, ${year}. A data table with the same values follows the map.`}>
              {geoFeatures.map((f) => {
                const abbr = FIPS_TO_ABBR[String(f.id).padStart(2, '0')];
                const st = byAbbr.get(abbr);
                if (!st) return null;
                const value = metric === 'rate' ? st.rate_per_100k : st.incidents;
                return (
                  <path key={abbr} d={geometryPath(f.geometry)}
                    fill={shade(value, metric)}
                    stroke={abbr === selected ? '#e9f2f8' : '#0b1722'}
                    strokeWidth={abbr === selected ? 1.8 : 0.6}
                    tabIndex={0} role="button"
                    aria-label={`${st.name}: ${fmt(st.incidents)} incidents, ${fmtRate(st.rate_per_100k)} per 100,000`}
                    onClick={() => setSelected(abbr)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setSelected(abbr); }}>
                    <title>{st.name}: {fmt(st.incidents)} incidents · {fmtRate(st.rate_per_100k)} per 100k</title>
                  </path>
                );
              })}
            </svg>
            <div className="legend" aria-label="Map legend">
              {SHADES.map((c, i) => (
                <span key={c}><i style={{ background: c }} />
                  {i === 0 ? `<${breaks[0]}` : i === SHADES.length - 1
                    ? `${breaks[breaks.length - 1]}+`
                    : `${breaks[i - 1]}–${breaks[i]}`}
                </span>
              ))}
              <span className="legend-unit">{metric === 'rate' ? 'per 100k residents' : 'incidents'}</span>
            </div>
            <p className="map-note">
              Shading is {metric === 'rate' ? 'population-adjusted rate' : 'raw count'}.
              Rates use Census July 1 population estimates. Reporting is
              voluntary and coverage varies — the FBI advises against ranking
              states with this data, so no ranking is shown.
            </p>
          </div>
        </div>

        <aside className="panel doctrine-panel" aria-label="State detail">
          <span className="eyebrow">STATE DRILL-DOWN</span>
          <h2><MapPin size={18} /> {sel.name}{sel.is_dc ? ' (district, shown separately)' : ''}</h2>
          <dl className="stat-list">
            <div><dt>Reported incidents ({year})</dt><dd>{fmt(sel.incidents)}</dd></div>
            <div><dt>Rate per 100,000</dt><dd>{fmtRate(sel.rate_per_100k)}</dd></div>
            <div><dt>Population (Census est.)</dt><dd>{fmt(sel.population)}</dd></div>
            <div><dt>Year-over-year</dt><dd>{prev
              ? `${sel.incidents - prev.incidents >= 0 ? '+' : ''}${fmt(sel.incidents - prev.incidents)} incidents vs ${year - 1} (${fmt(prev.incidents)})`
              : 'No prior year in snapshot'}</dd></div>
            <div><dt>Anti-Islamic (Muslim)</dt><dd>{fmt(sel.anti_islamic_muslim_incidents)}</dd></div>
            <div><dt>Anti-Arab (separate)</dt><dd>{fmt(sel.anti_arab_incidents)}</dd></div>
            <div><dt>UCR agency participation</dt><dd>
              {sel.participation.participating_agencies_pct !== undefined
                ? `${sel.participation.participating_agencies_pct}% (${fmt(sel.participation.participating_agencies ?? 0)} of ${fmt(sel.participation.total_agencies ?? 0)} agencies)`
                : 'Not available'}
            </dd></div>
          </dl>
          <h3 className="mini-head">Bias motivations in {sel.name}, {year}</h3>
          <p className="fine-print">Each motivation counted; multiple-bias incidents appear under each of theirs, so these can sum above the incident total.</p>
          <ul className="bias-list">
            {selBias.map((b) => (
              <li key={b.name}><span>{b.name}</span><strong>{fmt(b.value)}</strong></li>
            ))}
            {selBias.length === 0 && <li>No incidents reported.</li>}
          </ul>
        </aside>
      </section>

      <section className="dashboard-grid">
        <div className="panel chart-panel">
          <div className="panel-head"><div>
            <span className="eyebrow">HISTORICAL TREND</span>
            <h2>National reported incidents, {YEARS[0]}–{LATEST_YEAR}</h2>
          </div></div>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={trend} margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
              <CartesianGrid stroke="#1b3244" strokeDasharray="3 3" />
              <XAxis dataKey="year" stroke="#8da4b4" />
              <YAxis stroke="#8da4b4" domain={['auto', 'auto']} />
              <Tooltip contentStyle={{ background: '#0d1a26', border: '1px solid #1b3244' }} />
              <Line type="monotone" dataKey="incidents" name="National incidents"
                stroke="#4aa3c7" strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="stateIncidents" name={`${sel.name} incidents`}
                stroke="#8fcbe0" strokeWidth={1.8} strokeDasharray="5 4" dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
          <p className="map-note">
            The 2021 NIBRS transition changed agency participation nationally;
            year-over-year movement partly reflects reporting changes, not
            only underlying incidence. CDE figures are updated as agencies
            resubmit and can differ from static annual releases.
          </p>
        </div>

        <div className="panel chart-panel">
          <div className="panel-head"><div>
            <span className="eyebrow">BIAS CATEGORIES</span>
            <h2>Motivations recorded, {year}</h2>
          </div></div>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={biasChart} layout="vertical"
              margin={{ top: 12, right: 24, bottom: 8, left: 24 }}>
              <CartesianGrid stroke="#1b3244" strokeDasharray="3 3" />
              <XAxis type="number" stroke="#8da4b4" />
              <YAxis type="category" dataKey="name" width={170}
                stroke="#8da4b4" tick={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ background: '#0d1a26', border: '1px solid #1b3244' }} />
              <Bar dataKey="value" name="Incidents recording this motivation">
                {biasChart.map((_, i) => <Cell key={i} fill={SHADES[5 - Math.min(i, 4)]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="map-note">
            Up to five motivations can be recorded per offense type. Category
            counts therefore overlap and must not be read as shares of a whole.
          </p>
        </div>
      </section>

      <section className="panel chart-panel" aria-label="Anti-Muslim safety module">
        <div className="panel-head"><div>
          <span className="eyebrow">ANTI-MUSLIM SAFETY MODULE</span>
          <h2>FBI Anti-Islamic (Muslim) hate crimes — one layer, kept separate</h2>
        </div></div>
        <div className="module-grid">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={trend} margin={{ top: 16, right: 24, bottom: 8, left: 8 }}>
              <CartesianGrid stroke="#1b3244" strokeDasharray="3 3" />
              <XAxis dataKey="year" stroke="#8da4b4" />
              <YAxis stroke="#8da4b4" domain={[0, 'auto']} />
              <Tooltip contentStyle={{ background: '#0d1a26', border: '1px solid #1b3244' }} />
              <Line type="monotone" dataKey="antiIslamic"
                name="Anti-Islamic (Muslim) incidents"
                stroke="#4aa3c7" strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="antiArab"
                name="Anti-Arab incidents (separate FBI bias)"
                stroke="#8da4b4" strokeWidth={1.8} strokeDasharray="5 4" dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
          <div>
            <dl className="stat-list">
              <div><dt>Anti-Islamic (Muslim), {year}</dt>
                <dd>{fmt(data.anti_islamic_muslim_incidents)} incidents nationally</dd></div>
              <div><dt>In {sel.name}, {year}</dt>
                <dd>{fmt(sel.anti_islamic_muslim_incidents)}</dd></div>
              <div><dt>Anti-Arab, {year} (separate)</dt>
                <dd>{fmt(data.anti_arab_incidents)} incidents nationally</dd></div>
            </dl>
            <p className="fine-print">
              Anti-Arab bias is not anti-Muslim bias, and neither is inferred
              from the other; the FBI records them under different bias
              categories. This module currently shows only the FBI
              hate-crime layer. Discrimination complaints, documented
              Islamophobia, and attacks on institutions are separate layers
              with different definitions — they will be added as
              source-attributed, human-reviewed records and are never merged
              into crime totals. No mosque security details are collected
              or shown.
            </p>
          </div>
        </div>
      </section>

      <section className="panel chart-panel">
        <div className="panel-head"><div>
          <span className="eyebrow">ACCESSIBLE DATA TABLE</span>
          <h2>All states + DC, {year} (alphabetical — not a ranking)</h2>
        </div></div>
        <div className="table-wrap">
          <table className="event-table">
            <thead><tr>
              <th>State</th><th>Incidents</th><th>Per 100k</th>
              <th>Anti-Islamic (Muslim)</th><th>Anti-Arab</th>
              <th>Agency participation</th>
            </tr></thead>
            <tbody>
              {data.states.map((s) => (
                <tr key={s.abbr} className={s.abbr === selected ? 'row-selected' : ''}>
                  <td><button type="button" className="state-link"
                    onClick={() => setSelected(s.abbr)}>
                    {s.name}{s.is_dc ? ' (district)' : ''}</button></td>
                  <td>{fmt(s.incidents)}</td>
                  <td>{fmtRate(s.rate_per_100k)}</td>
                  <td>{fmt(s.anti_islamic_muslim_incidents)}</td>
                  <td>{fmt(s.anti_arab_incidents)}</td>
                  <td>{s.participation.participating_agencies_pct !== undefined
                    ? `${s.participation.participating_agencies_pct}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="map-note">
          Source: FBI Crime Data Explorer hate-crime incident file; Census
          Bureau population estimates (2020–2025 vintage); FBI UCR
          participation file. Full provenance on the{' '}
          <a className="inline-link" href="/methodology">methodology page</a>.
        </p>
      </section>
    </main>
  );
}
