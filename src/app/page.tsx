'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Athlete } from '@/lib/types';
import { getStoredActiveAthlete, setStoredActiveAthleteId, setAthleteSession, getAthleteSessionId, clearAthleteSession, isClubAccessGranted, syncAllDataFromCloud } from '@/lib/storage';
import { getTodayLocalDateStr } from '@/lib/reminderUtils';
import { initRealtimeCloudSync } from '@/lib/supabase';
import { Header } from '@/components/Header';
import { AthleteSelector } from '@/components/AthleteSelector';
import { WellnessForm } from '@/components/WellnessForm';
import { RPEForm } from '@/components/RPEForm';
import { HydrationDashboard } from '@/components/HydrationDashboard';
import { AdminDashboard } from '@/components/AdminDashboard';
import { PhysioDashboard } from '@/components/PhysioDashboard';
import { AthleteProfileModal } from '@/components/AthleteProfileModal';
import { AppAccessGate } from '@/components/AppAccessGate';
import { ReminderBanner } from '@/components/ReminderBanner';
import { AthleteComplementaryWorkCard } from '@/components/AthleteComplementaryWorkCard';
import { AthleteMobilityPlanCard } from '@/components/AthleteMobilityPlanCard';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { PwaInstallFooterControl } from '@/components/PwaInstallHelper';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { MatchDashboard } from '@/components/MatchDashboard';
import { MatchMinutesDashboard } from '@/components/MatchMinutesDashboard';
import { AthleteNutritionCard } from '@/components/AthleteNutritionCard';
import { CompetitionHub } from '@/components/CompetitionHub';
import { isGoalkeeper } from '@/lib/data';
import { HeartPulse, Dumbbell, Droplet, Scale, User, Shield, Stethoscope, AlertTriangle, Trash2, CheckCircle2, AlertCircle, Zap, Clock, Apple, Trophy } from 'lucide-react';

const VIEW_MODE_KEY = 'femperf_active_view_mode';

function MainAppContent() {
  const { t } = useLanguage();

  const [hasClubAccess, setHasClubAccess] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return isClubAccessGranted();
    }
    return false;
  });

  const [activeAthlete, setActiveAthlete] = useState<Athlete | null>(() => {
    if (typeof window !== 'undefined') {
      return getStoredActiveAthlete();
    }
    return null;
  });

  const [isProfileOpen, setIsProfileOpen] = useState<boolean>(false);

  const [isAdminOpen, setIsAdminOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('kiosk') === 'true' || params.get('admin') === 'true') return true;
      return localStorage.getItem(VIEW_MODE_KEY) === 'admin';
    }
    return false;
  });

  const [isPhysioOpen, setIsPhysioOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(VIEW_MODE_KEY) === 'physio';
    }
    return false;
  });

  const [isChangingAthlete, setIsChangingAthlete] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('kiosk') === 'true' || params.get('admin') === 'true') return false;
      const mode = localStorage.getItem(VIEW_MODE_KEY);
      if (mode === 'admin' || mode === 'physio') return false;
      const stored = getStoredActiveAthlete();
      return !stored;
    }
    return true;
  });

  const [activeTab, setActiveTabState] = useState<'wellness' | 'rpe' | 'hydration' | 'matchday' | 'matchMinutes' | 'nutrition' | 'competition'>(() => {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('femperf_athlete_active_tab') as any;
      if (stored === 'wellness' || stored === 'rpe' || stored === 'hydration' || stored === 'matchday' || stored === 'matchMinutes' || stored === 'nutrition' || stored === 'competition') return stored;
    }
    return 'wellness';
  });

  const setActiveTab = (tab: 'wellness' | 'rpe' | 'hydration' | 'matchday' | 'matchMinutes' | 'nutrition' | 'competition') => {
    setActiveTabState(tab);
    if (typeof window !== 'undefined') {
      localStorage.setItem('femperf_athlete_active_tab', tab);
    }
  };

  // Goalkeepers (GR) do not use GPS and do not have access to match GPS reports
  const isAthleteGoalkeeper = useMemo(() => {
    if (!activeAthlete) return false;
    return activeAthlete.position === 'GR' || isGoalkeeper(activeAthlete.name);
  }, [activeAthlete]);

  // If a goalkeeper had matchday selected previously, redirect her to wellness
  useEffect(() => {
    if (isAthleteGoalkeeper && activeTab === 'matchday') {
      setActiveTab('wellness');
    }
  }, [isAthleteGoalkeeper, activeTab]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('kiosk') === 'true' || params.get('admin') === 'true') {
        setIsAdminOpen(true);
        setIsChangingAthlete(false);
      }
    }
  }, []);

  const [globalFeedback, setGlobalFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleQuickClearCache = async () => {
    setGlobalFeedback(null);
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((name) => caches.delete(name)));
      }
      if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.unregister();
        }
      }
      if (typeof window !== 'undefined') {
        sessionStorage.clear();
      }
      syncAllDataFromCloud();

      setGlobalFeedback({ type: 'success', message: 'Cache limpa com sucesso! A recarregar a aplicação...' });
      setTimeout(() => {
        try {
          const u = new URL(window.location.href);
          u.searchParams.set('refresh', String(Date.now()));
          window.location.replace(u.pathname + u.search + u.hash);
        } catch {
          window.location.reload();
        }
      }, 700);
    } catch (e: any) {
      setGlobalFeedback({ type: 'error', message: `Erro ao limpar cache: ${e?.message || 'Falha desconhecida.'}` });
      setTimeout(() => setGlobalFeedback(null), 5000);
    }
  };

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [currentDayKey, setCurrentDayKey] = useState<string>(() => getTodayLocalDateStr());
  const currentDayRef = useRef<string>(currentDayKey);

  useEffect(() => {
    setIsLoaded(true);

    // Helper: detect calendar day rollover when a pinned iOS/Android PWA resumes on a new morning
    const checkDayRolloverAndSync = (forceOnResume = false) => {
      const todayNow = getTodayLocalDateStr();
      if (todayNow !== currentDayRef.current) {
        currentDayRef.current = todayNow;
        setCurrentDayKey(todayNow);
        syncAllDataFromCloud(true);
        return;
      }
      syncAllDataFromCloud(forceOnResume);
    };

    // 1. Initial complete cloud sync
    checkDayRolloverAndSync(false);

    // 2. Real-time Supabase push updates across devices
    const cleanupRealtime = initRealtimeCloudSync(() => {
      syncAllDataFromCloud();
    });

    // 3. Fallback heartbeat poll (every 5 min while active to preserve monthly bandwidth & credits)
    const intervalId = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden) {
        checkDayRolloverAndSync(false);
      }
    }, 300000);

    // 4. Instant day-check & sync on tab focus, visibility change, or iOS/Android PWA wake/resume (pageshow)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setIsOnline(navigator.onLine);
        checkDayRolloverAndSync(false);
      }
    };
    const handleFocus = () => {
      setIsOnline(navigator.onLine);
      checkDayRolloverAndSync(false);
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      setIsOnline(navigator.onLine);
      checkDayRolloverAndSync(Boolean(event?.persisted));
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pageshow', handlePageShow);

    // Check if session athlete is stored
    const sessionId = getAthleteSessionId();
    if (sessionId) {
      const athleteObj = getStoredActiveAthlete();
      if (athleteObj) {
        setActiveAthlete(athleteObj);
        setIsChangingAthlete(false);
      }
    }

    // Online / Offline listener
    const updateOnlineStatus = () => {
      const online = navigator.onLine;
      setIsOnline(online);
      if (online) {
        syncAllDataFromCloud();
      }
    };
    setIsOnline(navigator.onLine);
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);

    // Refresh active athlete state on credentials update
    const handleCredentialsUpdate = () => {
      const athleteObj = getStoredActiveAthlete();
      if (athleteObj) {
        setActiveAthlete(athleteObj);
      }
    };
    window.addEventListener('femperf_credentials_updated', handleCredentialsUpdate);

    return () => {
      cleanupRealtime();
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('femperf_credentials_updated', handleCredentialsUpdate);
      window.removeEventListener('online', updateOnlineStatus);
      window.removeEventListener('offline', updateOnlineStatus);
    };
  }, []);

  const handleSelectAthlete = (athlete: Athlete) => {
    setActiveAthlete(athlete);
    setAthleteSession(athlete.id);
    setIsChangingAthlete(false);
  };

  const handleOpenAdmin = () => {
    setIsAdminOpen(true);
    setIsPhysioOpen(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem(VIEW_MODE_KEY, 'admin');
    }
    syncAllDataFromCloud();
  };

  const handleCloseAdmin = () => {
    setIsAdminOpen(false);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(VIEW_MODE_KEY);
      localStorage.removeItem('femperf_admin_auth');
    }
  };

  const handleOpenPhysio = () => {
    setIsPhysioOpen(true);
    setIsAdminOpen(false);
    if (typeof window !== 'undefined') {
      localStorage.setItem(VIEW_MODE_KEY, 'physio');
    }
    syncAllDataFromCloud();
  };

  const handleClosePhysio = () => {
    setIsPhysioOpen(false);
    if (typeof window !== 'undefined') {
      localStorage.removeItem(VIEW_MODE_KEY);
      localStorage.removeItem('femperf_physio_auth');
    }
  };

  if (!isLoaded) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-dark-bg text-slate-400">
        <div className="flex flex-col items-center space-y-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-800 border-t-brand-lime" />
          <span className="text-xs font-semibold uppercase tracking-wider">A carregar FemPerf...</span>
        </div>
      </div>
    );
  }

  if (!hasClubAccess) {
    return <AppAccessGate onAccessGranted={() => setHasClubAccess(true)} />;
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-dark-bg text-slate-100 selection:bg-brand-lime selection:text-slate-950">
      {/* App Header */}
      <Header
        activeAthlete={activeAthlete}
        onChangeAthlete={() => {
          clearAthleteSession();
          setActiveAthlete(null);
          setIsChangingAthlete(true);
          if (typeof window !== 'undefined') {
            localStorage.removeItem(VIEW_MODE_KEY);
          }
        }}
        onOpenAdmin={handleOpenAdmin}
        onOpenPhysio={handleOpenPhysio}
        onOpenProfile={() => setIsProfileOpen(true)}
        isOnline={isOnline}
      />

      {/* Main Content Area */}
      <main className={`flex-1 px-3 sm:px-4 py-4 ${(activeTab === 'matchday' || activeTab === 'matchMinutes') ? 'max-w-5xl' : activeTab === 'competition' ? 'max-w-3xl' : 'max-w-lg md:max-w-xl lg:max-w-2xl'} mx-auto w-full space-y-4`}>
        <ErrorBoundary fallbackTitle="FemPerf • Gil Vicente FC">
        {/* Home Screen Quick Actions Bar: Limpar Cache */}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleQuickClearCache}
            className="flex items-center justify-center space-x-1.5 rounded-xl border border-amber-500/40 bg-dark-card py-2 px-3.5 text-xs font-black uppercase text-amber-300 hover:bg-slate-800 hover:text-amber-200 active:scale-98 transition-all shadow-md cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="truncate">Limpar Cache</span>
          </button>
        </div>

        {globalFeedback && (
          <div
            className={`flex items-center space-x-2 rounded-xl p-3 text-xs font-extrabold animate-fade-in ${
              globalFeedback.type === 'success'
                ? 'border border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border border-red-500/40 bg-red-500/10 text-red-300'
            }`}
          >
            {globalFeedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
            )}
            <span>{globalFeedback.message}</span>
          </div>
        )}

        {isChangingAthlete || !activeAthlete ? (
          <div className="space-y-4 animate-fade-in">
            <div className="rounded-2xl border border-slate-800 bg-gradient-to-b from-dark-card to-dark-surface p-5 text-center shadow-xl">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-brand-lime/20 text-brand-lime mb-3">
                <User className="h-6 w-6" />
              </div>
              <h2 className="text-base font-extrabold text-slate-100">{t.athleteSelector.title}</h2>
              <p className="text-xs text-slate-400 mt-1">
                {t.athleteSelector.subtitle}
              </p>
            </div>

            <AthleteSelector
              activeAthlete={activeAthlete}
              onSelectAthlete={handleSelectAthlete}
            />

            {activeAthlete && activeAthlete.isActive !== false && (
              <button
                type="button"
                onClick={() => setIsChangingAthlete(false)}
                className="w-full rounded-xl border border-slate-800 bg-dark-card py-3 text-xs font-bold text-slate-300 hover:bg-slate-800"
              >
                {t.header.changeAthlete} ({activeAthlete.name})
              </button>
            )}
          </div>
        ) : activeAthlete.isActive === false ? (
          <div className="rounded-2xl border border-amber-500/40 bg-gradient-to-b from-amber-950/40 via-dark-card to-dark-surface p-6 text-center shadow-2xl space-y-4 animate-fade-in my-auto">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/40 shadow-lg">
              <AlertTriangle className="h-7 w-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-slate-100 uppercase tracking-wide">
                Perfil Não Ativo para a Sessão de Hoje
              </h3>
              <p className="text-xs text-amber-200/90 font-medium max-w-sm mx-auto leading-relaxed">
                O teu perfil (<strong className="text-white font-extrabold">{activeAthlete.name}</strong>) não está ativo para a sessão de hoje. Se fores treinar, solicita a ativação à equipa técnica.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                clearAthleteSession();
                setActiveAthlete(null);
                setIsChangingAthlete(true);
              }}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-amber-500 text-slate-950 font-black text-xs hover:bg-amber-400 transition-all shadow-md active:scale-95"
            >
              Desvincular Dispositivo / Escolher Outra Jogadora
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Daily Questionnaire Reminder Banner */}
            <ReminderBanner
              key={`rem-${activeAthlete.id}-${currentDayKey}`}
              activeAthlete={activeAthlete}
              onSelectTab={(tab) => setActiveTab(tab)}
            />

            {/* Pre-Training Mobility Plan (Bilingual PT/EN with Dynamic Drawings) */}
            <AthleteMobilityPlanCard athlete={activeAthlete} />

            {/* Complementary Work / Extra-Treino & Recuperação */}
            <AthleteComplementaryWorkCard />

            {/* Top Navigation Tabs */}
            <div className={`grid ${isAthleteGoalkeeper ? 'grid-cols-3 sm:grid-cols-6' : 'grid-cols-3 sm:grid-cols-4'} gap-1.5 rounded-2xl bg-dark-card p-1.5 border border-slate-800 shadow-md`}>
              <button
                type="button"
                onClick={() => setActiveTab('wellness')}
                className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl text-xs font-extrabold transition-all space-y-1 ${
                  activeTab === 'wellness'
                    ? 'bg-brand-lime text-slate-950 shadow-md shadow-brand-lime/20 scale-102'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <HeartPulse className="h-4 w-4 shrink-0" />
                <span className="text-[10px] sm:text-[11px] font-black leading-none text-center">
                  1. Wellness <span className="text-[9px] font-bold sm:text-[10px]">(Matinal)</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('rpe')}
                className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl text-xs font-extrabold transition-all space-y-1 ${
                  activeTab === 'rpe'
                    ? 'bg-brand-cyan text-slate-950 shadow-md shadow-brand-cyan/20 scale-102'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Dumbbell className="h-4 w-4 shrink-0" />
                <span className="text-[10px] sm:text-[11px] font-black leading-none text-center">
                  2. PSE <span className="text-[9px] font-bold sm:text-[10px]">(Pós-Treino)</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('hydration')}
                className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl text-xs font-extrabold transition-all space-y-1 ${
                  activeTab === 'hydration'
                    ? 'bg-cyan-500 text-slate-950 shadow-md shadow-cyan-500/20 scale-102'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Scale className="h-4 w-4 shrink-0" />
                <span className="text-[10px] sm:text-[11px] font-black leading-none text-center">
                  3. Pesagem <span className="text-[9px] font-bold sm:text-[10px]">(Pré / Pós)</span>
                </span>
              </button>

              {!isAthleteGoalkeeper && (
                <button
                  type="button"
                  onClick={() => setActiveTab('matchday')}
                  className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl text-xs font-extrabold transition-all space-y-1 ${
                    activeTab === 'matchday'
                      ? 'bg-gradient-to-r from-sky-400 to-indigo-400 text-slate-950 shadow-md shadow-sky-400/20 scale-102'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Zap className="h-4 w-4 shrink-0 text-amber-300" />
                  <span className="text-[10px] sm:text-[11px] font-black leading-none text-center">
                    4. ⚽ Dados Jogo
                  </span>
                </button>
              )}

              {/* Tempos de Jogo (Disponível para todas as jogadoras, incluindo GRs) */}
              <button
                type="button"
                onClick={() => setActiveTab('matchMinutes')}
                className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl text-xs font-extrabold transition-all space-y-1 ${
                  activeTab === 'matchMinutes'
                    ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-md shadow-red-600/30 scale-102'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Clock className="h-4 w-4 shrink-0 text-rose-400" />
                <span className="text-[10px] sm:text-[11px] font-black leading-none text-center">
                  {isAthleteGoalkeeper ? '4. ⏱️ Tempos Jogo' : '5. ⏱️ Tempos Jogo'}
                </span>
              </button>

              {/* Nutrição & Antropometria (Individual Privada) */}
              <button
                type="button"
                onClick={() => setActiveTab('nutrition')}
                className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl text-xs font-extrabold transition-all space-y-1 ${
                  activeTab === 'nutrition'
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow-md shadow-emerald-500/20 scale-102'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Apple className="h-4 w-4 shrink-0 text-emerald-400" />
                <span className="text-[10px] sm:text-[11px] font-black leading-none text-center">
                  {isAthleteGoalkeeper ? '5. 🥗 Nutrição' : '6. 🥗 Nutrição'}
                </span>
              </button>

              {/* Classificação & Calendário de Jogos (Disponível para todo o plantel) */}
              <button
                type="button"
                onClick={() => setActiveTab('competition')}
                className={`${!isAthleteGoalkeeper ? 'col-span-3 sm:col-span-2' : ''} flex flex-col items-center justify-center py-2 px-2 rounded-xl text-xs font-extrabold transition-all space-y-1 ${
                  activeTab === 'competition'
                    ? 'bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 shadow-md shadow-amber-500/25 scale-102'
                    : 'text-slate-300 bg-slate-900/50 hover:text-white border border-amber-500/20'
                }`}
              >
                <Trophy className={`h-4 w-4 shrink-0 ${activeTab === 'competition' ? 'text-slate-950' : 'text-amber-400'}`} />
                <span className="text-[10px] sm:text-[11px] font-black leading-none text-center">
                  {isAthleteGoalkeeper ? '6. 🏆 Classificação' : '7. 🏆 Classificação & Jogos'}
                </span>
              </button>
            </div>

            {/* Active Tab Content */}
            <div className="mt-2 animate-fade-in">
              {activeTab === 'wellness' && (
                <WellnessForm
                  key={`wel-${activeAthlete.id}-${currentDayKey}`}
                  activeAthlete={activeAthlete}
                  onSubmitSuccess={() => {}}
                />
              )}

              {activeTab === 'rpe' && (
                <RPEForm
                  key={`rpe-${activeAthlete.id}-${currentDayKey}`}
                  activeAthlete={activeAthlete}
                  onSubmitSuccess={() => setActiveTab('hydration')}
                />
              )}

              {activeTab === 'hydration' && (
                <HydrationDashboard
                  key={`hyd-${activeAthlete.id}-${currentDayKey}`}
                  activeAthlete={activeAthlete}
                />
              )}

              {!isAthleteGoalkeeper && activeTab === 'matchday' && (
                <div className="w-full pt-1 animate-fade-in">
                  <MatchDashboard
                    userRole="athlete"
                    athleteName={activeAthlete.name}
                  />
                </div>
              )}

              {activeTab === 'matchMinutes' && (
                <div className="w-full pt-1 animate-fade-in">
                  <MatchMinutesDashboard
                    userRole="athlete"
                    athleteName={activeAthlete.name}
                  />
                </div>
              )}

              {activeTab === 'nutrition' && (
                <div className="w-full pt-1 animate-fade-in">
                  <AthleteNutritionCard athlete={activeAthlete} />
                </div>
              )}

              {activeTab === 'competition' && (
                <div className="w-full pt-1 animate-fade-in">
                  <CompetitionHub canEdit={false} />
                </div>
              )}
            </div>
          </div>
        )}
        </ErrorBoundary>
      </main>

      {/* Admin Dashboard Modal */}
      {isAdminOpen && (
        <ErrorBoundary key={`admin-modal-${currentDayKey}`} fallbackTitle="Painel de Administração • Gil Vicente FC" onReset={handleCloseAdmin}>
          <AdminDashboard
            isOpen={isAdminOpen}
            onClose={handleCloseAdmin}
            onOpenAthleteSelector={() => {
              handleCloseAdmin();
              setIsChangingAthlete(true);
            }}
          />
        </ErrorBoundary>
      )}

      {/* Physiotherapist Dashboard Modal */}
      {isPhysioOpen && (
        <ErrorBoundary key={`physio-modal-${currentDayKey}`} fallbackTitle="Departamento Médico • Gil Vicente FC" onReset={handleClosePhysio}>
          <PhysioDashboard
            isOpen={isPhysioOpen}
            onClose={handleClosePhysio}
          />
        </ErrorBoundary>
      )}

      {/* Athlete Profile & PIN Modal */}
      <AthleteProfileModal
        athlete={activeAthlete}
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        onProfileUpdated={() => {
          setActiveAthlete(getStoredActiveAthlete());
        }}
      />

      {/* Footer PWA Hint */}
      <footer className="border-t border-slate-800/80 bg-dark-bg/80 px-4 py-3 pb-safe text-center text-[10px] text-slate-500">
        <div className="mx-auto flex flex-wrap gap-2 max-w-lg items-center justify-between">
          <PwaInstallFooterControl />

          <div className="flex items-center space-x-3">
            <button
              type="button"
              onClick={handleOpenPhysio}
              className="flex items-center space-x-1 text-teal-400 hover:text-teal-300 font-bold"
            >
              <Stethoscope className="h-3 w-3" />
              <span>Gabinete Médico</span>
            </button>

            <button
              type="button"
              onClick={handleOpenAdmin}
              className="flex items-center space-x-1 text-slate-400 hover:text-brand-lime font-bold"
            >
              <Shield className="h-3 w-3" />
              <span>{t.header.adminArea}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function Home() {
  return (
    <LanguageProvider>
      <MainAppContent />
    </LanguageProvider>
  );
}
