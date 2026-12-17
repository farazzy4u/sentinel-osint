import { Database, Eye, FileWarning, Scale, ShieldCheck, Users } from 'lucide-react';
import { snapshot } from '@/lib/observatory';

export default function MethodologyPage() {
  const p = snapshot.provenance;
  const principles = [
    [Database, 'Primary sources only',
      'FBI Crime Data Explorer incident file, FBI UCR participation file, and Census Bureau population estimates. Every snapshot records source URL, retrieval time, and SHA-256 of the raw files.'],
    [Scale, 'Counts and rates, never confused',
      'Map shading defaults to incidents per 100,000 residents (Census July 1 estimates, same year). Raw counts are always shown alongside. Neither is a risk score.'],
    [Eye, 'Coverage is part of the number',
      'Reporting is voluntary for state/local/tribal agencies. Participation varies by state and year, and the 2021 NIBRS transition changed who reports. The FBI advises against ranking states; this site shows no league table.'],
    [Users, 'Bias categories stay distinct',
      'Anti-Islamic (Muslim) is an FBI religion bias. Anti-Arab is a separate FBI race/ethnicity/ancestry bias. Neither is inferred from the other, and religion or ethnicity is never inferred about any person.'],
    [FileWarning, 'Layers are never merged',
      'FBI hate crimes, discrimination complaints, documented Islamophobia, and attacks on institutions have different definitions. They are tracked as separate, source-attributed layers and never summed into one total.'],
    [ShieldCheck, 'No surveillance',
      'No private-person tracking, facial recognition, doxxing, private-account scraping, identity matching, or automated accusations. No sensitive mosque security details. Consequential classifications require human review.'],
  ] as const;

  return (
    <main className="inner methodology-page">
      <section className="method-hero">
        <span className="eyebrow">METHODOLOGY &amp; PROVENANCE</span>
        <h1>Evidence, with its limits stated plainly.</h1>
        <p>
          This dashboard shows <em>reported</em> hate-crime incidents from a
          versioned snapshot retrieved {snapshot.generated_at.slice(0, 10)}.
          It is not a live feed and never substitutes synthetic data.
        </p>
      </section>

      <section className="method-grid">
        {principles.map(([Icon, title, body]) => (
          <article className="panel method-card" key={title}>
            <span><Icon size={18} /></span><h2>{title}</h2><p>{body}</p>
          </article>
        ))}
      </section>

      <section className="panel formula-panel">
        <span className="eyebrow">RATE CALCULATION</span>
        <h2>Population-adjusted rate</h2>
        <code>rate per 100,000 = reported incidents / Census July 1 population estimate (same year) × 100,000</code>
        <p>
          Up to five bias motivations can be recorded per offense type, so
          bias counts can sum to more than the incident total. National
          totals include federal and territory reports; the 50-state + DC
          subtotal is shown separately so every figure reconciles.
        </p>
      </section>

      <section className="panel formula-panel">
        <span className="eyebrow">SOURCES</span>
        <h2>Where every number came from</h2>
        <ul className="source-list">
          <li><strong>FBI UCR Program</strong> — Crime Data Explorer hate-crime
            incident file. 2025 total reconciled to the FBI release of
            August 14, 2026: 10,881 incidents, 13,026 offenses, 16,791
            agencies, 95.3% population coverage.</li>
          <li><strong>FBI UCR Program</strong> — state agency participation
            file (context for coverage; not hate-crime-specific).</li>
          <li><strong>U.S. Census Bureau</strong> — NST-EST2025 population
            estimates, 2020–2025 vintage.</li>
          <li><strong>Geometry</strong> — us-atlas state boundaries derived
            from U.S. Census Bureau cartographic files.</li>
        </ul>
        <h2>Methodology notes</h2>
        <ul className="source-list">
          {p.methodology.map((m) => <li key={m}>{m}</li>)}
        </ul>
        <h2>Known limitations</h2>
        <ul className="source-list">
          {p.limitations.map((m) => <li key={m}>{m}</li>)}
        </ul>
      </section>
    </main>
  );
}
