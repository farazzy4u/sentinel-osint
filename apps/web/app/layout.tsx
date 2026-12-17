import type { Metadata } from 'next';
import './globals.css';
import { NavBar } from '@/components/NavBar';

export const metadata: Metadata = {
  title: 'Community Safety Observatory | Reported Hate Crimes in the US',
  description:
    'Evidence-based dashboard of FBI-reported hate-crime incidents across all 50 states and DC: counts, population-adjusted rates, trends, bias motivations, and reporting coverage.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <NavBar />
        {children}
        <footer className="footer inner">
          <div>
            <strong>Community Safety Observatory</strong>
            <span>Built on SentinelOSINT (MIT, © Ayush Tripathi)</span>
          </div>
          <p>
            Public-source community-safety monitoring only. No private-person
            surveillance, facial recognition, doxxing, or profiling. Reported
            incidents are not a census of all hate crimes; coverage varies by
            state and year.
          </p>
        </footer>
      </body>
    </html>
  );
}
