import { NextResponse } from 'next/server';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { verifyApiAuth } from '@/lib/authGuard';
import { calculateHydrationStatus } from '@/lib/data';
import { getCloudEntries, saveCloudEntry } from '@/lib/cloudStore';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

const DATA_DIR = process.env.VERCEL ? '/tmp/data' : path.join(process.cwd(), 'data');
const FILE_PATH = path.join(DATA_DIR, 'wellness_entries.json');
const BUNDLED_PATH = path.join(process.cwd(), 'data', 'wellness_entries.json');

function ensureFileExists() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(FILE_PATH)) {
      if (fs.existsSync(BUNDLED_PATH)) {
        fs.copyFileSync(BUNDLED_PATH, FILE_PATH);
      } else {
        fs.writeFileSync(FILE_PATH, JSON.stringify([], null, 2), 'utf-8');
      }
    }
  } catch (e) {
    console.warn('Ficheiro de wellness indisponível:', e);
  }
}

function getStoredEntries(): any[] {
  try {
    ensureFileExists();
    if (fs.existsSync(FILE_PATH)) {
      const raw = fs.readFileSync(FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    if (fs.existsSync(BUNDLED_PATH)) {
      const raw = fs.readFileSync(BUNDLED_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
    return [];
  } catch {
    return [];
  }
}

function saveEntryToFile(entry: any) {
  try {
    ensureFileExists();
    const entries = getStoredEntries();
    const index = entries.findIndex((e) => e.id === entry.id || (e.date === entry.date && e.athleteId === entry.athleteId));
    if (index !== -1) {
      entries[index] = { ...entries[index], ...entry };
    } else {
      entries.unshift(entry);
    }
    fs.writeFileSync(FILE_PATH, JSON.stringify(entries, null, 2), 'utf-8');
  } catch (e) {
    console.error('Erro ao guardar wellness no ficheiro:', e);
  }
}

const ALLOWED_REPORT_ORIGINS = new Set([
  'https://cardeiras93-a11y.github.io',
]);

function getCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') || '';
  if (
    ALLOWED_REPORT_ORIGINS.has(origin) ||
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:')
  ) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'x-app-auth-token, Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    };
  }
  return {};
}

export async function OPTIONS(request: Request) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

export async function GET(request: Request) {
  const corsHeaders = getCorsHeaders(request);
  const authError = verifyApiAuth(request);
  if (authError) {
    Object.entries(corsHeaders).forEach(([k, v]) => authError.headers.set(k, v));
    return authError;
  }

  try {
    const { searchParams } = new URL(request.url);
    const athleteId = searchParams.get('athleteId');
    const dateParam = searchParams.get('date');

    const entryMap = new Map<string, any>();

    // 1. Fetch from persistent Cloudflare D1 store (indexed filter by athleteId/date)
    const cloudEntries = await getCloudEntries('wellness.json', { athleteId, date: dateParam });
    cloudEntries.forEach((e) => {
      if (dateParam && e.date !== dateParam) return;
      if (athleteId && e.athleteId !== athleteId) return;
      const key = `${e.athleteId}-${e.date}`;
      entryMap.set(key, e);
    });

    if (cloudEntries.length === 0) {
      const localEntries = getStoredEntries();
      localEntries.forEach((e) => {
        if (dateParam && e.date !== dateParam) return;
        if (athleteId && e.athleteId !== athleteId) return;
        const key = `${e.athleteId}-${e.date}`;
        entryMap.set(key, e);
      });
    }

    if (isSupabaseConfigured && supabase) {
      // 2. Try primary wellness_entries table
      try {
        let query = supabase.from('wellness_entries').select('*').order('created_at', { ascending: false });
        if (athleteId) {
          query = query.eq('athlete_id', athleteId);
        }
        if (dateParam) {
          query = query.eq('date', dateParam);
        } else {
          // Limit to the last 30 days and max 60 entries to protect Supabase egress bandwidth
          const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
          query = query.gte('date', thirtyDaysAgo).limit(60);
        }
        const { data, error } = await query;
        if (!error && data) {
          data.forEach((item: any) => {
            const mapped = {
              id: item.id || `wel-${item.athlete_id}-${item.date}`,
              athleteId: item.athlete_id,
              athleteName: item.athlete_name,
              date: item.date,
              menstrualCycle: item.menstrual_cycle,
              sleepQuality: Number(item.sleep_quality),
              sleepDuration: Number(item.sleep_duration),
              mood: Number(item.mood),
              stress: Number(item.stress),
              fatigue: Number(item.fatigue),
              soreness: Number(item.soreness),
              heavyLegs: Number(item.heavy_legs),
              wellnessTotal: Number((item.sleep_quality || 0) + (item.sleep_duration || 0) + (item.mood || 0) + (item.stress || 0) + (item.fatigue || 0) + (item.soreness || 0) + (item.heavy_legs || 0)),
              muscleFatigue: item.muscle_fatigue || {},
              needsPhysio: Boolean(item.needs_physio),
              physioReason: item.physio_reason || null,
              submittedAt: item.submitted_at || item.submittedAt || item.created_at || item.date,
              isLate: Boolean(item.is_late ?? item.isLate),
              isAuthorizedLate: Boolean(item.is_authorized_late ?? item.isAuthorizedLate),
              approvalStatus: item.approval_status || item.approvalStatus || 'approved',
              keepFine: Boolean(item.keep_fine ?? item.keepFine),
              reviewedAt: item.reviewed_at || item.reviewedAt || null,
              reviewedBy: item.reviewed_by || item.reviewedBy || null,
              createdAt: item.created_at || item.date,
            };
            const key = `${mapped.athleteId}-${mapped.date}`;
            entryMap.set(key, mapped);
          });
        }
      } catch (dbErr) {
        console.warn('Erro ao ler tabela wellness_entries:', dbErr);
      }
    }

    let result = Array.from(entryMap.values());
    if (athleteId) {
      result = result.filter((e) => e.athleteId === athleteId);
    }
    if (dateParam) {
      result = result.filter((e) => e.date === dateParam);
    }

    // Sort newest first (fast lexicographical ISO comparison for Cloudflare Workers CPU budget)
    result.sort((a, b) => {
      const ka = a.createdAt || a.date || '';
      const kb = b.createdAt || b.date || '';
      return kb > ka ? 1 : kb < ka ? -1 : 0;
    });

    return NextResponse.json(
      { success: true, data: result },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
          'Pragma': 'no-cache',
          'Expires': '0',
          ...corsHeaders,
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro no servidor' },
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function POST(request: Request) {
  const authError = verifyApiAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json();
    const {
      athleteId,
      athleteName,
      date,
      menstrualCycle,
      sleepQuality,
      sleepDuration,
      mood,
      stress,
      fatigue,
      soreness,
      heavyLegs,
      muscleFatigue,
      needsPhysio,
      physioReason,
    } = body;

    if (!athleteId || !date) {
      return NextResponse.json({ error: 'Dados incompletos' }, { status: 400 });
    }

    const entryToSave = {
      id: body.id || `wel-${Date.now()}`,
      athleteId,
      athleteName,
      date,
      menstrualCycle,
      sleepQuality: Number(sleepQuality || 0),
      sleepDuration: Number(sleepDuration || 0),
      mood: Number(mood || 0),
      stress: Number(stress || 0),
      fatigue: Number(fatigue || 0),
      soreness: Number(soreness || 0),
      heavyLegs: Number(heavyLegs || 0),
      wellnessTotal: body.wellnessTotal || (Number(sleepQuality || 0) + Number(sleepDuration || 0) + Number(mood || 0) + Number(stress || 0) + Number(fatigue || 0) + Number(soreness || 0) + Number(heavyLegs || 0)),
      muscleFatigue: muscleFatigue || {},
      needsPhysio: Boolean(needsPhysio),
      physioReason: physioReason || null,
      submittedAt: body.submittedAt || body.createdAt || new Date().toISOString(),
      isLate: Boolean(body.isLate),
      isAuthorizedLate: Boolean(body.isAuthorizedLate),
      approvalStatus: body.approvalStatus || (Boolean(body.isLate) && !body.isAuthorizedLate ? 'pending' : 'approved'),
      keepFine: Boolean(body.keepFine),
      reviewedAt: body.reviewedAt || null,
      reviewedBy: body.reviewedBy || null,
      createdAt: body.createdAt || new Date().toISOString(),
      morningWeight: body.morningWeight ? Number(body.morningWeight) : undefined,
    };

    // Auto-sync morningWeight to hydration_entries as a reliable safety net
    if (body.morningWeight && Number(body.morningWeight) > 0 && isSupabaseConfigured && supabase) {
      try {
        const hydId = `hyd-${date}-${athleteId}`;
        const numWeight = Number(body.morningWeight);
        const { data: existingHyd } = await supabase
          .from('hydration_entries')
          .select('*')
          .eq('id', hydId)
          .single();

        if (existingHyd && Number(existingHyd.post_weight) > 0) {
          const calc = calculateHydrationStatus(numWeight, Number(existingHyd.post_weight), Number(existingHyd.fluids_intake || 0));
          await supabase.from('hydration_entries').update({
            pre_weight: numWeight,
            weight_loss: calc.weightLoss,
            dehydration_rate: calc.dehydrationRate,
            status: calc.status,
            refill_needed_liters: calc.refillNeededLiters,
            recommendation: calc.recommendation,
            biological_impact: calc.biologicalImpact,
          }).eq('id', hydId);
        } else {
          await supabase.from('hydration_entries').upsert([
            {
              id: hydId,
              athlete_id: athleteId,
              athlete_name: athleteName,
              date: date,
              duration_min: existingHyd?.duration_min || 90,
              pre_weight: numWeight,
              post_weight: existingHyd?.post_weight || 0,
              fluids_intake: existingHyd?.fluids_intake || 0,
              weight_loss: existingHyd?.weight_loss || 0,
              dehydration_rate: existingHyd?.dehydration_rate || 0,
              status: existingHyd?.status || 'Pendente',
              refill_needed_liters: existingHyd?.refill_needed_liters || 0,
              recommendation: existingHyd?.recommendation || 'Peso Matinal / Pré-Treino registado. Conclui no final do treino.',
              biological_impact: existingHyd?.biological_impact || 'Aguardando pesagem pós-treino',
            }
          ], { onConflict: 'id' });
        }
      } catch {}
    }

    // 1. Save to local JSON file backup (dev only) and persistent cloud store
    if (process.env.NODE_ENV === 'development') {
      saveEntryToFile(entryToSave);
    }
    const savedToCloud = await saveCloudEntry('wellness.json', entryToSave);
    if (!savedToCloud) {
      return NextResponse.json(
        { success: false, error: 'Servidor ocupado a sincronizar submissões simultâneas. Tentar novamente.' },
        { status: 503 }
      );
    }

    // 2. Persist to Supabase
    if (isSupabaseConfigured && supabase) {
      // 2a. Upsert to primary relational wellness_entries table
      try {
        await supabase.from('wellness_entries').upsert([
          {
            id: entryToSave.id,
            athlete_id: athleteId,
            athlete_name: athleteName,
            date,
            menstrual_cycle: menstrualCycle,
            sleep_quality: entryToSave.sleepQuality,
            sleep_duration: entryToSave.sleepDuration,
            mood: entryToSave.mood,
            stress: entryToSave.stress,
            fatigue: entryToSave.fatigue,
            soreness: entryToSave.soreness,
            heavy_legs: entryToSave.heavyLegs,
            muscle_fatigue: entryToSave.muscleFatigue,
            needs_physio: entryToSave.needsPhysio,
            physio_reason: entryToSave.physioReason,
          },
        ], { onConflict: 'id' });
      } catch (e) {
        console.warn('Erro na tabela wellness_entries (ignorado):', e);
      }
    }

    return NextResponse.json(
      { success: true, data: entryToSave, message: 'Wellness guardado com sucesso' },
      { status: 200 }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro no servidor' }, { status: 500 });
  }
}
