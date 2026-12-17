import Link from 'next/link';
import { Github, Map, ShieldCheck } from 'lucide-react';

export function NavBar() {
  return (
    <header className="nav-shell">
      <nav className="nav inner">
        <Link href="/" className="brand">
          <span className="brand-mark"><Map size={18} /></span>
          <span><strong>Community Safety Observatory</strong><small>Reported hate crimes · FBI data</small></span>
        </Link>
        <div className="nav-links">
          <Link href="/">National dashboard</Link>
          <Link href="/methodology">Methodology &amp; sources</Link>
          <a href="https://github.com/farazzy4u/sentinel-osint" target="_blank" rel="noreferrer"><Github size={15} /> GitHub</a>
        </div>
        <div className="trust-chip"><ShieldCheck size={14} /><span>Evidence, not panic</span></div>
      </nav>
    </header>
  );
}
