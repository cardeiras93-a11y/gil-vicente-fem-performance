export interface StandingRow {
  team: string;
  isGilVicente?: boolean;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
}

export type FixtureCompetition = 'II Divisão' | 'Taça de Portugal' | 'Jogo de Treino';
export type FixtureStatus = 'played' | 'upcoming';

export interface CompetitionFixture {
  id: string;
  round: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM
  competition: FixtureCompetition;
  homeTeam: string;
  awayTeam: string;
  isHome: boolean; // true if Gil Vicente plays at home
  status: FixtureStatus;
  homeGoals?: number | null;
  awayGoals?: number | null;
  location?: string;
  notes?: string;
}

export interface CompetitionData {
  season: string;
  competitionName: string;
  phaseName: string;
  promotionSpots: number;
  updatedAt: string;
  standings: StandingRow[];
  fixtures: CompetitionFixture[];
}

export function sortStandings(rows: StandingRow[]): StandingRow[] {
  return [...rows]
    .map((r) => {
      const won = Number(r.won || 0);
      const drawn = Number(r.drawn || 0);
      const lost = Number(r.lost || 0);
      const goalsFor = Number(r.goalsFor || 0);
      const goalsAgainst = Number(r.goalsAgainst || 0);
      return {
        ...r,
        played: won + drawn + lost,
        won,
        drawn,
        lost,
        goalsFor,
        goalsAgainst,
        goalDiff: goalsFor - goalsAgainst,
        points: won * 3 + drawn,
      };
    })
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.goalDiff !== a.goalDiff) return b.goalDiff - a.goalDiff;
      if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
      return a.team.localeCompare(b.team, 'pt');
    });
}

export function getGilOutcome(f: CompetitionFixture): 'W' | 'D' | 'L' | null {
  if (f.status !== 'played' || f.homeGoals == null || f.awayGoals == null) return null;
  const gilGoals = f.isHome ? f.homeGoals : f.awayGoals;
  const oppGoals = f.isHome ? f.awayGoals : f.homeGoals;
  if (gilGoals > oppGoals) return 'W';
  if (gilGoals < oppGoals) return 'L';
  return 'D';
}

export interface SeriesRoundMatch {
  homeTeam: string;
  awayTeam: string;
  date: string;
  time?: string;
  isGilMatch?: boolean;
}

export interface SeriesRound {
  roundNumber: number;
  label: string;
  date: string;
  matches: SeriesRoundMatch[];
}

export const SERIES_NORTH_UPCOMING_ROUNDS: SeriesRound[] = [
  {
    roundNumber: 7,
    label: 'Jornada 7',
    date: '2026-12-19',
    matches: [
      { homeTeam: 'Clube de Albergaria', awayTeam: 'Gil Vicente FC', date: '2026-12-19', time: '15:00', isGilMatch: true },
      { homeTeam: 'SC Rio Tinto', awayTeam: 'FC Famalicão', date: '2026-12-19', time: '15:00' },
      { homeTeam: 'Juveforce', awayTeam: 'SC Braga B', date: '2026-12-19', time: '15:00' },
    ],
  },
  {
    roundNumber: 8,
    label: 'Jornada 8',
    date: '2027-01-09',
    matches: [
      { homeTeam: 'Gil Vicente FC', awayTeam: 'FC Famalicão', date: '2027-01-09', time: '15:00', isGilMatch: true },
      { homeTeam: 'SC Braga B', awayTeam: 'Clube de Albergaria', date: '2027-01-09', time: '15:00' },
      { homeTeam: 'Juveforce', awayTeam: 'SC Rio Tinto', date: '2027-01-09', time: '15:00' },
    ],
  },
  {
    roundNumber: 9,
    label: 'Jornada 9',
    date: '2027-01-16',
    matches: [
      { homeTeam: 'Gil Vicente FC', awayTeam: 'SC Rio Tinto', date: '2027-01-16', time: '15:00', isGilMatch: true },
      { homeTeam: 'FC Famalicão', awayTeam: 'SC Braga B', date: '2027-01-16', time: '15:00' },
      { homeTeam: 'Clube de Albergaria', awayTeam: 'Juveforce', date: '2027-01-16', time: '15:00' },
    ],
  },
  {
    roundNumber: 10,
    label: 'Jornada 10',
    date: '2027-01-30',
    matches: [
      { homeTeam: 'SC Braga B', awayTeam: 'Gil Vicente FC', date: '2027-01-30', time: '15:00', isGilMatch: true },
      { homeTeam: 'Juveforce', awayTeam: 'FC Famalicão', date: '2027-01-30', time: '15:00' },
      { homeTeam: 'SC Rio Tinto', awayTeam: 'Clube de Albergaria', date: '2027-01-30', time: '15:00' },
    ],
  },
];

export const DEFAULT_COMPETITION_DATA: CompetitionData = {
  season: '2026/27',
  competitionName: 'Campeonato Nacional II Divisão Feminino',
  phaseName: '1.ª Fase • Série Norte',
  promotionSpots: 3,
  updatedAt: '2026-12-01T10:07:00Z',
  standings: [
    {
      team: 'Clube de Albergaria',
      played: 6,
      won: 5,
      drawn: 0,
      lost: 1,
      goalsFor: 16,
      goalsAgainst: 4,
      goalDiff: 12,
      points: 15,
    },
    {
      team: 'FC Famalicão',
      played: 6,
      won: 4,
      drawn: 1,
      lost: 1,
      goalsFor: 19,
      goalsAgainst: 6,
      goalDiff: 13,
      points: 13,
    },
    {
      team: 'Gil Vicente FC',
      isGilVicente: true,
      played: 6,
      won: 3,
      drawn: 2,
      lost: 1,
      goalsFor: 12,
      goalsAgainst: 7,
      goalDiff: 5,
      points: 11,
    },
    {
      team: 'SC Braga B',
      played: 5,
      won: 2,
      drawn: 1,
      lost: 2,
      goalsFor: 7,
      goalsAgainst: 6,
      goalDiff: 1,
      points: 7,
    },
    {
      team: 'SC Rio Tinto',
      played: 5,
      won: 1,
      drawn: 0,
      lost: 4,
      goalsFor: 5,
      goalsAgainst: 14,
      goalDiff: -9,
      points: 3,
    },
    {
      team: 'Juveforce',
      played: 6,
      won: 0,
      drawn: 0,
      lost: 6,
      goalsFor: 4,
      goalsAgainst: 26,
      goalDiff: -22,
      points: 0,
    },
  ],
  fixtures: [
    // Próximos Jogos (2.ª Volta — Série Norte)
    {
      id: 'fix-j7-albergaria',
      round: 'Jornada 7',
      date: '2026-12-19',
      time: '15:00',
      competition: 'II Divisão',
      homeTeam: 'Clube de Albergaria',
      awayTeam: 'Gil Vicente FC',
      isHome: false,
      status: 'upcoming',
      location: 'Albergaria-a-Velha',
    },
    {
      id: 'fix-j8-famalicao',
      round: 'Jornada 8',
      date: '2027-01-09',
      time: '15:00',
      competition: 'II Divisão',
      homeTeam: 'Gil Vicente FC',
      awayTeam: 'FC Famalicão',
      isHome: true,
      status: 'upcoming',
      location: 'Barcelos',
    },
    {
      id: 'fix-j9-riotinto',
      round: 'Jornada 9',
      date: '2027-01-16',
      time: '15:00',
      competition: 'II Divisão',
      homeTeam: 'Gil Vicente FC',
      awayTeam: 'SC Rio Tinto',
      isHome: true,
      status: 'upcoming',
      location: 'Barcelos',
    },
    {
      id: 'fix-j10-bragab',
      round: 'Jornada 10',
      date: '2027-01-30',
      time: '15:00',
      competition: 'II Divisão',
      homeTeam: 'SC Braga B',
      awayTeam: 'Gil Vicente FC',
      isHome: false,
      status: 'upcoming',
      location: 'Braga',
    },

    // Jogos Disputados — II Divisão (Jornadas 1 a 6)
    {
      id: 'fix-j6-juveforce',
      round: 'Jornada 6',
      date: '2026-11-21',
      competition: 'II Divisão',
      homeTeam: 'Gil Vicente FC',
      awayTeam: 'Juveforce',
      isHome: true,
      status: 'played',
      homeGoals: 5,
      awayGoals: 1,
      location: 'Estádio Adelino Ribeiro Novo (Barcelos)',
    },
    {
      id: 'fix-j5-bragab',
      round: 'Jornada 5',
      date: '2026-11-07',
      competition: 'II Divisão',
      homeTeam: 'Gil Vicente FC',
      awayTeam: 'SC Braga B',
      isHome: true,
      status: 'played',
      homeGoals: 2,
      awayGoals: 2,
      location: 'Complexo Desportivo de São Martinho (Barcelos)',
    },
    {
      id: 'fix-j4-riotinto',
      round: 'Jornada 4',
      date: '2026-10-31',
      competition: 'II Divisão',
      homeTeam: 'SC Rio Tinto',
      awayTeam: 'Gil Vicente FC',
      isHome: false,
      status: 'played',
      homeGoals: 0,
      awayGoals: 1,
      location: 'Complexo Desportivo de Rio Tinto',
    },
    {
      id: 'fix-j3-famalicao',
      round: 'Jornada 3',
      date: '2026-10-17',
      competition: 'II Divisão',
      homeTeam: 'FC Famalicão',
      awayTeam: 'Gil Vicente FC',
      isHome: false,
      status: 'played',
      homeGoals: 2,
      awayGoals: 2,
      location: 'Academia do FC Famalicão',
    },
    {
      id: 'fix-j2-albergaria',
      round: 'Jornada 2',
      date: '2026-09-26',
      competition: 'II Divisão',
      homeTeam: 'Gil Vicente FC',
      awayTeam: 'Clube de Albergaria',
      isHome: true,
      status: 'played',
      homeGoals: 0,
      awayGoals: 1,
      location: 'Barcelos',
    },
    {
      id: 'fix-j1-juveforce',
      round: 'Jornada 1',
      date: '2026-09-19',
      competition: 'II Divisão',
      homeTeam: 'Juveforce',
      awayTeam: 'Gil Vicente FC',
      isHome: false,
      status: 'played',
      homeGoals: 1,
      awayGoals: 2,
      location: 'Ponte de Vagos',
    },

    // Jogos Disputados — Taça de Portugal Feminina
    {
      id: 'fix-tp3-scbraga',
      round: '3.ª Eliminatória',
      date: '2026-11-15',
      competition: 'Taça de Portugal',
      homeTeam: 'Gil Vicente FC',
      awayTeam: 'SC Braga',
      isHome: true,
      status: 'played',
      homeGoals: 0,
      awayGoals: 1,
      location: 'Complexo Desportivo de São Martinho (Barcelos)',
    },
    {
      id: 'fix-tp2-cruz',
      round: '2.ª Eliminatória',
      date: '2026-10-25',
      competition: 'Taça de Portugal',
      homeTeam: 'Sporting da Cruz',
      awayTeam: 'Gil Vicente FC',
      isHome: false,
      status: 'played',
      homeGoals: 0,
      awayGoals: 29,
      location: 'Campo do Sporting da Cruz',
    },
    {
      id: 'fix-tp1-freiriz',
      round: '1.ª Eliminatória',
      date: '2026-10-04',
      competition: 'Taça de Portugal',
      homeTeam: 'O.S. Regadinhas Freiriz',
      awayTeam: 'Gil Vicente FC',
      isHome: false,
      status: 'played',
      homeGoals: 0,
      awayGoals: 23,
      location: 'Campo de Jogos de Freiriz',
    },
  ],
};
