import { NextResponse } from 'next/server';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { verifyApiAuth } from '@/lib/authGuard';
import { getCloudObject, saveCloudObject } from '@/lib/cloudStore';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

const DATA_DIR = process.env.VERCEL ? '/tmp/data' : path.join(process.cwd(), 'data');
const FILE_PATH = path.join(DATA_DIR, 'credentials.json');
const STORE_PATH = path.join(process.cwd(), 'data_store', 'credentials.json');
const BUNDLED_PATH = path.join(process.cwd(), 'data', 'credentials.json');

const KNOWN_BASELINE_ATHLETE_PINS: Record<string, string> = {
  'ath-1': '1101',
  'ath-2': '1976',
  'ath-3': '2724',
  'ath-4': '1234',
  'ath-5': '1234',
  'ath-6': '1234',
  'ath-7': '1234',
  'ath-8': '1234',
  'ath-9': '1234',
  'ath-10': '1234',
  'ath-11': '2724',
  'ath-12': '1234',
  'ath-13': '4993',
  'ath-14': '1215',
  'ath-15': '1234',
  'ath-16': '1234',
  'ath-17': '1402',
  'ath-18': '1905',
  'ath-19': '3218',
  'ath-20': '1234',
  'ath-21': '1234',
  'ath-22': '1234',
  'ath-23': '0000',
  'ath-24': '1230',
  'ath-25': '1234',
  'ath-26': '7656',
  'ath-27': '1234',
  'ath-28': '1234',
  'ath-custom-1790842877064': '1234',
  'ath-custom-1789036116210': '0000',
  'ath-custom-test-123': '9999',
};

function ensureFileExists() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(FILE_PATH)) {
      if (fs.existsSync(STORE_PATH)) {
        fs.copyFileSync(STORE_PATH, FILE_PATH);
      } else if (fs.existsSync(BUNDLED_PATH)) {
        fs.copyFileSync(BUNDLED_PATH, FILE_PATH);
      } else {
        const initial = {
          activationCode: 'GVFC2026@',
          adminPin: '2627',
          physioPin: '1924',
          athletePins: KNOWN_BASELINE_ATHLETE_PINS,
          athleteAvatars: {},
          finesEnabledDays: {},
          individualFineExemptions: {},
          editedProfiles: {},
          customAthletes: [],
          deletedAthletes: [],
          inactiveAthletes: [],
        };
        fs.writeFileSync(FILE_PATH, JSON.stringify(initial, null, 2), 'utf-8');
      }
    }
  } catch (e) {
    console.warn('Ficheiro de credenciais indisponível:', e);
  }
}

function getStoredCredentialsFile(): any {
  try {
    ensureFileExists();
    if (fs.existsSync(FILE_PATH)) {
      const raw = fs.readFileSync(FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
    if (fs.existsSync(BUNDLED_PATH)) {
      const raw = fs.readFileSync(BUNDLED_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {}
  return {
    activationCode: 'GVFC2026@',
    adminPin: '2627',
    physioPin: '1924',
    athletePins: KNOWN_BASELINE_ATHLETE_PINS,
    athleteAvatars: {},
    finesEnabledDays: {},
    individualFineExemptions: {},
    editedProfiles: {},
    customAthletes: [],
    deletedAthletes: [],
    inactiveAthletes: [],
  };
}

function saveCredentialsFile(data: any) {
  try {
    ensureFileExists();
    const str = JSON.stringify(data, null, 2);
    fs.writeFileSync(FILE_PATH, str, 'utf-8');
    if (fs.existsSync(path.dirname(STORE_PATH))) {
      try { fs.writeFileSync(STORE_PATH, str, 'utf-8'); } catch {}
    }
    if (fs.existsSync(path.dirname(BUNDLED_PATH))) {
      try { fs.writeFileSync(BUNDLED_PATH, str, 'utf-8'); } catch {}
    }
  } catch (e) {
    console.error('Erro ao guardar credenciais em ficheiro:', e);
  }
}

export async function GET(request: Request) {
  const authError = verifyApiAuth(request);
  if (authError) return authError;

  try {
    const localResult = getStoredCredentialsFile();
    let result: any = { ...localResult };

    // 1. Read authoritative persistent cloud store (GitHub data_store/credentials.json)
    try {
      const cloudCreds = await getCloudObject('credentials.json');
      if (cloudCreds && typeof cloudCreds === 'object' && Object.keys(cloudCreds).length > 0) {
        result = {
          ...localResult,
          ...cloudCreds,
          athletePins: { ...(localResult.athletePins || {}), ...(cloudCreds.athletePins || {}) },
          athleteAvatars: { ...(localResult.athleteAvatars || {}), ...(cloudCreds.athleteAvatars || {}) },
          finesEnabledDays: { ...(localResult.finesEnabledDays || {}), ...(cloudCreds.finesEnabledDays || {}) },
          individualFineExemptions: { ...(localResult.individualFineExemptions || {}), ...(cloudCreds.individualFineExemptions || {}) },
          editedProfiles: { ...(localResult.editedProfiles || {}), ...(cloudCreds.editedProfiles || {}) },
          mobilityPlans: Array.isArray(cloudCreds.mobilityPlans) && cloudCreds.mobilityPlans.length > 0
            ? cloudCreds.mobilityPlans
            : localResult.mobilityPlans,
          athletePlanAssignments: cloudCreds.athletePlanAssignments && typeof cloudCreds.athletePlanAssignments === 'object'
            ? cloudCreds.athletePlanAssignments
            : localResult.athletePlanAssignments,
        };
      }
    } catch (cloudErr) {
      console.warn('Erro ao ler credentials.json do CloudStore:', cloudErr);
    }

    if (isSupabaseConfigured && supabase) {
      // 1. First, read fallback __APP_CREDENTIALS__ from athletes table to establish baseline
      try {
        const { data: athData, error: athError } = await supabase
          .from('athletes')
          .select('name')
          .eq('id', '__APP_CREDENTIALS__')
          .single();

        if (!athError && athData?.name) {
          const fallbackCreds = JSON.parse(athData.name);
          if (fallbackCreds.activationCode) result.activationCode = fallbackCreds.activationCode;
          if (fallbackCreds.adminPin) result.adminPin = fallbackCreds.adminPin;
          if (fallbackCreds.physioPin) result.physioPin = fallbackCreds.physioPin;
          if (fallbackCreds.athletePins) result.athletePins = { ...result.athletePins, ...fallbackCreds.athletePins };
          if (fallbackCreds.athleteAvatars) result.athleteAvatars = { ...result.athleteAvatars, ...fallbackCreds.athleteAvatars };
          if (fallbackCreds.finesEnabledDays) result.finesEnabledDays = { ...result.finesEnabledDays, ...fallbackCreds.finesEnabledDays };
          if (fallbackCreds.individualFineExemptions) result.individualFineExemptions = { ...result.individualFineExemptions, ...fallbackCreds.individualFineExemptions };
          if (fallbackCreds.editedProfiles) result.editedProfiles = { ...result.editedProfiles, ...fallbackCreds.editedProfiles };
          if (fallbackCreds.customAthletes) result.customAthletes = fallbackCreds.customAthletes;
          if (fallbackCreds.deletedAthletes) result.deletedAthletes = fallbackCreds.deletedAthletes;
          if (fallbackCreds.inactiveAthletes) result.inactiveAthletes = fallbackCreds.inactiveAthletes;
          if (fallbackCreds.reminderConfig) result.reminderConfig = fallbackCreds.reminderConfig;
          if (fallbackCreds.deadlineConfig) result.deadlineConfig = fallbackCreds.deadlineConfig;
          if (fallbackCreds.physioAttendance) result.physioAttendance = fallbackCreds.physioAttendance;
          if (fallbackCreds.mobilityPlans) result.mobilityPlans = fallbackCreds.mobilityPlans;
          if (fallbackCreds.athletePlanAssignments) result.athletePlanAssignments = fallbackCreds.athletePlanAssignments;
        }
      } catch (e) {
        console.warn('Erro ao ler fallback __APP_CREDENTIALS__ de athletes:', e);
      }

      // 3. Read native athletes from public.athletes table to ensure dual-layer permanent persistence
      try {
        const { data: dbAthletes, error: athError } = await supabase
          .from('athletes')
          .select('id, name')
          .order('name');

        if (!athError && dbAthletes && Array.isArray(dbAthletes)) {
          const initialIds = new Set([
            'ath-1','ath-2','ath-3','ath-4','ath-5','ath-6','ath-7','ath-8','ath-9','ath-10',
            'ath-11','ath-12','ath-13','ath-14','ath-15','ath-16','ath-17','ath-18','ath-19','ath-20',
            'ath-21','ath-22','ath-23','ath-24','ath-25','ath-26','ath-27','ath-28'
          ]);
          const deletedSet = new Set(result.deletedAthletes || []);
          const existingMap = new Map<string, any>();
          (result.customAthletes || []).forEach((ca: any) => existingMap.set(ca.id, ca));

          dbAthletes.forEach((row: any) => {
            if (row.id && !row.id.startsWith('__') && !initialIds.has(row.id) && !deletedSet.has(row.id)) {
              if (!existingMap.has(row.id)) {
                existingMap.set(row.id, {
                  id: row.id,
                  name: row.name,
                  position: 'Campo',
                });
              }
            }
          });

          result.customAthletes = Array.from(existingMap.values()).filter((a: any) => !deletedSet.has(a.id));
        }
      } catch (e) {
        console.warn('Erro ao carregar atletas adicionais de athletes table:', e);
      }
    }

    result.activationCode = result.activationCode || 'GVFC2026@';
    result.adminPin = result.adminPin || '2627';
    result.physioPin = result.physioPin || '1924';
    result.athletePins = { ...KNOWN_BASELINE_ATHLETE_PINS, ...(result.athletePins || {}) };
    const existingDeadlineConfig = result.deadlineConfig || {};
    let getWellnessMatch = existingDeadlineConfig.wellnessMatchTime;
    if (!getWellnessMatch || getWellnessMatch === '11:00') getWellnessMatch = '12:00';
    let getRpeMatch = existingDeadlineConfig.rpeMatchTime;
    if (!getRpeMatch || getRpeMatch === '22:00') getRpeMatch = '18:30';

    result.deadlineConfig = {
      ...existingDeadlineConfig,
      enabled: existingDeadlineConfig.enabled !== undefined ? existingDeadlineConfig.enabled : true,
      strictBlock: false,
      applyToWellness: existingDeadlineConfig.applyToWellness !== undefined ? existingDeadlineConfig.applyToWellness : true,
      applyToRpe: existingDeadlineConfig.applyToRpe !== undefined ? existingDeadlineConfig.applyToRpe : true,
      applyToHydration: false,
      allowLateWithApproval: false,
      wellnessRegularTime: existingDeadlineConfig.wellnessRegularTime || '08:15',
      wellnessMatchTime: getWellnessMatch,
      rpeRegularTime: existingDeadlineConfig.rpeRegularTime || '14:00',
      rpeMatchTime: getRpeMatch,
    };

    return NextResponse.json(
      { success: true, data: result },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
          'Pragma': 'no-cache',
          'Expires': '0',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao ler credenciais' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const authError = verifyApiAuth(request);
  if (authError) return authError;

  try {
    const body = await request.json();
    const localCurrent = getStoredCredentialsFile();
    let current: any = { ...localCurrent };

    // 1. Always merge from freshest cloud store before applying updates so nothing is ever lost
    try {
      const cloudCreds = await getCloudObject('credentials.json');
      if (cloudCreds && typeof cloudCreds === 'object' && Object.keys(cloudCreds).length > 0) {
        current = {
          ...localCurrent,
          ...cloudCreds,
          athletePins: { ...(localCurrent.athletePins || {}), ...(cloudCreds.athletePins || {}) },
          athleteAvatars: { ...(localCurrent.athleteAvatars || {}), ...(cloudCreds.athleteAvatars || {}) },
          finesEnabledDays: { ...(localCurrent.finesEnabledDays || {}), ...(cloudCreds.finesEnabledDays || {}) },
          individualFineExemptions: { ...(localCurrent.individualFineExemptions || {}), ...(cloudCreds.individualFineExemptions || {}) },
          editedProfiles: { ...(localCurrent.editedProfiles || {}), ...(cloudCreds.editedProfiles || {}) },
          mobilityPlans: Array.isArray(cloudCreds.mobilityPlans) && cloudCreds.mobilityPlans.length > 0
            ? cloudCreds.mobilityPlans
            : localCurrent.mobilityPlans,
          athletePlanAssignments: cloudCreds.athletePlanAssignments && typeof cloudCreds.athletePlanAssignments === 'object'
            ? cloudCreds.athletePlanAssignments
            : localCurrent.athletePlanAssignments,
        };
      }
    } catch {}

    if (isSupabaseConfigured && supabase) {
      try {
        const { data: athData } = await supabase.from('athletes').select('name').eq('id', '__APP_CREDENTIALS__').single();
        if (athData?.name) {
          const fromCloud = JSON.parse(athData.name);
          if (fromCloud.activationCode) current.activationCode = fromCloud.activationCode;
          if (fromCloud.adminPin) current.adminPin = fromCloud.adminPin;
          if (fromCloud.physioPin) current.physioPin = fromCloud.physioPin;
          if (fromCloud.athletePins) current.athletePins = { ...fromCloud.athletePins, ...current.athletePins };
          if (fromCloud.athleteAvatars) current.athleteAvatars = { ...fromCloud.athleteAvatars, ...current.athleteAvatars };
          if (fromCloud.finesEnabledDays) current.finesEnabledDays = { ...fromCloud.finesEnabledDays, ...current.finesEnabledDays };
          if (fromCloud.individualFineExemptions) current.individualFineExemptions = { ...fromCloud.individualFineExemptions, ...(current.individualFineExemptions || {}) };
          if (fromCloud.editedProfiles) current.editedProfiles = { ...fromCloud.editedProfiles, ...current.editedProfiles };
          if (fromCloud.customAthletes) current.customAthletes = fromCloud.customAthletes;
          if (fromCloud.deletedAthletes) current.deletedAthletes = fromCloud.deletedAthletes;
          if (fromCloud.inactiveAthletes) current.inactiveAthletes = fromCloud.inactiveAthletes;
          if (fromCloud.reminderConfig) current.reminderConfig = fromCloud.reminderConfig;
          if (fromCloud.deadlineConfig) current.deadlineConfig = { ...fromCloud.deadlineConfig, ...(current.deadlineConfig || {}) };
          if (fromCloud.physioAttendance) current.physioAttendance = { ...fromCloud.physioAttendance, ...current.physioAttendance };
          if (fromCloud.mobilityPlans) current.mobilityPlans = fromCloud.mobilityPlans;
          if (fromCloud.athletePlanAssignments) current.athletePlanAssignments = { ...fromCloud.athletePlanAssignments, ...(current.athletePlanAssignments || {}) };
        }
      } catch {}
    }

    if (body.activationCode !== undefined) {
      current.activationCode = body.activationCode;
    }
    if (body.adminPin !== undefined) {
      current.adminPin = body.adminPin;
    }
    if (body.physioPin !== undefined) {
      current.physioPin = body.physioPin;
    }
    if (body.physioAttendance !== undefined) {
      current.physioAttendance = { ...(current.physioAttendance || {}), ...body.physioAttendance };
    }
    if (body.athletePins !== undefined) {
      current.athletePins = { ...current.athletePins, ...body.athletePins };
    }
    if (body.athleteAvatars !== undefined) {
      current.athleteAvatars = { ...current.athleteAvatars, ...body.athleteAvatars };
    }
    if (body.replaceFinesEnabledDays !== undefined) {
      current.finesEnabledDays = body.replaceFinesEnabledDays;
    } else if (body.finesEnabledDays !== undefined) {
      current.finesEnabledDays = { ...current.finesEnabledDays, ...body.finesEnabledDays };
    }
    if (body.replaceIndividualFineExemptions !== undefined) {
      current.individualFineExemptions = body.replaceIndividualFineExemptions;
    } else if (body.individualFineExemptions !== undefined) {
      current.individualFineExemptions = { ...(current.individualFineExemptions || {}), ...body.individualFineExemptions };
    }
    if (body.editedProfiles !== undefined) {
      current.editedProfiles = { ...(current.editedProfiles || {}), ...body.editedProfiles };
    }
    if (body.mobilityPlans !== undefined) {
      current.mobilityPlans = body.mobilityPlans;
    }
    if (body.athletePlanAssignments !== undefined && typeof body.athletePlanAssignments === 'object') {
      // Timestamp-aware merge so concurrent changes never wipe each other, while newer toggles always win
      const mergedAsgns: Record<string, any> = { ...(current.athletePlanAssignments || {}) };
      for (const [k, incoming] of Object.entries(body.athletePlanAssignments as Record<string, any>)) {
        if (!incoming) continue;
        const existing = mergedAsgns[k];
        if (!existing) {
          mergedAsgns[k] = incoming;
          continue;
        }
        const existingTime = existing.assignedAt ? new Date(existing.assignedAt).getTime() : 0;
        const incomingTime = incoming.assignedAt ? new Date(incoming.assignedAt).getTime() : 0;
        if (incomingTime >= existingTime) {
          mergedAsgns[k] = incoming;
        }
      }
      current.athletePlanAssignments = mergedAsgns;
    }
    if (body.deletedAthletes !== undefined) {
      const mergedDeleted = Array.from(new Set([...(current.deletedAthletes || []), ...body.deletedAthletes]));
      current.deletedAthletes = mergedDeleted;
      if (current.customAthletes) {
        current.customAthletes = current.customAthletes.filter((a: any) => !mergedDeleted.includes(a.id));
      }
    }
    if (body.customAthletes !== undefined) {
      const map = new Map<string, any>();
      (current.customAthletes || []).forEach((a: any) => map.set(a.id, a));
      (body.customAthletes || []).forEach((a: any) => map.set(a.id, a));
      const deletedList = current.deletedAthletes || [];
      current.customAthletes = Array.from(map.values()).filter((a: any) => !deletedList.includes(a.id));
    }
    if (body.inactiveAthletes !== undefined) {
      current.inactiveAthletes = body.inactiveAthletes;
    }
    if (body.reminderConfig !== undefined) {
      current.reminderConfig = body.reminderConfig;
    }
    if (body.deadlineConfig !== undefined) {
      const incoming = body.deadlineConfig || {};
      let postWellnessMatch = incoming.wellnessMatchTime;
      if (!postWellnessMatch || postWellnessMatch === '11:00') postWellnessMatch = '12:00';
      let postRpeMatch = incoming.rpeMatchTime;
      if (!postRpeMatch || postRpeMatch === '22:00') postRpeMatch = '18:30';

      current.deadlineConfig = {
        ...incoming,
        enabled: incoming.enabled !== undefined ? incoming.enabled : true,
        wellnessRegularTime: incoming.wellnessRegularTime || '08:15',
        wellnessMatchTime: postWellnessMatch,
        rpeRegularTime: incoming.rpeRegularTime || '14:00',
        rpeMatchTime: postRpeMatch,
        strictBlock: false, // Nunca bloqueia o preenchimento
        applyToHydration: false, // Pesagem sempre sem restrição
        applyToWellness: incoming.applyToWellness !== undefined ? incoming.applyToWellness : true,
        applyToRpe: incoming.applyToRpe !== undefined ? incoming.applyToRpe : true,
      };
    }

    current.activationCode = current.activationCode || 'GVFC2026@';
    current.adminPin = current.adminPin || '2627';
    current.physioPin = current.physioPin || '1924';
    current.athletePins = { ...KNOWN_BASELINE_ATHLETE_PINS, ...(current.athletePins || {}) };

    saveCredentialsFile(current);

    // Persist permanently to GitHub data_store/credentials.json
    const savedToCloud = await saveCloudObject('credentials.json', current);
    if (!savedToCloud) {
      return NextResponse.json(
        { success: false, error: 'Erro temporário ao sincronizar na nuvem. Tenta novamente.' },
        { status: 503 }
      );
    }

    if (isSupabaseConfigured && supabase) {
      // 1. Direct, guaranteed atomic save to __APP_CREDENTIALS__ in athletes table
      try {
        // Strip bulky static plans to keep payload ultra-lean (<20KB) so Supabase upsert finishes in milliseconds
        const dbPayload = { ...current };
        if (dbPayload.mobilityPlans) {
          delete dbPayload.mobilityPlans;
        }

        const payload = {
          id: '__APP_CREDENTIALS__',
          name: JSON.stringify(dbPayload),
          created_at: new Date().toISOString(),
        };
        const { error: upsertErr } = await supabase.from('athletes').upsert(payload, { onConflict: 'id' });
        if (upsertErr) {
          console.warn('supabase-js upsert warning, using direct REST:', upsertErr);
          const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
          const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
          if (supabaseUrl && supabaseKey) {
            await fetch(`${supabaseUrl}/rest/v1/athletes?on_conflict=id`, {
              method: 'POST',
              headers: {
                'apikey': supabaseKey,
                'Authorization': `Bearer ${supabaseKey}`,
                'Content-Type': 'application/json',
                'Prefer': 'resolution=merge-duplicates',
              },
              body: JSON.stringify(payload),
            });
          }
        }
      } catch (e) {
        console.error('Erro ao guardar __APP_CREDENTIALS__ em athletes:', e);
      }

      // 3. Upsert custom athletes directly into public.athletes table
      if (body.customAthletes && Array.isArray(body.customAthletes)) {
        try {
          const rowsToUpsert = body.customAthletes
            .filter((a: any) => a.id && a.name && !a.id.startsWith('__'))
            .map((a: any) => ({
              id: a.id,
              name: a.name.trim().toUpperCase(),
              created_at: new Date().toISOString(),
            }));
          if (rowsToUpsert.length > 0) {
            await supabase.from('athletes').upsert(rowsToUpsert, { onConflict: 'id' });
          }
        } catch (e) {
          console.warn('Erro ao upsert em athletes table:', e);
        }
      }

      // 4. Delete removed athletes from public.athletes table
      if (body.deletedAthletes && Array.isArray(body.deletedAthletes)) {
        try {
          const idsToDelete = body.deletedAthletes.filter((id: string) => id && !id.startsWith('__'));
          if (idsToDelete.length > 0) {
            await supabase.from('athletes').delete().in('id', idsToDelete);
          }
        } catch (e) {
          console.warn('Erro ao apagar atletas em athletes table:', e);
        }
      }
    }

    return NextResponse.json({ success: true, data: current, message: 'Credenciais guardadas permanentemente na nuvem.' });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao guardar credenciais' }, { status: 500 });
  }
}
