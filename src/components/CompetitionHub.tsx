'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Trophy,
  Calendar,
  CheckCircle2,
  MapPin,
  Clock,
  RefreshCw,
  Edit3,
  Save,
  Plus,
  Trash2,
  X,
  Home,
  Plane,
  TrendingUp,
} from 'lucide-react';
import { secureFetch } from '@/lib/authGuard';
import {
  CompetitionData,
  CompetitionFixture,
  FixtureCompetition,
  StandingRow,
  DEFAULT_COMPETITION_DATA,
  sortStandings,
  getGilOutcome,
} from '@/data/competitionData';

interface CompetitionHubProps {
  canEdit?: boolean;
}

const LOCAL_CACHE_KEY = 'femperf_competition_data_v2';

function formatPtDate(dateStr: string): { dayMonth: string; weekday: string; full: string } {
  try {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
    const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    return {
      dayMonth: `${String(d).padStart(2, '0')} ${months[(m || 1) - 1]}`,
      weekday: weekdays[dt.getDay()],
      full: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`,
    };
  } catch {
    return { dayMonth: dateStr, weekday: '', full: dateStr };
  }
}

function getDaysUntil(dateStr: string): number {
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetMid = new Date(y, (m || 1) - 1, d || 1).getTime();
  return Math.round((targetMid - todayMid) / (1000 * 60 * 60 * 24));
}

export const CompetitionHub: React.FC<CompetitionHubProps> = ({ canEdit = false }) => {
  const [data, setData] = useState<CompetitionData>(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(LOCAL_CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.standings?.length && Array.isArray(parsed.fixtures)) {
            return { ...parsed, standings: sortStandings(parsed.standings) };
          }
        }
      } catch {}
    }
    return {
      ...DEFAULT_COMPETITION_DATA,
      standings: sortStandings(DEFAULT_COMPETITION_DATA.standings),
    };
  });

  const [subView, setSubView] = useState<'standings' | 'upcoming' | 'played'>('standings');
  const [standingsSource, setStandingsSource] = useState<'sofascore' | 'club'>('sofascore');
  const [compFilter, setCompFilter] = useState<'all' | 'II Divisão' | 'Taça de Portugal'>('all');
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Admin editor states
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [draft, setDraft] = useState<CompetitionData | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  // New fixture form state
  const [showAddFixture, setShowAddFixture] = useState<boolean>(false);
  const [newRound, setNewRound] = useState<string>('');
  const [newDate, setNewDate] = useState<string>('');
  const [newTime, setNewTime] = useState<string>('15:00');
  const [newComp, setNewComp] = useState<FixtureCompetition>('II Divisão');
  const [newOpponent, setNewOpponent] = useState<string>('');
  const [newIsHome, setNewIsHome] = useState<boolean>(true);
  const [newLocation, setNewLocation] = useState<string>('Barcelos');

  const fetchFromCloud = async () => {
    setIsLoading(true);
    try {
      const res = await secureFetch(`/api/competition?t=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json?.data?.standings?.length) {
          const normalized: CompetitionData = {
            ...json.data,
            standings: sortStandings(json.data.standings),
          };
          setData(normalized);
          try {
            localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(normalized));
          } catch {}
        }
      }
    } catch (e) {
      console.warn('Erro ao sincronizar classificação:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchFromCloud();
  }, []);

  const sortedStandings = useMemo(() => sortStandings(data.standings), [data.standings]);

  const gilIndex = useMemo(
    () => sortedStandings.findIndex((r) => r.isGilVicente || r.team.toLowerCase().includes('gil vicente')),
    [sortedStandings]
  );
  const gilRow = gilIndex >= 0 ? sortedStandings[gilIndex] : null;
  const gilPosition = gilIndex >= 0 ? gilIndex + 1 : null;

  const upcomingFixtures = useMemo(() => {
    return data.fixtures
      .filter((f) => f.status === 'upcoming')
      .filter((f) => compFilter === 'all' || f.competition === compFilter)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [data.fixtures, compFilter]);

  const playedFixtures = useMemo(() => {
    return data.fixtures
      .filter((f) => f.status === 'played')
      .filter((f) => compFilter === 'all' || f.competition === compFilter)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [data.fixtures, compFilter]);

  const allUpcomingCount = useMemo(
    () => data.fixtures.filter((f) => f.status === 'upcoming').length,
    [data.fixtures]
  );
  const allPlayedCount = useMemo(
    () => data.fixtures.filter((f) => f.status === 'played').length,
    [data.fixtures]
  );

  // Next scheduled match across all competitions
  const nextMatch = useMemo(() => {
    const list = data.fixtures
      .filter((f) => f.status === 'upcoming')
      .sort((a, b) => a.date.localeCompare(b.date));
    return list[0] || null;
  }, [data.fixtures]);

  // Last 5 II Divisão results (oldest -> newest for classic form pill reading)
  const leagueForm = useMemo(() => {
    return data.fixtures
      .filter((f) => f.status === 'played' && f.competition === 'II Divisão')
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-5)
      .map((f) => ({ id: f.id, outcome: getGilOutcome(f), round: f.round }));
  }, [data.fixtures]);

  // Admin editor handlers
  const handleStartEdit = () => {
    setDraft(JSON.parse(JSON.stringify(data)));
    setIsEditing(true);
    setShowAddFixture(false);
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setDraft(null);
    setShowAddFixture(false);
  };

  const handleUpdateStandingField = (idx: number, field: keyof StandingRow, rawVal: string) => {
    if (!draft) return;
    const nextStandings = [...draft.standings];
    const numVal = Math.max(0, parseInt(rawVal || '0', 10) || 0);
    const updated = { ...nextStandings[idx], [field]: numVal };
    updated.played = updated.won + updated.drawn + updated.lost;
    updated.goalDiff = updated.goalsFor - updated.goalsAgainst;
    updated.points = updated.won * 3 + updated.drawn;
    nextStandings[idx] = updated;
    setDraft({ ...draft, standings: nextStandings });
  };

  const handleUpdateFixture = (id: string, patch: Partial<CompetitionFixture>) => {
    if (!draft) return;
    const nextFixtures = draft.fixtures.map((f) => (f.id === id ? { ...f, ...patch } : f));
    setDraft({ ...draft, fixtures: nextFixtures });
  };

  const handleDeleteFixture = (id: string) => {
    if (!draft) return;
    setDraft({ ...draft, fixtures: draft.fixtures.filter((f) => f.id !== id) });
  };

  const handleAddFixture = () => {
    if (!draft || !newOpponent.trim() || !newDate) return;
    const newFix: CompetitionFixture = {
      id: `fix-${Date.now()}`,
      round: newRound.trim() || 'Jogo',
      date: newDate,
      time: newTime || '15:00',
      competition: newComp,
      homeTeam: newIsHome ? 'Gil Vicente FC' : newOpponent.trim(),
      awayTeam: newIsHome ? newOpponent.trim() : 'Gil Vicente FC',
      isHome: newIsHome,
      status: 'upcoming',
      homeGoals: null,
      awayGoals: null,
      location: newLocation.trim() || (newIsHome ? 'Barcelos' : ''),
    };
    setDraft({ ...draft, fixtures: [newFix, ...draft.fixtures] });
    setNewRound('');
    setNewDate('');
    setNewOpponent('');
    setShowAddFixture(false);
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    setIsSaving(true);
    try {
      const payload: CompetitionData = {
        ...draft,
        standings: sortStandings(draft.standings),
        updatedAt: new Date().toISOString(),
      };
      const res = await secureFetch('/api/competition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const json = await res.json();
        const saved = json.data || payload;
        setData(saved);
        try {
          localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(saved));
        } catch {}
        setIsEditing(false);
        setDraft(null);
        setToast('✅ Classificação e calendário atualizados para todo o plantel!');
        setTimeout(() => setToast(null), 4000);
      } else {
        setToast('❌ Não foi possível guardar na nuvem. Tenta novamente.');
        setTimeout(() => setToast(null), 4000);
      }
    } catch {
      setToast('❌ Erro de ligação ao guardar na nuvem.');
      setTimeout(() => setToast(null), 4000);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toast Notification */}
      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/70 px-4 py-2.5 text-xs font-bold text-emerald-200 shadow-lg">
          {toast}
        </div>
      )}

      {/* Hero Summary Card */}
      <div className="relative overflow-hidden rounded-2xl border border-brand-blue/40 bg-gradient-to-br from-slate-900 via-[#0C2340] to-slate-950 p-4 sm:p-5 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                <Trophy className="h-3 w-3" /> {data.season}
              </span>
              <span className="text-[11px] font-bold text-sky-300">{data.phaseName}</span>
            </div>
            <h2 className="mt-1.5 text-base sm:text-lg font-black text-white tracking-tight">
              {data.competitionName}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchFromCloud}
              disabled={isLoading}
              title="Atualizar dados da nuvem"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-slate-700 transition-all"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-sky-400' : ''}`} />
              <span className="hidden sm:inline">Atualizar</span>
            </button>

            {canEdit && !isEditing && (
              <button
                type="button"
                onClick={handleStartEdit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-amber-400 transition-all shadow-md"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Editar</span>
              </button>
            )}
          </div>
        </div>

        {/* Gil Vicente FC KPI Strip */}
        {gilRow && (
          <div className="mt-4 grid grid-cols-4 gap-2">
            <div className="rounded-xl bg-slate-950/60 border border-sky-500/30 p-2.5 text-center">
              <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400">Posição</div>
              <div className="mt-0.5 text-xl sm:text-2xl font-black text-amber-400">
                {gilPosition}.º
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/60 border border-emerald-500/30 p-2.5 text-center">
              <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400">Pontos</div>
              <div className="mt-0.5 text-xl sm:text-2xl font-black text-emerald-400">
                {gilRow.points}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/60 border border-slate-700/60 p-2.5 text-center">
              <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400">V • E • D</div>
              <div className="mt-1 text-xs sm:text-sm font-black text-white">
                <span className="text-emerald-400">{gilRow.won}</span>
                <span className="text-slate-500"> - </span>
                <span className="text-amber-400">{gilRow.drawn}</span>
                <span className="text-slate-500"> - </span>
                <span className="text-rose-400">{gilRow.lost}</span>
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/60 border border-slate-700/60 p-2.5 text-center">
              <div className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-slate-400">Golos</div>
              <div className="mt-1 text-xs sm:text-sm font-black text-white">
                {gilRow.goalsFor}:{gilRow.goalsAgainst}{' '}
                <span className={gilRow.goalDiff >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  ({gilRow.goalDiff >= 0 ? `+${gilRow.goalDiff}` : gilRow.goalDiff})
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Recent League Form */}
        {leagueForm.length > 0 && (
          <div className="mt-3 flex items-center justify-between flex-wrap gap-2 border-t border-white/10 pt-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
              <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
              <span>Forma recente (II Divisão):</span>
            </div>
            <div className="flex items-center gap-1.5">
              {leagueForm.map((item) => {
                const label = item.outcome === 'W' ? 'V' : item.outcome === 'D' ? 'E' : 'D';
                const cls =
                  item.outcome === 'W'
                    ? 'bg-emerald-500 text-slate-950'
                    : item.outcome === 'D'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-rose-500 text-white';
                return (
                  <span
                    key={item.id}
                    title={item.round}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-black shadow-sm ${cls}`}
                  >
                    {label}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Next Match Spotlight Card */}
      {nextMatch && !isEditing && (
        <div className="rounded-2xl border border-amber-500/35 bg-gradient-to-r from-amber-950/35 via-slate-900 to-slate-900 p-4 shadow-lg">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
                <Calendar className="h-3 w-3" /> Próximo Jogo
              </span>
              <span className="text-[11px] font-bold text-slate-300">
                {nextMatch.competition} • {nextMatch.round}
              </span>
            </div>
            {(() => {
              const days = getDaysUntil(nextMatch.date);
              const label =
                days < 0
                  ? 'A confirmar'
                  : days === 0
                  ? 'É HOJE!'
                  : days === 1
                  ? 'Amanhã'
                  : `Faltam ${days} dias`;
              return (
                <span className="rounded-lg bg-brand-red/20 border border-brand-red/40 px-2 py-0.5 text-[10px] font-black text-rose-300">
                  {label}
                </span>
              );
            })()}
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 border border-slate-800 px-3 py-3">
            <div className="flex-1 text-right">
              <span
                className={`text-xs sm:text-sm font-black ${
                  nextMatch.homeTeam.toLowerCase().includes('gil vicente') ? 'text-sky-300' : 'text-white'
                }`}
              >
                {nextMatch.homeTeam}
              </span>
            </div>
            <div className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-[11px] font-black text-amber-300 shrink-0">
              VS
            </div>
            <div className="flex-1 text-left">
              <span
                className={`text-xs sm:text-sm font-black ${
                  nextMatch.awayTeam.toLowerCase().includes('gil vicente') ? 'text-sky-300' : 'text-white'
                }`}
              >
                {nextMatch.awayTeam}
              </span>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1 font-bold">
                <Calendar className="h-3.5 w-3.5 text-amber-400" />
                {formatPtDate(nextMatch.date).weekday}, {formatPtDate(nextMatch.date).full}
              </span>
              {nextMatch.time && (
                <span className="inline-flex items-center gap-1 font-bold">
                  <Clock className="h-3.5 w-3.5 text-sky-400" />
                  {nextMatch.time}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black ${
                  nextMatch.isHome
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                }`}
              >
                {nextMatch.isHome ? <Home className="h-3 w-3" /> : <Plane className="h-3 w-3" />}
                {nextMatch.isHome ? 'Casa' : 'Fora'}
              </span>
              {nextMatch.location && (
                <span className="inline-flex items-center gap-1 text-slate-400 font-medium">
                  <MapPin className="h-3 w-3" />
                  {nextMatch.location}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================== ADMIN EDITOR MODE ==================== */}
      {canEdit && isEditing && draft ? (
        <div className="space-y-4 rounded-2xl border border-amber-500/40 bg-slate-900/95 p-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <h3 className="text-sm font-black text-amber-300">✏️ Modo de Edição — Classificação & Calendário</h3>
              <p className="text-[11px] text-slate-400">
                Os Jogos (J), Diferença de Golos (DG) e Pontos (PTS) são calculados automaticamente.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelEdit}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-700"
              >
                <X className="h-3.5 w-3.5" /> Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {isSaving ? 'A guardar...' : 'Guardar na Nuvem'}
              </button>
            </div>
          </div>

          {/* Editable Standings */}
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-sky-300 mb-2">
              Tabela Classificativa ({draft.phaseName})
            </h4>
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="px-2.5 py-2">Equipa</th>
                    <th className="px-1.5 py-2 text-center">V</th>
                    <th className="px-1.5 py-2 text-center">E</th>
                    <th className="px-1.5 py-2 text-center">D</th>
                    <th className="px-1.5 py-2 text-center">GM</th>
                    <th className="px-1.5 py-2 text-center">GS</th>
                    <th className="px-2 py-2 text-center">PTS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {draft.standings.map((row, idx) => (
                    <tr key={row.team} className={row.isGilVicente ? 'bg-sky-950/35' : 'bg-slate-900/40'}>
                      <td className="px-2.5 py-2 font-bold text-white whitespace-nowrap">{row.team}</td>
                      {(['won', 'drawn', 'lost', 'goalsFor', 'goalsAgainst'] as const).map((field) => (
                        <td key={field} className="px-1 py-1.5 text-center">
                          <input
                            type="number"
                            min={0}
                            value={row[field]}
                            onChange={(e) => handleUpdateStandingField(idx, field, e.target.value)}
                            className="w-12 rounded-lg border border-slate-700 bg-slate-950 px-1.5 py-1 text-center text-xs font-bold text-white focus:border-sky-400 focus:outline-none"
                          />
                        </td>
                      ))}
                      <td className="px-2 py-2 text-center font-black text-emerald-400">{row.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Editable Fixtures */}
          <div className="space-y-2.5 pt-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-black uppercase tracking-wider text-sky-300">
                Jogos (Próximos & Disputados)
              </h4>
              <button
                type="button"
                onClick={() => setShowAddFixture(!showAddFixture)}
                className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 border border-sky-500/40 px-2.5 py-1 text-[11px] font-bold text-sky-300 hover:bg-sky-500/30"
              >
                <Plus className="h-3.5 w-3.5" /> Adicionar Jogo
              </button>
            </div>

            {showAddFixture && (
              <div className="rounded-xl border border-sky-500/40 bg-slate-950/90 p-3 space-y-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Jornada / Ronda (ex: Jornada 11)"
                    value={newRound}
                    onChange={(e) => setNewRound(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="time"
                    value={newTime}
                    onChange={(e) => setNewTime(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <select
                    value={newComp}
                    onChange={(e) => setNewComp(e.target.value as FixtureCompetition)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="II Divisão">II Divisão</option>
                    <option value="Taça de Portugal">Taça de Portugal</option>
                    <option value="Jogo de Treino">Jogo de Treino</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Adversário"
                    value={newOpponent}
                    onChange={(e) => setNewOpponent(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <select
                    value={newIsHome ? 'home' : 'away'}
                    onChange={(e) => setNewIsHome(e.target.value === 'home')}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="home">🏠 Em Casa</option>
                    <option value="away">✈️ Fora</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Local / Estádio"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddFixture}
                    className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-sky-400"
                  >
                    Adicionar
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {[...draft.fixtures]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((f) => (
                  <div
                    key={f.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-xs"
                  >
                    <div className="min-w-[170px] flex-1">
                      <div className="font-bold text-white">
                        {f.homeTeam} vs {f.awayTeam}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {f.competition} • {f.round} • {f.date}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={f.status}
                        onChange={(e) =>
                          handleUpdateFixture(f.id, {
                            status: e.target.value as 'played' | 'upcoming',
                            homeGoals: e.target.value === 'played' ? (f.homeGoals ?? 0) : null,
                            awayGoals: e.target.value === 'played' ? (f.awayGoals ?? 0) : null,
                          })
                        }
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                      >
                        <option value="upcoming">Agendado</option>
                        <option value="played">Disputado</option>
                      </select>

                      {f.status === 'played' ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            value={f.homeGoals ?? 0}
                            onChange={(e) =>
                              handleUpdateFixture(f.id, { homeGoals: parseInt(e.target.value || '0', 10) || 0 })
                            }
                            className="w-11 rounded-lg border border-slate-700 bg-slate-900 px-1 py-1 text-center font-bold text-white"
                          />
                          <span className="text-slate-500 font-bold">-</span>
                          <input
                            type="number"
                            min={0}
                            value={f.awayGoals ?? 0}
                            onChange={(e) =>
                              handleUpdateFixture(f.id, { awayGoals: parseInt(e.target.value || '0', 10) || 0 })
                            }
                            className="w-11 rounded-lg border border-slate-700 bg-slate-900 px-1 py-1 text-center font-bold text-white"
                          />
                        </div>
                      ) : (
                        <input
                          type="date"
                          value={f.date}
                          onChange={(e) => handleUpdateFixture(f.id, { date: e.target.value })}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-white"
                        />
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteFixture(f.id)}
                        title="Remover jogo"
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-400 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Sub-Navigation Pills */}
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-dark-card p-1.5 border border-slate-800">
            <button
              type="button"
              onClick={() => setSubView('standings')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-black transition-all ${
                subView === 'standings'
                  ? 'bg-amber-400 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Trophy className="h-3.5 w-3.5 shrink-0" />
              <span>Classificação</span>
            </button>

            <button
              type="button"
              onClick={() => setSubView('upcoming')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-black transition-all ${
                subView === 'upcoming'
                  ? 'bg-sky-400 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>Próximos ({allUpcomingCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setSubView('played')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-black transition-all ${
                subView === 'played'
                  ? 'bg-emerald-400 text-slate-950 shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>Realizados ({allPlayedCount})</span>
            </button>
          </div>

          {/* VIEW 1: STANDINGS TABLE (Live SofaScore Widget + Club Regulation Table) */}
          {subView === 'standings' && (
            <div className="space-y-3">
              {/* Source Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStandingsSource('sofascore')}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-black transition-all ${
                      standingsSource === 'sofascore'
                        ? 'bg-emerald-500 text-slate-950 shadow-sm'
                        : 'bg-slate-800/80 text-slate-300 hover:text-white'
                    }`}
                  >
                    <span className="inline-block h-2 w-2 rounded-full bg-current animate-pulse" />
                    <span>Ao Vivo • SofaScore</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStandingsSource('club')}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-black transition-all ${
                      standingsSource === 'club'
                        ? 'bg-sky-400 text-slate-950 shadow-sm'
                        : 'bg-slate-800/80 text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>Tabela Clube (Top {data.promotionSpots || 3})</span>
                  </button>
                </div>

                <a
                  href="https://resultados.fpf.pt/Competition/Details?competitionId=29910&seasonId=106"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-bold text-sky-400 hover:text-sky-300 underline underline-offset-2"
                >
                  FPF Oficial ↗
                </a>
              </div>

              {standingsSource === 'sofascore' ? (
                <div className="rounded-2xl border border-slate-800 bg-dark-card overflow-hidden shadow-lg">
                  <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 bg-slate-900/70">
                    <div className="flex items-center gap-2">
                      <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="text-xs font-black uppercase tracking-wider text-white">
                        Classificação Automática • {data.phaseName}
                      </span>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-300">Tempo Real</span>
                  </div>

                  <div className="bg-white p-2 sm:p-3 flex justify-center">
                    <iframe
                      id="sofa-standings-embed-97061-102339"
                      title="Classificação da liga"
                      src="https://widgets.sofascore.com/pt-PT/embed/tournament/97061/season/102339/standings/II%20Divisao%2C%20Women%2026%2F27%2C%20Group%20North?widgetTitle=II%20Divisao%2C%20Women%2026%2F27%2C%20Group%20North&showCompetitionLogo=true"
                      style={{ height: '563px', maxWidth: '768px', width: '100%' }}
                      frameBorder="0"
                      scrolling="no"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-950/80 border-t border-slate-800 text-[10px] text-slate-400">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-400" />
                        <span className="text-emerald-300 font-bold">2.ª Fase • Apuramento de Campeão / Subida (Top {data.promotionSpots || 3})</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-500/70" />
                        <span>2.ª Fase • Manutenção e Descida (4.º ao 6.º)</span>
                      </div>
                    </div>
                    <div>
                      Classificação fornecida pelo{' '}
                      <a
                        target="_blank"
                        rel="noopener noreferrer"
                        href="https://www.sofascore.com/pt-pt/football/tournament/portugal/campeonato-nacional-ii-women/29391#id:102339"
                        className="font-bold text-sky-400 hover:text-sky-300 underline underline-offset-2"
                      >
                        Sofascore ↗
                      </a>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-800 bg-dark-card overflow-hidden shadow-lg">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/70">
                    <span className="text-xs font-black uppercase tracking-wider text-white">
                      Tabela Classificativa • {data.phaseName}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400">
                      {sortedStandings.length} Equipas
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-950/80 text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-800">
                          <th className="py-2.5 pl-3 pr-1.5 w-8 text-center">#</th>
                          <th className="py-2.5 px-2">Equipa</th>
                          <th className="py-2.5 px-1.5 text-center">J</th>
                          <th className="py-2.5 px-1.5 text-center">V</th>
                          <th className="py-2.5 px-1.5 text-center">E</th>
                          <th className="py-2.5 px-1.5 text-center">D</th>
                          <th className="py-2.5 px-1.5 text-center hidden sm:table-cell">GM:GS</th>
                          <th className="py-2.5 px-1.5 text-center">DG</th>
                          <th className="py-2.5 pl-1.5 pr-3 text-center text-white">PTS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 text-xs">
                        {sortedStandings.map((row, idx) => {
                          const pos = idx + 1;
                          const isGil = Boolean(row.isGilVicente || row.team.toLowerCase().includes('gil vicente'));
                          const promoSpots = data.promotionSpots || 3;
                          const isPromotionZone = pos <= promoSpots;

                          return (
                            <tr
                              key={row.team}
                              className={`transition-colors ${
                                isGil
                                  ? 'bg-gradient-to-r from-[#0C2340] via-sky-950/60 to-slate-900/60 font-bold'
                                  : 'hover:bg-slate-800/30'
                              }`}
                            >
                              <td className="py-3 pl-3 pr-1.5 text-center relative">
                                <span
                                  className={`absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r-full ${
                                    isPromotionZone ? 'bg-emerald-400' : 'bg-amber-500/60'
                                  }`}
                                  title={isPromotionZone ? '2.ª Fase • Apuramento de Campeão / Subida' : '2.ª Fase • Manutenção e Descida'}
                                />
                                <span
                                  className={`inline-flex h-6 w-6 items-center justify-center rounded-lg text-[11px] font-black ${
                                    isGil
                                      ? 'bg-brand-red text-white shadow-sm'
                                      : isPromotionZone
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  {pos}
                                </span>
                              </td>
                              <td className="py-3 px-2">
                                <div className="flex items-center gap-2">
                                  <span className={`truncate ${isGil ? 'text-white font-black' : 'text-slate-200 font-semibold'}`}>
                                    {row.team}
                                  </span>
                                  {isGil && (
                                    <span className="shrink-0 rounded-md bg-brand-red/25 border border-brand-red/50 px-1.5 py-0.5 text-[9px] font-black uppercase text-rose-300">
                                      GVFC
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-1.5 text-center text-slate-300 font-semibold">{row.played}</td>
                              <td className="py-3 px-1.5 text-center text-emerald-400 font-semibold">{row.won}</td>
                              <td className="py-3 px-1.5 text-center text-amber-300 font-semibold">{row.drawn}</td>
                              <td className="py-3 px-1.5 text-center text-rose-400 font-semibold">{row.lost}</td>
                              <td className="py-3 px-1.5 text-center text-slate-400 hidden sm:table-cell">
                                {row.goalsFor}:{row.goalsAgainst}
                              </td>
                              <td
                                className={`py-3 px-1.5 text-center font-bold ${
                                  row.goalDiff > 0
                                    ? 'text-emerald-400'
                                    : row.goalDiff < 0
                                    ? 'text-rose-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                              </td>
                              <td className="py-3 pl-1.5 pr-3 text-center">
                                <span
                                  className={`inline-block min-w-[28px] rounded-lg px-2 py-0.5 text-xs font-black ${
                                    isGil
                                      ? 'bg-amber-400 text-slate-950'
                                      : 'bg-slate-800/90 text-white'
                                  }`}
                                >
                                  {row.points}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-950/60 border-t border-slate-800 text-[10px] text-slate-400">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1.5">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-400" />
                        <span className="text-emerald-300 font-bold">2.ª Fase • Apuramento de Campeão / Subida (Top {data.promotionSpots || 3})</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="inline-block h-2.5 w-2.5 rounded-sm bg-amber-500/70" />
                        <span>2.ª Fase • Manutenção e Descida ({(data.promotionSpots || 3) + 1}.º ao {sortedStandings.length}.º)</span>
                      </div>
                    </div>
                    <span>Atualizado: {new Date(data.updatedAt).toLocaleDateString('pt-PT')}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* VIEW 2: UPCOMING FIXTURES */}
          {subView === 'upcoming' && (
            <div className="space-y-2.5">
              {upcomingFixtures.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-dark-card p-6 text-center text-xs text-slate-400">
                  Não há jogos futuros registados de momento.
                </div>
              ) : (
                upcomingFixtures.map((f) => {
                  const dt = formatPtDate(f.date);
                  const days = getDaysUntil(f.date);
                  return (
                    <div
                      key={f.id}
                      className="rounded-2xl border border-slate-800 bg-dark-card p-3.5 shadow-md hover:border-sky-500/40 transition-all"
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md bg-sky-500/20 border border-sky-500/30 px-2 py-0.5 text-[10px] font-black text-sky-300">
                            {f.competition}
                          </span>
                          <span className="text-[11px] font-bold text-slate-300">{f.round}</span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black ${
                            f.isHome
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                          }`}
                        >
                          {f.isHome ? <Home className="h-3 w-3" /> : <Plane className="h-3 w-3" />}
                          {f.isHome ? 'Casa' : 'Fora'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 py-1.5">
                        <div className="flex-1 text-right">
                          <span
                            className={`text-xs sm:text-sm font-black ${
                              f.homeTeam.toLowerCase().includes('gil vicente') ? 'text-amber-300' : 'text-white'
                            }`}
                          >
                            {f.homeTeam}
                          </span>
                        </div>
                        <div className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-[10px] font-black text-slate-300 shrink-0">
                          {f.time || 'VS'}
                        </div>
                        <div className="flex-1 text-left">
                          <span
                            className={`text-xs sm:text-sm font-black ${
                              f.awayTeam.toLowerCase().includes('gil vicente') ? 'text-amber-300' : 'text-white'
                            }`}
                          >
                            {f.awayTeam}
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-300">
                          <Calendar className="h-3.5 w-3.5 text-sky-400" />
                          {dt.weekday}, {dt.full}
                        </span>
                        <div className="flex items-center gap-2">
                          {f.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3" /> {f.location}
                            </span>
                          )}
                          {days >= 0 && (
                            <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                              {days === 0 ? 'Hoje' : `${days}d`}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* VIEW 3: PLAYED FIXTURES */}
          {subView === 'played' && (
            <div className="space-y-3">
              {/* Competition Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(['all', 'II Divisão', 'Taça de Portugal'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCompFilter(cat)}
                    className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-black transition-all border ${
                      compFilter === cat
                        ? 'bg-brand-lime text-slate-950 border-brand-lime'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    {cat === 'all' ? 'Todos os Jogos' : cat}
                  </button>
                ))}
              </div>

              {playedFixtures.length === 0 ? (
                <div className="rounded-2xl border border-slate-800 bg-dark-card p-6 text-center text-xs text-slate-400">
                  Nenhum jogo encontrado para este filtro.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {playedFixtures.map((f) => {
                    const dt = formatPtDate(f.date);
                    const outcome = getGilOutcome(f);
                    const badgeLabel = outcome === 'W' ? 'Vitória' : outcome === 'D' ? 'Empate' : 'Derrota';
                    const badgeCls =
                      outcome === 'W'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : outcome === 'D'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-rose-500/20 text-rose-300 border-rose-500/40';

                    return (
                      <div
                        key={f.id}
                        className="rounded-2xl border border-slate-800 bg-dark-card p-3.5 shadow-md"
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`rounded-md px-2 py-0.5 text-[10px] font-black border ${
                                f.competition === 'Taça de Portugal'
                                  ? 'bg-purple-500/20 text-purple-300 border-purple-500/30'
                                  : 'bg-sky-500/20 text-sky-300 border-sky-500/30'
                              }`}
                            >
                              {f.competition}
                            </span>
                            <span className="text-[11px] font-bold text-slate-300">{f.round}</span>
                          </div>
                          {outcome && (
                            <span className={`rounded-md border px-2 py-0.5 text-[10px] font-black uppercase ${badgeCls}`}>
                              {badgeLabel}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 py-1.5">
                          <div className="flex-1 text-right">
                            <span
                              className={`text-xs sm:text-sm font-black ${
                                f.homeTeam.toLowerCase().includes('gil vicente') ? 'text-amber-300' : 'text-white'
                              }`}
                            >
                              {f.homeTeam}
                            </span>
                          </div>
                          <div className="px-3 py-1 rounded-xl bg-slate-950 border border-slate-700 text-sm font-black text-white tracking-wider shrink-0">
                            {f.homeGoals ?? '-'} <span className="text-slate-500">-</span> {f.awayGoals ?? '-'}
                          </div>
                          <div className="flex-1 text-left">
                            <span
                              className={`text-xs sm:text-sm font-black ${
                                f.awayTeam.toLowerCase().includes('gil vicente') ? 'text-amber-300' : 'text-white'
                              }`}
                            >
                              {f.awayTeam}
                            </span>
                          </div>
                        </div>

                        <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                          <span className="font-semibold text-slate-300">
                            {dt.weekday}, {dt.full} • {f.isHome ? '🏠 Casa' : '✈️ Fora'}
                          </span>
                          {f.location && (
                            <span className="inline-flex items-center gap-1 truncate max-w-[220px]">
                              <MapPin className="h-3 w-3 shrink-0" /> {f.location}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
