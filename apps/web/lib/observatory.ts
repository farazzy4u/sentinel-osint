import snapshotJson from '../data/hate-crime-snapshot.json';

export interface StateYear {
  abbr: string;
  name: string;
  is_dc: boolean;
  incidents: number;
  population: number;
  rate_per_100k: number;
  anti_islamic_muslim_incidents: number;
  anti_arab_incidents: number;
  bias_counts: Record<string, number>;
  bias_category_counts: Record<string, number>;
  offense_type_counts: Record<string, number>;
  participation: {
    total_agencies?: number;
    participating_agencies?: number;
    participating_agencies_pct?: number;
  };
}

export interface YearData {
  year: number;
  national_incidents_all_geographies: number;
  incidents_50_states_plus_dc: number;
  incidents_other_geographies: Record<string, number>;
  single_bias_incidents: number;
  multiple_bias_incidents: number;
  anti_islamic_muslim_incidents: number;
  anti_arab_incidents: number;
  bias_counts: Record<string, number>;
  bias_category_counts: Record<string, number>;
  offense_type_counts: Record<string, number>;
  states: StateYear[];
}

export interface Snapshot {
  schema_version: number;
  generated_at: string;
  years_covered: number[];
  provenance: {
    primary_source: Record<string, unknown> & {
      fbi_published_2025: {
        incidents: number; offenses: number;
        participating_agencies_hate_crime: number;
        population_coverage_pct: number; publication_date: string;
        source_url: string;
      };
    };
    participation_source: Record<string, string>;
    population_source: Record<string, string>;
    methodology: string[];
    limitations: string[];
  };
  years: Record<string, YearData>;
}

export const snapshot = snapshotJson as unknown as Snapshot;
export const YEARS = snapshot.years_covered;
export const LATEST_YEAR = YEARS[YEARS.length - 1];

export function yearData(year: number): YearData {
  return snapshot.years[String(year)];
}

/** FIPS code (us-atlas geometry id) -> USPS abbreviation. */
export const FIPS_TO_ABBR: Record<string, string> = {
  '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO',
  '09': 'CT', '10': 'DE', '11': 'DC', '12': 'FL', '13': 'GA', '15': 'HI',
  '16': 'ID', '17': 'IL', '18': 'IN', '19': 'IA', '20': 'KS', '21': 'KY',
  '22': 'LA', '23': 'ME', '24': 'MD', '25': 'MA', '26': 'MI', '27': 'MN',
  '28': 'MS', '29': 'MO', '30': 'MT', '31': 'NE', '32': 'NV', '33': 'NH',
  '34': 'NJ', '35': 'NM', '36': 'NY', '37': 'NC', '38': 'ND', '39': 'OH',
  '40': 'OK', '41': 'OR', '42': 'PA', '44': 'RI', '45': 'SC', '46': 'SD',
  '47': 'TN', '48': 'TX', '49': 'UT', '50': 'VT', '51': 'VA', '53': 'WA',
  '54': 'WV', '55': 'WI', '56': 'WY',
};

export const fmt = (n: number) => n.toLocaleString('en-US');
export const fmtRate = (n: number) => n.toFixed(2);
