import { Athlete, AthletePosition, WellnessEntry, RPEEntry, HydrationEntry, TrainingSessionInfo, QuestionnaireDeadlinesConfig, LateSubmissionAuthorization, IndividualFineExemption, ChristmasWkConfig } from './types';
import { INITIAL_ATHLETES, KNOWN_BASELINE_ATHLETE_PINS } from './data';
import { secureFetch } from './authGuard';
import { getAllMatches } from '@/data/matchRegistry';
import { syncMobilityLibraryWithCloud } from './mobilityPlans';

const ACTIVE_ATHLETE_KEY = 'femperf_active_athlete_id';
const ATHLETE_PINS_KEY = 'femperf_athlete_pins';
const ATHLETE_SESSION_KEY = 'femperf_authenticated_athlete_session';
const CLUB_ACCESS_KEY = 'femperf_club_access_granted';
const WELLNESS_LOCAL_KEY = 'femperf_wellness_entries';
const RPE_LOCAL_KEY = 'femperf_rpe_entries';
const HYDRATION_LOCAL_KEY = 'femperf_hydration_entries';
const SYNTHETIC_PURGED_KEY = 'femperf_synthetic_purged_v2';
const ACTIVATION_CODE_KEY = 'femperf_club_activation_code';
const ADMIN_PIN_KEY = 'femperf_admin_pin';
const PHYSIO_PIN_KEY = 'femperf_physio_pin';
const TRAINING_CALENDAR_KEY = 'femperf_training_calendar_schedule_v2';
const TRAINING_SESSIONS_INFO_KEY = 'femperf_training_sessions_info';
export const DEADLINE_SETTINGS_KEY = 'femperf_deadline_settings_v1';

export function safeSetLocalStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch (err) {
    console.warn(`[Storage] Quota exceeded on ${key}, attempting cleanup...`, err);
    try {
      const legacyKeys = [
        'femperf_mobility_plans_v1',
        'femperf_mobility_plans_v2',
        'femperf_mobility_plans_v3',
        'femperf_mobility_plans_v4',
        'femperf_mobility_plans_v5',
        'femperf_mobility_plans_v6',
        'femperf_mobility_plans_v7',
        'femperf_mobility_plans_v8',
        'femperf_mobility_plans_v9',
        'femperf_mobility_plans_v10',
        'femperf_athlete_plan_assignments_v1',
        'femperf_athlete_plan_assignments_v2',
        'femperf_athlete_plan_assignments_v3',
        'femperf_athlete_plan_assignments_v4',
        'femperf_athlete_plan_assignments_v5',
        'femperf_athlete_plan_assignments_v6',
        'femperf_athlete_plan_assignments_v7',
        'femperf_athlete_plan_assignments_v8',
        'femperf_athlete_plan_assignments_v9',
        'femperf_reminder_settings_v1',
      ];
      legacyKeys.forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(key, value);
    } catch {
      // Second fallback for Safari/iOS 5MB UTF-16 quota: trim historical arrays to last 60 days instead of dropping everything
      try {
        if (value.startsWith('[')) {
          const parsed = JSON.parse(value);
          if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.date) {
            const cutoff = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
            const recent = parsed.filter((item: any) => !item?.date || item.date >= cutoff);
            localStorage.setItem(key, JSON.stringify(recent));
            return;
          }
        }
        // If mobility plans cache is huge and blocks clinical entries, drop plans cache so wellness/rpe/hydration always persist
        if (key !== 'femperf_mobility_plans_v11') {
          localStorage.removeItem('femperf_mobility_plans_v11');
          localStorage.setItem(key, value);
        }
      } catch (retryErr) {
        console.error(`[Storage] Failed to set ${key} even after cleanup:`, retryErr);
      }
    }
  }
}

const ATHLETE_AVATARS_KEY = 'femperf_athlete_avatars';

export function getAthleteAvatar(athleteId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const map = JSON.parse(localStorage.getItem(ATHLETE_AVATARS_KEY) || '{}');
    return map[athleteId] || null;
  } catch {
    return null;
  }
}

export function dispatchDataUpdatedEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('femperf_data_updated'));
  }
}

export function setAthleteAvatar(athleteId: string, avatarUrl: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const map = JSON.parse(localStorage.getItem(ATHLETE_AVATARS_KEY) || '{}');
    if (avatarUrl) {
      map[athleteId] = avatarUrl;
    } else {
      delete map[athleteId];
    }
    localStorage.setItem(ATHLETE_AVATARS_KEY, JSON.stringify(map));
    secureFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ athleteAvatars: { [athleteId]: avatarUrl || '' } }),
    }).catch(() => {});
    window.dispatchEvent(new Event('femperf_credentials_updated'));
    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao guardar foto de perfil:', e);
  }
}

export function setAthleteSession(athleteId: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ATHLETE_SESSION_KEY, JSON.stringify({
    athleteId,
    timestamp: Date.now(),
  }));
  setStoredActiveAthleteId(athleteId);
}

export function getAthleteSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ATHLETE_SESSION_KEY);
    if (!raw) {
      // Fallback to ACTIVE_ATHLETE_KEY if set from previous login
      return localStorage.getItem(ACTIVE_ATHLETE_KEY) || null;
    }
    const parsed = JSON.parse(raw);
    return parsed?.athleteId || null;
  } catch {
    return localStorage.getItem(ACTIVE_ATHLETE_KEY) || null;
  }
}

export function clearAthleteSession(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(ATHLETE_SESSION_KEY);
  localStorage.removeItem(ACTIVE_ATHLETE_KEY);
}

export function isClubAccessGranted(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(CLUB_ACCESS_KEY) === 'true';
}

export function grantClubAccess(): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(CLUB_ACCESS_KEY, 'true');
}

const CUSTOM_ATHLETES_KEY = 'femperf_custom_athletes_v2';
const EDITED_PROFILES_KEY = 'femperf_edited_athlete_profiles_v2';
const DELETED_ATHLETES_KEY = 'femperf_deleted_athletes_v1';
const INACTIVE_ATHLETES_KEY = 'femperf_inactive_athletes_v1';

export function getDeletedAthleteIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DELETED_ATHLETES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function getInactiveAthleteIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(INACTIVE_ATHLETES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function setAthleteActiveStatus(athleteId: string, isActive: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const current = getInactiveAthleteIds();
    let updated: string[];
    if (isActive) {
      updated = current.filter((id) => id !== athleteId);
    } else {
      updated = Array.from(new Set([...current, athleteId]));
    }
    localStorage.setItem(INACTIVE_ATHLETES_KEY, JSON.stringify(updated));
    secureFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inactiveAthletes: updated }),
    }).catch(() => {});
    window.dispatchEvent(new Event('femperf_credentials_updated'));
    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao guardar estado de visibilidade da jogadora:', e);
  }
}

export function setAllAthletesActive(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(INACTIVE_ATHLETES_KEY, JSON.stringify([]));
    secureFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inactiveAthletes: [] }),
    }).catch(() => {});
    window.dispatchEvent(new Event('femperf_credentials_updated'));
    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao ativar todas as jogadoras:', e);
  }
}

export function getDynamicAthletes(includeInactive: boolean = false): Athlete[] {
  if (typeof window === 'undefined') {
    return includeInactive ? INITIAL_ATHLETES : INITIAL_ATHLETES.filter((a) => a && a.isActive !== false);
  }
  try {
    const editedMapRaw = localStorage.getItem(EDITED_PROFILES_KEY);
    const editedMap: Record<string, Partial<Athlete>> = editedMapRaw ? JSON.parse(editedMapRaw) : {};
    
    const customListRaw = localStorage.getItem(CUSTOM_ATHLETES_KEY);
    const customList: Athlete[] = customListRaw ? JSON.parse(customListRaw) : [];
    const deletedIds = getDeletedAthleteIds();
    const inactiveIds = getInactiveAthleteIds();

    const baseAthletes = INITIAL_ATHLETES.filter((a) => a && a.id && !deletedIds.includes(a.id)).map((ath) => {
      const edit = editedMap[ath.id] || {};
      const avatar = getAthleteAvatar(ath.id);
      const isInactive = inactiveIds.includes(ath.id);
      return {
        ...ath,
        ...edit,
        name: (edit.name || ath.name || '').trim(),
        avatarUrl: avatar || edit.avatarUrl || ath.avatarUrl,
        isActive: !isInactive,
      };
    });

    const customAthletes = customList.filter((a) => a && a.id && !deletedIds.includes(a.id)).map((ath) => {
      const edit = editedMap[ath.id] || {};
      const avatar = getAthleteAvatar(ath.id);
      const isInactive = inactiveIds.includes(ath.id);
      return {
        ...ath,
        ...edit,
        name: (edit.name || ath.name || '').trim(),
        avatarUrl: avatar || edit.avatarUrl || ath.avatarUrl,
        isActive: !isInactive,
      };
    });

    let combined = [...baseAthletes, ...customAthletes].filter((a) => a && typeof a.name === 'string' && a.name.length > 0);
    if (!includeInactive) {
      combined = combined.filter((a) => a.isActive !== false);
    }
    combined.sort((a, b) => (a?.name || '').localeCompare(b?.name || '', 'pt', { sensitivity: 'base' }));
    return combined;
  } catch {
    const deletedIds = getDeletedAthleteIds();
    const inactiveIds = getInactiveAthleteIds();
    let sortedInitial = INITIAL_ATHLETES.filter((a) => a && a.id && !deletedIds.includes(a.id)).map((a) => ({
      ...a,
      isActive: !inactiveIds.includes(a.id),
    }));
    if (!includeInactive) {
      sortedInitial = sortedInitial.filter((a) => a.isActive !== false);
    }
    return sortedInitial.sort((a, b) => (a?.name || '').localeCompare(b?.name || '', 'pt', { sensitivity: 'base' }));
  }
}

export async function saveAthleteProfile(
  athleteId: string,
  updates: { name?: string; position?: AthletePosition; avatarUrl?: string; pin?: string }
): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const editedMapRaw = localStorage.getItem(EDITED_PROFILES_KEY);
    const editedMap: Record<string, Partial<Athlete>> = editedMapRaw ? JSON.parse(editedMapRaw) : {};
    editedMap[athleteId] = { ...(editedMap[athleteId] || {}), ...updates };
    localStorage.setItem(EDITED_PROFILES_KEY, JSON.stringify(editedMap));

    const customListRaw = localStorage.getItem(CUSTOM_ATHLETES_KEY);
    let customList: Athlete[] = [];
    if (customListRaw) {
      try {
        customList = JSON.parse(customListRaw);
        const idx = customList.findIndex((a) => a.id === athleteId);
        if (idx !== -1) {
          customList[idx] = { ...customList[idx], ...updates };
          localStorage.setItem(CUSTOM_ATHLETES_KEY, JSON.stringify(customList));
        }
      } catch {}
    }

    const payload: any = {
      editedProfiles: editedMap,
    };

    if (updates.avatarUrl !== undefined) {
      const avatarsMap = JSON.parse(localStorage.getItem(ATHLETE_AVATARS_KEY) || '{}');
      avatarsMap[athleteId] = updates.avatarUrl;
      localStorage.setItem(ATHLETE_AVATARS_KEY, JSON.stringify(avatarsMap));
      payload.athleteAvatars = { [athleteId]: updates.avatarUrl };
    }

    if (updates.pin !== undefined && updates.pin.length > 0) {
      const pinsMap = JSON.parse(localStorage.getItem(ATHLETE_PINS_KEY) || '{}');
      pinsMap[athleteId] = updates.pin;
      localStorage.setItem(ATHLETE_PINS_KEY, JSON.stringify(pinsMap));
      payload.athletePins = { [athleteId]: updates.pin };
    }

    if (customList.length > 0) {
      payload.customAthletes = customList;
    }

    await secureFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    window.dispatchEvent(new Event('femperf_credentials_updated'));
    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao guardar perfil da jogadora:', e);
  }
}

export async function addNewAthlete(
  name: string,
  position: AthletePosition = 'Campo',
  pin?: string,
  avatarUrl?: string
): Promise<Athlete> {
  const cleanName = name.trim().toUpperCase();
  const newId = `ath-custom-${Date.now()}`;
  const newAth: Athlete = {
    id: newId,
    name: cleanName,
    position,
    avatarUrl,
    isActive: true,
  };

  if (typeof window !== 'undefined') {
    try {
      const customListRaw = localStorage.getItem(CUSTOM_ATHLETES_KEY);
      const customList: Athlete[] = customListRaw ? JSON.parse(customListRaw) : [];
      const existingIdx = customList.findIndex((a) => a.name === cleanName);
      if (existingIdx !== -1) {
        customList[existingIdx] = { ...customList[existingIdx], ...newAth };
      } else {
        customList.push(newAth);
      }
      localStorage.setItem(CUSTOM_ATHLETES_KEY, JSON.stringify(customList));

      // Remove from deleted list if present
      const deletedList = getDeletedAthleteIds().filter((id) => id !== newId);
      localStorage.setItem(DELETED_ATHLETES_KEY, JSON.stringify(deletedList));

      // Ensure active in inactive list
      const inactiveList = getInactiveAthleteIds().filter((id) => id !== newId);
      localStorage.setItem(INACTIVE_ATHLETES_KEY, JSON.stringify(inactiveList));

      const payload: any = {
        customAthletes: customList,
      };

      if (pin && pin.trim().length > 0) {
        const pinsMap = JSON.parse(localStorage.getItem(ATHLETE_PINS_KEY) || '{}');
        pinsMap[newId] = pin.trim();
        localStorage.setItem(ATHLETE_PINS_KEY, JSON.stringify(pinsMap));
        payload.athletePins = { [newId]: pin.trim() };
      }

      if (avatarUrl && avatarUrl.trim().length > 0) {
        const avatarsMap = JSON.parse(localStorage.getItem(ATHLETE_AVATARS_KEY) || '{}');
        avatarsMap[newId] = avatarUrl.trim();
        localStorage.setItem(ATHLETE_AVATARS_KEY, JSON.stringify(avatarsMap));
        payload.athleteAvatars = { [newId]: avatarUrl.trim() };
      }

      const res = await secureFetch('/api/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const json = await res.json();
        if (json.data?.customAthletes && Array.isArray(json.data.customAthletes)) {
          localStorage.setItem(CUSTOM_ATHLETES_KEY, JSON.stringify(json.data.customAthletes));
        }
      }

      window.dispatchEvent(new Event('femperf_credentials_updated'));
      dispatchDataUpdatedEvent();
    } catch (e) {
      console.error('Erro ao adicionar nova jogadora:', e);
    }
  }

  return newAth;
}

export async function deleteAthlete(athleteId: string): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const customListRaw = localStorage.getItem(CUSTOM_ATHLETES_KEY);
    const customList: Athlete[] = customListRaw ? JSON.parse(customListRaw) : [];
    const filtered = customList.filter((a) => a.id !== athleteId);
    localStorage.setItem(CUSTOM_ATHLETES_KEY, JSON.stringify(filtered));

    const deletedList = getDeletedAthleteIds();
    if (!deletedList.includes(athleteId)) {
      deletedList.push(athleteId);
      localStorage.setItem(DELETED_ATHLETES_KEY, JSON.stringify(deletedList));
    }

    await secureFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customAthletes: filtered, deletedAthletes: deletedList }),
    });

    window.dispatchEvent(new Event('femperf_credentials_updated'));
    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao apagar jogadora:', e);
  }
}

export function getStoredActiveAthlete(): Athlete | null {
  if (typeof window === 'undefined') return null;
  const id = localStorage.getItem(ACTIVE_ATHLETE_KEY);
  if (!id) return null;
  const all = getDynamicAthletes();
  return all.find((a) => a.id === id) || null;
}

export function setStoredActiveAthleteId(athleteId: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ACTIVE_ATHLETE_KEY, athleteId);
}

export async function syncCredentialsFromCloud(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const syncStartedAt = Date.now();
  try {
    const res = await secureFetch(`/api/credentials?t=${syncStartedAt}`, { cache: 'no-store' });
    const data = await res.json();
    if (data.success && data.data) {
      const {
        activationCode: cloudActivationCode,
        adminPin: cloudAdminPin,
        physioPin: cloudPhysioPin,
        athletePins: cloudAthletePins,
        athleteAvatars: cloudAthleteAvatars,
        finesEnabledDays: cloudFinesEnabledDays,
        individualFineExemptions: cloudIndividualFineExemptions,
        editedProfiles: cloudEditedProfiles,
        customAthletes: cloudCustomAthletes,
        deletedAthletes: cloudDeletedAthletes,
        inactiveAthletes: cloudInactiveAthletes,
        reminderConfig: cloudReminderConfig,
        deadlineConfig: cloudDeadlineConfig,
      } = data.data;

      // 1. Activation Code & Admin & Physio PIN: Cloud takes absolute priority
      if (cloudActivationCode) {
        localStorage.setItem(ACTIVATION_CODE_KEY, cloudActivationCode);
      }
      if (cloudAdminPin) {
        localStorage.setItem(ADMIN_PIN_KEY, cloudAdminPin);
      }
      if (cloudPhysioPin) {
        localStorage.setItem(PHYSIO_PIN_KEY, cloudPhysioPin);
      }

      // 2. Athlete PINs: Safe two-way merge (never wipe local pins with empty cloud object)
      const localPinsRaw = localStorage.getItem(ATHLETE_PINS_KEY);
      let localPins: Record<string, string> = {};
      try {
        localPins = localPinsRaw ? JSON.parse(localPinsRaw) : {};
      } catch {}
      const cloudPinsValid = cloudAthletePins && typeof cloudAthletePins === 'object' ? cloudAthletePins : {};
      const mergedPins = {
        ...localPins,
        ...cloudPinsValid,
      };
      if (Object.keys(mergedPins).length > 0) {
        localStorage.setItem(ATHLETE_PINS_KEY, JSON.stringify(mergedPins));
      }
      // If local had pins missing from cloud, heal cloud immediately
      if (cloudPinsValid && Object.keys(localPins).some((id) => !cloudPinsValid[id])) {
        secureFetch('/api/credentials', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ athletePins: mergedPins }),
        }).catch(() => {});
      }

      // 3. Athlete Avatars: Safe two-way merge
      const localAvatarsRaw = localStorage.getItem(ATHLETE_AVATARS_KEY);
      let localAvatars: Record<string, string> = {};
      try {
        localAvatars = localAvatarsRaw ? JSON.parse(localAvatarsRaw) : {};
      } catch {}
      const cloudAvatarsValid = cloudAthleteAvatars && typeof cloudAthleteAvatars === 'object' ? cloudAthleteAvatars : {};
      const mergedAvatars = {
        ...localAvatars,
        ...cloudAvatarsValid,
      };
      if (Object.keys(mergedAvatars).length > 0) {
        localStorage.setItem(ATHLETE_AVATARS_KEY, JSON.stringify(mergedAvatars));
      }
      if (cloudAvatarsValid && Object.keys(localAvatars).some((id) => !cloudAvatarsValid[id])) {
        secureFetch('/api/credentials', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ athleteAvatars: mergedAvatars }),
        }).catch(() => {});
      }

      // 4. Fines Enabled Days: Cloud is authoritative across all devices
      if (cloudFinesEnabledDays && typeof cloudFinesEnabledDays === 'object' && Object.keys(cloudFinesEnabledDays).length > 0) {
        localStorage.setItem('femperf_fines_enabled_days', JSON.stringify(cloudFinesEnabledDays));
      } else {
        const localDays = getStoredFinesEnabledDays();
        if (Object.keys(localDays).length > 0) {
          secureFetch('/api/credentials', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ finesEnabledDays: localDays, replaceFinesEnabledDays: localDays }),
          }).catch(() => {});
        }
      }

      // 4b. Individual Fine Exemptions: Cloud is authoritative across all devices
      if (cloudIndividualFineExemptions && typeof cloudIndividualFineExemptions === 'object') {
        safeSetLocalStorage(FINE_EXEMPTIONS_KEY, JSON.stringify(cloudIndividualFineExemptions));
      }

      // 5. Edited Profiles: Cloud is authoritative
      if (cloudEditedProfiles && typeof cloudEditedProfiles === 'object') {
        safeSetLocalStorage(EDITED_PROFILES_KEY, JSON.stringify(cloudEditedProfiles));
      }

      // 6. Custom Athletes: Cloud list is authoritative
      if (cloudCustomAthletes && Array.isArray(cloudCustomAthletes)) {
        safeSetLocalStorage(CUSTOM_ATHLETES_KEY, JSON.stringify(cloudCustomAthletes));
      }

      // 7. Deleted Athletes: Cloud list is authoritative
      if (cloudDeletedAthletes && Array.isArray(cloudDeletedAthletes)) {
        safeSetLocalStorage(DELETED_ATHLETES_KEY, JSON.stringify(cloudDeletedAthletes));
      }

      // 8. Inactive Athletes: Cloud list is authoritative (no stale merge!)
      if (cloudInactiveAthletes && Array.isArray(cloudInactiveAthletes)) {
        safeSetLocalStorage(INACTIVE_ATHLETES_KEY, JSON.stringify(cloudInactiveAthletes));
      }

      // 9. Reminder Config: Save to active key
      if (cloudReminderConfig && typeof cloudReminderConfig === 'object') {
        safeSetLocalStorage('femperf_reminder_settings_v2', JSON.stringify(cloudReminderConfig));
      }

      // 10. Deadline Config: Cloud is authoritative
      if (cloudDeadlineConfig && typeof cloudDeadlineConfig === 'object') {
        safeSetLocalStorage(DEADLINE_SETTINGS_KEY, JSON.stringify(cloudDeadlineConfig));
      }

      // 11. Physio Attendance: Cloud is authoritative
      if (data.data.physioAttendance && typeof data.data.physioAttendance === 'object') {
        safeSetLocalStorage('femperf_physio_attendance_status', JSON.stringify(data.data.physioAttendance));
      }

      // 11b. Christmas WK Fines Config: Cloud is authoritative, but NEVER overwrite an in-flight or newer local save
      if (
        data.data.christmasWkConfig &&
        typeof data.data.christmasWkConfig === 'object' &&
        !christmasWkSaveInFlight &&
        lastChristmasWkSaveAt <= syncStartedAt
      ) {
        safeSetLocalStorage(CHRISTMAS_WK_CONFIG_KEY, JSON.stringify(data.data.christmasWkConfig));
      }

      // 12. Mobility Plans: Cloud sync (single active key only, prevents Safari quota bloat)
      if (data.data.mobilityPlans && Array.isArray(data.data.mobilityPlans) && data.data.mobilityPlans.length > 0) {
        safeSetLocalStorage('femperf_mobility_plans_v11', JSON.stringify(data.data.mobilityPlans));
      }

      // 13. Athlete Plan Assignments: Timestamp-aware merge so recent local assignments are NEVER overwritten by stale cloud reads
      if (data.data.athletePlanAssignments && typeof data.data.athletePlanAssignments === 'object') {
        let localAsgns: Record<string, any> = {};
        try {
          localAsgns = JSON.parse(localStorage.getItem('femperf_athlete_plan_assignments_v10') || '{}');
        } catch {}
        const mergedAsgns: Record<string, any> = { ...localAsgns };
        for (const [k, cloudItem] of Object.entries(data.data.athletePlanAssignments as Record<string, any>)) {
          if (!cloudItem) continue;
          const locItem = mergedAsgns[k];
          if (!locItem) {
            mergedAsgns[k] = cloudItem;
          } else {
            const locTime = locItem.assignedAt ? new Date(locItem.assignedAt).getTime() : 0;
            const cloudTime = cloudItem.assignedAt ? new Date(cloudItem.assignedAt).getTime() : 0;
            if (cloudTime >= locTime) {
              mergedAsgns[k] = cloudItem;
            }
          }
        }
        safeSetLocalStorage('femperf_athlete_plan_assignments_v10', JSON.stringify(mergedAsgns));
      }

      // Asynchronous continuous library sync
      syncMobilityLibraryWithCloud().catch(() => {});

      window.dispatchEvent(new Event('femperf_mobility_plans_updated'));
      window.dispatchEvent(new Event('femperf_credentials_updated'));
      window.dispatchEvent(new Event('femperf_fines_updated'));
      dispatchDataUpdatedEvent();
      return true;
    }
    return false;
  } catch (err) {
    console.warn('Erro ao sincronizar credenciais da nuvem:', err);
    return false;
  }
}

export const MATCH_MINUTES_STORAGE_KEY = 'femperf_match_minutes_overrides_v2';
export const MATCH_CATEGORY_STORAGE_KEY = 'femperf_match_category_overrides_v1';
export const CUSTOM_MATCHES_STORAGE_KEY = 'femperf_custom_matches_v1';

export async function syncMatchDataFromCloud(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await secureFetch(`/api/matches?sync=true&t=${Date.now()}`, { cache: 'no-store' });
    const json = await res.json();
    if (json.success && json.data) {
      const { minutesOverrides, categoryOverrides, customMatches } = json.data;

      if (minutesOverrides && typeof minutesOverrides === 'object') {
        const local = JSON.parse(localStorage.getItem(MATCH_MINUTES_STORAGE_KEY) || '{}');
        const merged = { ...local, ...minutesOverrides };
        localStorage.setItem(MATCH_MINUTES_STORAGE_KEY, JSON.stringify(merged));
      }

      if (categoryOverrides && typeof categoryOverrides === 'object') {
        const local = JSON.parse(localStorage.getItem(MATCH_CATEGORY_STORAGE_KEY) || '{}');
        const merged = { ...local, ...categoryOverrides };
        localStorage.setItem(MATCH_CATEGORY_STORAGE_KEY, JSON.stringify(merged));
      }

      if (Array.isArray(customMatches)) {
        localStorage.setItem(CUSTOM_MATCHES_STORAGE_KEY, JSON.stringify(customMatches));
      }

      window.dispatchEvent(new Event('femperf_match_data_updated'));
      dispatchDataUpdatedEvent();
      return true;
    }
    return false;
  } catch (e) {
    console.warn('Erro ao sincronizar dados de jogos da nuvem:', e);
    return false;
  }
}

export async function saveMatchCustomizationsToCloud(updates: {
  minutesOverrides?: Record<string, number>;
  replaceMinutesOverrides?: Record<string, number>;
  categoryOverrides?: Record<string, string>;
  replaceCategoryOverrides?: Record<string, string>;
  customMatches?: any[];
}): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const res = await secureFetch('/api/matches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    });
    if (res.ok) {
      window.dispatchEvent(new Event('femperf_match_data_updated'));
      dispatchDataUpdatedEvent();
    }
    return res.ok;
  } catch (e) {
    console.error('Erro ao guardar personalizações de jogos na nuvem:', e);
    return false;
  }
}

let lastSyncTimestamp = 0;
let activeSyncPromise: Promise<boolean> | null = null;
const SYNC_THROTTLE_MS = 5000; // 5s debounce (Cloudflare D1 supports 5M reads/day free)

export async function syncAllDataFromCloud(force = false): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const now = Date.now();
  if (!force && (now - lastSyncTimestamp < SYNC_THROTTLE_MS)) {
    return true;
  }

  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    try {
      // Run all independent cloud fetches in PARALLEL so fresh devices (Physio/Admin/Athlete) load in <1s
      const syncTrainingSessions = async () => {
        try {
          const res = await secureFetch(`/api/training-sessions?t=${Date.now()}`, { cache: 'no-store' });
          if (!res.ok) return;
          const data = await res.json();
          const remoteSessions = data?.sessions || data?.data?.sessions;
          const remoteSchedule = data?.schedule || data?.data?.schedule;
          if (remoteSessions || remoteSchedule) {
            const localSessions = getStoredTrainingSessions();
            const localSched = getStoredCalendarSchedule();
            const mergedSessions: Record<string, TrainingSessionInfo> = { ...localSessions };
            if (remoteSessions) {
              Object.keys(remoteSessions).forEach((d) => {
                const loc = localSessions[d];
                const rem = remoteSessions[d];
                if (!loc) {
                  mergedSessions[d] = rem;
                  return;
                }
                if (!rem) {
                  mergedSessions[d] = loc;
                  return;
                }
                const locTime = loc.updatedAt || 0;
                const remTime = rem.updatedAt || 0;
                const chosenOffset = (locTime > remTime ? loc.matchDayOffset : rem.matchDayOffset) || rem.matchDayOffset || loc.matchDayOffset;
                if (remTime >= locTime || (!locTime && remTime)) {
                  mergedSessions[d] = {
                    ...loc,
                    ...rem,
                    matchDayOffset: chosenOffset,
                    gymStartTime: rem.gymStartTime || loc.gymStartTime || undefined,
                    gymEndTime: rem.gymEndTime || loc.gymEndTime || undefined,
                    gymDurationMin: rem.gymDurationMin || loc.gymDurationMin || undefined,
                  };
                } else {
                  mergedSessions[d] = {
                    ...rem,
                    ...loc,
                    matchDayOffset: chosenOffset,
                    gymStartTime: loc.gymStartTime || rem.gymStartTime || undefined,
                    gymEndTime: loc.gymEndTime || rem.gymEndTime || undefined,
                    gymDurationMin: loc.gymDurationMin || rem.gymDurationMin || undefined,
                  };
                }
              });
            }
            const mergedSched = { ...localSched, ...(remoteSchedule || {}) };
            safeSetLocalStorage(TRAINING_SESSIONS_INFO_KEY, JSON.stringify(mergedSessions));
            safeSetLocalStorage(TRAINING_CALENDAR_KEY, JSON.stringify(mergedSched));

            const remoteWeeklyPlan = data?.weeklyPlan || data?.data?.weeklyPlan;
            if (remoteWeeklyPlan && typeof remoteWeeklyPlan === 'object') {
              const localPlanRaw = localStorage.getItem(WEEKLY_PLAN_METADATA_KEY);
              const localPlan = localPlanRaw ? JSON.parse(localPlanRaw) : {};
              const mergedPlan = { ...remoteWeeklyPlan, ...localPlan };
              safeSetLocalStorage(WEEKLY_PLAN_METADATA_KEY, JSON.stringify(mergedPlan));
            }

            let hasLocalChangesToPush = false;
            if (localSessions) {
              Object.keys(localSessions).forEach((d) => {
                const loc = localSessions[d];
                const rem = remoteSessions?.[d];
                if (loc?.updatedAt && rem?.updatedAt && loc.updatedAt > rem.updatedAt) {
                  hasLocalChangesToPush = true;
                }
              });
            }

            if (hasLocalChangesToPush) {
              syncTrainingSessionsToCloud(mergedSessions).catch(() => {});
            }
          }
        } catch {}
      };

      const syncWellness = async () => {
        try {
          let items: any[] = [];
          let cloudFetchOk = false;
          try {
            const res = await secureFetch(`/api/wellness?t=${Date.now()}`, { cache: 'no-store' });
            if (res.ok) {
              const data = await res.json();
              const parsed = data?.entries || data?.data;
              if (Array.isArray(parsed)) {
                items = parsed;
                cloudFetchOk = true;
              }
            }
          } catch (getErr) {
            console.warn('Erro ao ler wellness da cloud:', getErr);
          }

          const local: WellnessEntry[] = JSON.parse(localStorage.getItem(WELLNESS_LOCAL_KEY) || '[]');
          const map = new Map<string, WellnessEntry>();
          const getKey = (item: WellnessEntry) => {
            if (item.athleteId && item.date) return `${item.athleteId}_${item.date}`;
            if (item.athleteName && item.date) return `${item.athleteName.toLowerCase().trim()}_${item.date}`;
            return item.id || `wel_${Math.random()}`;
          };

          if (Array.isArray(items) && items.length > 0) {
            items.forEach((item) => {
              map.set(getKey(item), item);
            });
          }

          const unsyncedWellness: WellnessEntry[] = [];
          local.forEach((localItem) => {
            const key = getKey(localItem);
            if (!map.has(key)) {
              map.set(key, localItem);
              if (cloudFetchOk && localItem.date) {
                const diffMs = Math.abs(Date.now() - new Date(localItem.date).getTime());
                if (diffMs <= 7 * 24 * 60 * 60 * 1000) {
                  unsyncedWellness.push(localItem);
                }
              }
            }
          });

          const merged = Array.from(map.values());
          safeSetLocalStorage(WELLNESS_LOCAL_KEY, JSON.stringify(merged));

          if (cloudFetchOk && unsyncedWellness.length > 0) {
            for (const entry of unsyncedWellness) {
              try {
                await secureFetch('/api/wellness', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(entry),
                  keepalive: true,
                });
              } catch {}
            }
          }
        } catch (e) {
          console.warn('Erro geral no sync de wellness:', e);
        }
      };

      const syncRpe = async () => {
        try {
          let items: any[] = [];
          let cloudFetchOk = false;
          try {
            const res = await secureFetch(`/api/rpe?t=${Date.now()}`, { cache: 'no-store' });
            if (res.ok) {
              const data = await res.json();
              const parsed = data?.entries || data?.data;
              if (Array.isArray(parsed)) {
                items = parsed;
                cloudFetchOk = true;
              }
            }
          } catch (getErr) {
            console.warn('Erro ao ler rpe da cloud:', getErr);
          }

          const local: RPEEntry[] = JSON.parse(localStorage.getItem(RPE_LOCAL_KEY) || '[]');
          const map = new Map<string, RPEEntry>();
          const getKey = (item: RPEEntry) => {
            const sType = item.sessionType || (item.id && item.id.includes('gym_lower') ? 'gym_lower' : 'field');
            if (item.id) return item.id;
            if (item.athleteId && item.date) return `${item.athleteId}_${item.date}_${sType}`;
            if (item.athleteName && item.date) return `${item.athleteName.toLowerCase().trim()}_${item.date}_${sType}`;
            return `rpe_${Math.random()}`;
          };

          if (Array.isArray(items) && items.length > 0) {
            items.forEach((item) => {
              if (!item.sessionType && item.id?.includes('gym_lower')) {
                item.sessionType = 'gym_lower';
              }
              map.set(getKey(item), item);
            });
          }

          const unsyncedRpe: RPEEntry[] = [];
          local.forEach((localItem) => {
            if (!localItem.sessionType && localItem.id?.includes('gym_lower')) {
              localItem.sessionType = 'gym_lower';
            }
            const key = getKey(localItem);
            if (!map.has(key)) {
              map.set(key, localItem);
              if (cloudFetchOk && localItem.date) {
                const diffMs = Math.abs(Date.now() - new Date(localItem.date).getTime());
                if (diffMs <= 7 * 24 * 60 * 60 * 1000) {
                  unsyncedRpe.push(localItem);
                }
              }
            }
          });

          const merged = Array.from(map.values());
          safeSetLocalStorage(RPE_LOCAL_KEY, JSON.stringify(merged));

          if (cloudFetchOk && unsyncedRpe.length > 0) {
            for (const entry of unsyncedRpe) {
              try {
                await secureFetch('/api/rpe', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(entry),
                  keepalive: true,
                });
              } catch {}
            }
          }
        } catch (e) {
          console.warn('Erro geral no sync de rpe:', e);
        }
      };

      const syncHydration = async () => {
        try {
          const res = await secureFetch(`/api/hydration?t=${Date.now()}`, { cache: 'no-store' });
          const data = res.ok ? await res.json() : null;
          const items = data?.entries || data?.data;
          if (res.ok && Array.isArray(items)) {
            const local: HydrationEntry[] = JSON.parse(localStorage.getItem(HYDRATION_LOCAL_KEY) || '[]');
            const map = new Map<string, HydrationEntry>();
            const getKey = (item: HydrationEntry) => {
              if (item.athleteId && item.date) return `${item.athleteId}_${item.date}`;
              if (item.athleteName && item.date) return `${item.athleteName.toLowerCase().trim()}_${item.date}`;
              return item.id || `hyd_${Math.random()}`;
            };
            items.forEach((item) => {
              map.set(getKey(item), item);
            });
            const unsyncedHyd: HydrationEntry[] = [];
            local.forEach((localItem) => {
              const key = getKey(localItem);
              if (!map.has(key)) {
                map.set(key, localItem);
                if (localItem.date) {
                  const diffMs = Math.abs(Date.now() - new Date(localItem.date).getTime());
                  if (diffMs <= 3 * 24 * 60 * 60 * 1000) {
                    unsyncedHyd.push(localItem);
                  }
                }
              }
            });
            const merged = Array.from(map.values());
            safeSetLocalStorage(HYDRATION_LOCAL_KEY, JSON.stringify(merged));

            if (unsyncedHyd.length > 0) {
              for (const entry of unsyncedHyd) {
                try {
                  await secureFetch('/api/hydration', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(entry),
                    keepalive: true,
                  });
                } catch {}
              }
            }
          }
        } catch {}
      };

      // Priority 1: clinical records + sessions + credentials ALL in parallel (sub-second sync on any device)
      await Promise.allSettled([
        syncWellness(),
        syncRpe(),
        syncHydration(),
        syncTrainingSessions(),
        syncCredentialsFromCloud(),
        syncMatchDataFromCloud(),
      ]);

      dispatchDataUpdatedEvent();
      lastSyncTimestamp = Date.now();
      return true;
    } catch (e) {
      console.warn('Erro ao sincronizar dados da nuvem:', e);
      return false;
    } finally {
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

export function getAthletePin(athleteId: string): string | null {
  const fallback = KNOWN_BASELINE_ATHLETE_PINS[athleteId] || '1234';
  if (typeof window === 'undefined') return fallback;
  try {
    const pinsMap = JSON.parse(localStorage.getItem(ATHLETE_PINS_KEY) || '{}');
    return pinsMap[athleteId] || fallback;
  } catch {
    return fallback;
  }
}

export function setAthletePin(athleteId: string, pin: string): void {
  if (typeof window === 'undefined') return;
  try {
    const pinsMap = JSON.parse(localStorage.getItem(ATHLETE_PINS_KEY) || '{}');
    pinsMap[athleteId] = pin;
    localStorage.setItem(ATHLETE_PINS_KEY, JSON.stringify(pinsMap));
    secureFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ athletePins: { [athleteId]: pin } }),
    }).catch(() => {});
    window.dispatchEvent(new Event('femperf_credentials_updated'));
  } catch (e) {
    console.error('Erro ao guardar PIN:', e);
  }
}

export function getClubActivationCode(): string {
  if (typeof window === 'undefined') return 'GVFC2026@';
  return localStorage.getItem(ACTIVATION_CODE_KEY) || 'GVFC2026@';
}

export function setClubActivationCode(code: string): void {
  if (typeof window === 'undefined') return;
  const upperCode = code.trim().toUpperCase();
  localStorage.setItem(ACTIVATION_CODE_KEY, upperCode);
  secureFetch('/api/credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ activationCode: upperCode }),
  }).catch(() => {});
  window.dispatchEvent(new Event('femperf_credentials_updated'));
}

export function getAdminPin(): string {
  if (typeof window === 'undefined') return '2627';
  return localStorage.getItem(ADMIN_PIN_KEY) || '2627';
}

export function setAdminPin(pin: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(ADMIN_PIN_KEY, pin);
  secureFetch('/api/credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ adminPin: pin }),
  }).catch(() => {});
  window.dispatchEvent(new Event('femperf_credentials_updated'));
}

export function getPhysioPin(): string {
  if (typeof window === 'undefined') return '1924';
  return localStorage.getItem(PHYSIO_PIN_KEY) || '1924';
}

export function setPhysioPin(pin: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(PHYSIO_PIN_KEY, pin);
  secureFetch('/api/credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ physioPin: pin }),
  }).catch(() => {});
  window.dispatchEvent(new Event('femperf_credentials_updated'));
}

const FINES_ENABLED_DAYS_KEY = 'femperf_fines_enabled_days';
const CHRISTMAS_WK_CONFIG_KEY = 'femperf_christmas_wk_config_v1';

export const DEFAULT_CHRISTMAS_WK_CONFIG: ChristmasWkConfig = {
  finePerSession: 5,
  dates: ['2026-12-22', '2026-12-23', '2026-12-26'],
  overrides: {},
};

export function getStoredChristmasWkConfig(): ChristmasWkConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_CHRISTMAS_WK_CONFIG, overrides: {} };
  try {
    const raw = localStorage.getItem(CHRISTMAS_WK_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_CHRISTMAS_WK_CONFIG, overrides: {} };
    const parsed = JSON.parse(raw);
    return {
      finePerSession: Number.isFinite(Number(parsed?.finePerSession)) ? Math.max(0, Number(parsed.finePerSession)) : 5,
      dates: Array.isArray(parsed?.dates) ? parsed.dates : [...DEFAULT_CHRISTMAS_WK_CONFIG.dates],
      overrides: parsed?.overrides && typeof parsed.overrides === 'object' ? parsed.overrides : {},
    };
  } catch {
    return { ...DEFAULT_CHRISTMAS_WK_CONFIG, overrides: {} };
  }
}

let christmasWkSaveInFlight = false;
let lastChristmasWkSaveAt = 0;
let pendingChristmasWkSnapshot: ChristmasWkConfig | null = null;
let christmasWkFlushPromise: Promise<boolean> | null = null;

async function postChristmasWkSnapshotWithRetry(snapshot: ChristmasWkConfig): Promise<boolean> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await secureFetch('/api/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ christmasWkConfig: snapshot }),
      });
      if (res.ok) {
        const json = await res.json().catch(() => ({ success: true }));
        if (json?.success !== false) return true;
      }
    } catch (e) {
      console.error(`Tentativa ${attempt} falhou ao guardar Treinos de Natal:`, e);
    }
    if (attempt < 2) {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  return false;
}

export async function saveChristmasWkConfig(config: ChristmasWkConfig): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const sanitized: ChristmasWkConfig = {
    finePerSession: Number.isFinite(Number(config.finePerSession)) ? Math.max(0, Number(config.finePerSession)) : 5,
    dates: Array.from(new Set((config.dates || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))).sort(),
    overrides: config.overrides && typeof config.overrides === 'object' ? { ...config.overrides } : {},
  };

  // Persist immediately to localStorage and mark timestamp so background sync never reverts it
  lastChristmasWkSaveAt = Date.now();
  safeSetLocalStorage(CHRISTMAS_WK_CONFIG_KEY, JSON.stringify(sanitized));
  window.dispatchEvent(new Event('femperf_credentials_updated'));
  window.dispatchEvent(new Event('femperf_fines_updated'));

  // Queue latest snapshot so rapid consecutive clicks are serialized (no D1 overwrite races)
  pendingChristmasWkSnapshot = sanitized;

  if (christmasWkFlushPromise) {
    return christmasWkFlushPromise;
  }

  christmasWkSaveInFlight = true;
  christmasWkFlushPromise = (async () => {
    let lastOk = false;
    try {
      while (pendingChristmasWkSnapshot) {
        const snapshotToSend = pendingChristmasWkSnapshot;
        pendingChristmasWkSnapshot = null;
        lastOk = await postChristmasWkSnapshotWithRetry(snapshotToSend);
        lastChristmasWkSaveAt = Date.now();
      }
      return lastOk;
    } finally {
      christmasWkSaveInFlight = false;
      christmasWkFlushPromise = null;
    }
  })();

  return christmasWkFlushPromise;
}

export interface DayFineConfig {
  wellness: boolean;   // Aplica multa por falta de Wellness
  rpe: boolean;        // Aplica multa por falta de PSE (Campo)
  rpeGym?: boolean;    // Aplica multa por falta de PSE (Ginásio Inferiores)
  hydration: boolean;  // Aplica multa por falta de Pesagem (Pré/Pós)
}

export function normalizeDayFineConfig(
  rawVal: boolean | DayFineConfig | undefined,
  dayType?: CalendarDayType,
  dateStr?: string
): DayFineConfig {
  // Até 30/11/2026 (Setembro, Outubro e todo o mês de Novembro): isento de multa de pesagem (hydration: false).
  // A partir de 01/12/2026 (Dezembro e seguintes): a pesagem é obrigatória e contabiliza multa em dias de treino e jogo.
  const isPastWithoutWeighIn = dateStr ? dateStr <= '2026-11-30' : false;

  if (rawVal && typeof rawVal === 'object') {
    return {
      wellness: rawVal.wellness ?? true,
      rpe: rawVal.rpe ?? true,
      rpeGym: rawVal.rpeGym ?? rawVal.rpe ?? true,
      hydration: isPastWithoutWeighIn ? false : (rawVal.hydration ?? true),
    };
  }

  const isActivity = dayType === 'training' || dayType === 'match';
  const defaultHydration = isPastWithoutWeighIn ? false : (typeof rawVal === 'boolean' ? rawVal : isActivity);

  if (typeof rawVal === 'boolean') {
    return {
      wellness: rawVal,
      rpe: rawVal,
      rpeGym: rawVal,
      hydration: defaultHydration,
    };
  }

  return {
    wellness: isActivity,
    rpe: isActivity,
    rpeGym: isActivity,
    hydration: defaultHydration,
  };
}

export function isDayAnyFineActive(config: DayFineConfig, hasGymLower?: boolean): boolean {
  return !!(config.wellness || config.rpe || (hasGymLower ? config.rpeGym : false) || config.hydration);
}

export function getStoredFinesEnabledDays(): Record<string, boolean | DayFineConfig> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(FINES_ENABLED_DAYS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function saveFinesEnabledDays(map: Record<string, boolean | DayFineConfig>): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(FINES_ENABLED_DAYS_KEY, JSON.stringify(map));
    window.dispatchEvent(new Event('femperf_credentials_updated'));
    window.dispatchEvent(new Event('femperf_fines_updated'));

    const res = await secureFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        finesEnabledDays: map,
        replaceFinesEnabledDays: map,
      }),
    });
    return res.ok;
  } catch (e) {
    console.error('Erro ao guardar isenções/multas por dia:', e);
    return false;
  }
}

export const FINE_EXEMPTIONS_KEY = 'femperf_individual_fine_exemptions';

export function getStoredFineExemptions(): Record<string, IndividualFineExemption> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(FINE_EXEMPTIONS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function saveFineExemptions(exemptions: IndividualFineExemption[]): Promise<boolean> {
  if (typeof window === 'undefined' || !exemptions || !exemptions.length) return false;
  try {
    const current = getStoredFineExemptions();
    exemptions.forEach((ex) => {
      const cleanAthId = (ex.athleteId || '').trim();
      const cleanAthName = (ex.athleteName || '').trim();
      const slug = cleanAthName.toLowerCase().replace(/\s+/g, '-');

      const key = `${cleanAthId}_${ex.date}_${ex.type}`;
      current[key] = ex;

      // Also register by athlete name and specific types for complete safety
      if (cleanAthName) {
        current[`${cleanAthName}_${ex.date}_${ex.type}`] = ex;
        if (slug) current[`${slug}_${ex.date}_${ex.type}`] = ex;
      }

      if (ex.type === 'all') {
        current[`${cleanAthId}_${ex.date}_wellness`] = { ...ex, type: 'wellness' };
        current[`${cleanAthId}_${ex.date}_rpe`] = { ...ex, type: 'rpe' };
        current[`${cleanAthId}_${ex.date}_rpe_gym`] = { ...ex, type: 'rpe_gym' };
        current[`${cleanAthId}_${ex.date}_hydration`] = { ...ex, type: 'hydration' };
        if (cleanAthName) {
          current[`${cleanAthName}_${ex.date}_wellness`] = { ...ex, type: 'wellness' };
          current[`${cleanAthName}_${ex.date}_rpe`] = { ...ex, type: 'rpe' };
          current[`${cleanAthName}_${ex.date}_rpe_gym`] = { ...ex, type: 'rpe_gym' };
          current[`${cleanAthName}_${ex.date}_hydration`] = { ...ex, type: 'hydration' };
          if (slug) {
            current[`${slug}_${ex.date}_wellness`] = { ...ex, type: 'wellness' };
            current[`${slug}_${ex.date}_rpe`] = { ...ex, type: 'rpe' };
            current[`${slug}_${ex.date}_rpe_gym`] = { ...ex, type: 'rpe_gym' };
            current[`${slug}_${ex.date}_hydration`] = { ...ex, type: 'hydration' };
          }
        }
      }
    });

    localStorage.setItem(FINE_EXEMPTIONS_KEY, JSON.stringify(current));
    window.dispatchEvent(new Event('femperf_fines_updated'));
    window.dispatchEvent(new Event('femperf_credentials_updated'));

    const res = await secureFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        individualFineExemptions: current,
        replaceIndividualFineExemptions: current,
      }),
    });
    return res.ok;
  } catch (e) {
    console.error('Erro ao guardar isenções de multas:', e);
    return false;
  }
}

export function saveFineExemption(exemption: IndividualFineExemption): Promise<boolean> {
  return saveFineExemptions([exemption]);
}

/**
 * Retira / isenta a multa a TODAS as jogadoras do plantel para uma data e questionário específicos.
 * Garante dupla camada de persistência (finesEnabledDays + individualFineExemptions + desmarcação de keepFine)
 * e gravação imediata na nuvem para que nunca reverta ao fazer refresh.
 */
export async function waiveFineForAllAthletes(
  date: string,
  type: 'wellness' | 'rpe' | 'rpe_gym' | 'hydration' | 'all'
): Promise<{ success: boolean; athletesCount: number; date: string; type: string }> {
  if (typeof window === 'undefined') return { success: false, athletesCount: 0, date, type };
  try {
    const athletes = getDynamicAthletes(true);
    const now = new Date().toISOString();

    // 1. Atualizar configuração do dia (finesEnabledDays) desativando a multa no questionário indicado
    const currentDays = getStoredFinesEnabledDays();
    const schedule = getStoredCalendarSchedule();
    const dayType = schedule[date] || 'training';
    const currentCfg = normalizeDayFineConfig(currentDays[date], dayType, date);

    const updatedCfg: DayFineConfig = {
      wellness: (type === 'wellness' || type === 'all') ? false : currentCfg.wellness,
      rpe: (type === 'rpe' || type === 'all') ? false : currentCfg.rpe,
      rpeGym: (type === 'rpe_gym' || type === 'all') ? false : (currentCfg.rpeGym ?? currentCfg.rpe),
      hydration: (type === 'hydration' || type === 'all') ? false : currentCfg.hydration,
    };
    currentDays[date] = updatedCfg;
    safeSetLocalStorage(FINES_ENABLED_DAYS_KEY, JSON.stringify(currentDays));

    // 2. Retirar keepFine de submissões fora de horas já aprovadas para esse dia
    if (type === 'wellness' || type === 'all') {
      const wList = getWellnessLocally();
      wList.forEach((w) => {
        if (w.date === date && w.keepFine) {
          w.keepFine = false;
          saveWellnessLocally(w);
        }
      });
    }
    if (type === 'rpe' || type === 'all') {
      const rList = getRPELocally();
      rList.forEach((r) => {
        if (r.date === date && r.keepFine && (r.sessionType || 'field') === 'field') {
          r.keepFine = false;
          saveRPELocally(r);
        }
      });
    }
    if (type === 'rpe_gym' || type === 'all') {
      const rList = getRPELocally();
      rList.forEach((r) => {
        if (r.date === date && r.keepFine && r.sessionType === 'gym_lower') {
          r.keepFine = false;
          saveRPELocally(r);
        }
      });
    }

    // 3. Registar isenções individuais para todo o plantel
    const currentExemptions = getStoredFineExemptions();
    const addedExemptions: Record<string, IndividualFineExemption> = {};
    athletes.forEach((ath) => {
      const cleanId = (ath.id || '').trim();
      const cleanName = (ath.name || '').trim();
      const slug = cleanName.toLowerCase().replace(/\s+/g, '-');

      const typesToSet = type === 'all'
        ? (['wellness', 'rpe', 'rpe_gym', 'hydration', 'all'] as const)
        : ([type] as const);

      typesToSet.forEach((t) => {
        const ex: IndividualFineExemption = {
          id: `${cleanId}_${date}_${t}`,
          athleteId: cleanId,
          athleteName: cleanName,
          date,
          type: t as any,
          waivedAt: now,
          reason: 'Isenção coletiva aplicada pelo treinador',
        };
        currentExemptions[`${cleanId}_${date}_${t}`] = ex;
        addedExemptions[`${cleanId}_${date}_${t}`] = ex;
        if (cleanName) {
          currentExemptions[`${cleanName}_${date}_${t}`] = ex;
          addedExemptions[`${cleanName}_${date}_${t}`] = ex;
          if (slug) {
            currentExemptions[`${slug}_${date}_${t}`] = ex;
            addedExemptions[`${slug}_${date}_${t}`] = ex;
          }
        }
      });
    });
    safeSetLocalStorage(FINE_EXEMPTIONS_KEY, JSON.stringify(currentExemptions));

    // 4. Disparar eventos imediatos para atualizar a UI em tempo real
    window.dispatchEvent(new Event('femperf_fines_updated'));
    window.dispatchEvent(new Event('femperf_credentials_updated'));
    window.dispatchEvent(new Event('femperf_data_updated'));

    // 5. Gravação incremental atómica na nuvem (preserva isenções de outros dias e mantém payload leve)
    const payloadStr = JSON.stringify({
      finesEnabledDays: { [date]: updatedCfg },
      individualFineExemptions: addedExemptions,
    });

    let cloudOk = false;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const cloudRes = await secureFetch('/api/credentials', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payloadStr,
        });
        if (cloudRes.ok) {
          cloudOk = true;
          break;
        }
      } catch {}
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }

    return {
      success: cloudOk,
      athletesCount: athletes.length,
      date,
      type,
    };
  } catch (e) {
    console.error('Erro ao retirar multa a todas as jogadoras:', e);
    return { success: false, athletesCount: 0, date, type };
  }
}

export async function removeFineExemption(athleteId: string, date: string, type: 'wellness' | 'rpe' | 'rpe_gym' | 'hydration' | 'all'): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const current = getStoredFineExemptions();
    const cleanId = (athleteId || '').trim();
    const idLower = cleanId.toLowerCase();

    // Remove matching keys
    Object.keys(current).forEach((k) => {
      const ex = current[k];
      if (!ex) return;
      const isDateMatch = ex.date === date || k.includes(`_${date}_`);
      if (!isDateMatch) return;

      const isAthMatch =
        ex.athleteId === cleanId ||
        ex.athleteId?.toLowerCase() === idLower ||
        ex.athleteName?.toLowerCase() === idLower ||
        k.startsWith(`${cleanId}_`) ||
        k.startsWith(`${idLower}_`);

      if (isAthMatch) {
        if (type === 'all' || ex.type === type || ex.type === 'all' || k.endsWith(`_${type}`)) {
          delete current[k];
        }
      }
    });

    localStorage.setItem(FINE_EXEMPTIONS_KEY, JSON.stringify(current));
    window.dispatchEvent(new Event('femperf_fines_updated'));
    window.dispatchEvent(new Event('femperf_credentials_updated'));

    const res = await secureFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ replaceIndividualFineExemptions: current }),
    });
    return res.ok;
  } catch (e) {
    console.error('Erro ao remover isenção individual de multa:', e);
    return false;
  }
}

export function isFineExempt(
  exemptions: Record<string, IndividualFineExemption>,
  athleteId: string,
  athleteName: string,
  date: string,
  type: 'wellness' | 'rpe' | 'rpe_gym' | 'hydration'
): boolean {
  if (!exemptions || typeof exemptions !== 'object') return false;

  const cleanAthId = (athleteId || '').trim();
  const cleanAthName = (athleteName || '').trim();
  const nameSlug = cleanAthName.toLowerCase().replace(/\s+/g, '-');
  const idLower = cleanAthId.toLowerCase();

  // 1. Direct key lookups
  const possibleKeys = [
    `${cleanAthId}_${date}_${type}`,
    `${cleanAthId}_${date}_all`,
    `${idLower}_${date}_${type}`,
    `${idLower}_${date}_all`,
    `${cleanAthName}_${date}_${type}`,
    `${cleanAthName}_${date}_all`,
    `${cleanAthName.toUpperCase()}_${date}_${type}`,
    `${cleanAthName.toUpperCase()}_${date}_all`,
    `${nameSlug}_${date}_${type}`,
    `${nameSlug}_${date}_all`,
  ];

  for (const k of possibleKeys) {
    if (exemptions[k]) return true;
  }

  // 2. Comprehensive fallback across all exemption entries
  const allValues = Object.values(exemptions);
  return allValues.some((ex) => {
    if (!ex || ex.date !== date) return false;
    const matchesType = ex.type === type || ex.type === 'all';
    if (!matchesType) return false;

    const matchesId =
      (ex.athleteId && (ex.athleteId === cleanAthId || ex.athleteId.toLowerCase() === idLower)) ||
      (ex.athleteId && (ex.athleteId === cleanAthName || ex.athleteId.toLowerCase() === cleanAthName.toLowerCase()));

    const matchesName =
      (ex.athleteName && (
        ex.athleteName === cleanAthName ||
        ex.athleteName.toLowerCase() === cleanAthName.toLowerCase() ||
        ex.athleteName === cleanAthId ||
        ex.athleteName.toLowerCase() === idLower
      ));

    const matchesSlug =
      (ex.id && (ex.id.startsWith(`${cleanAthId}_${date}`) || ex.id.startsWith(`${nameSlug}_${date}`)));

    return Boolean(matchesId || matchesName || matchesSlug);
  });
}

const CLEAN_SLATE_KEY = 'femperf_clean_slate_v3';

// Clear historical entries for a clean start with options for days and categories
export function clearAllHistoricalData(): void {
  clearSelectiveHistoricalData('all', ['wellness', 'rpe', 'hydration', 'training']);
}

export function clearSelectiveHistoricalData(days: string | number, menus: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    let cutoffDate: string | null = null;
    if (days !== 'all') {
      const daysNum = typeof days === 'number' ? days : parseInt(days, 10);
      if (!isNaN(daysNum)) {
        const d = new Date();
        d.setDate(d.getDate() - (daysNum - 1));
        cutoffDate = d.toISOString().split('T')[0];
      }
    }

    const filterOrRemove = (key: string) => {
      if (!cutoffDate) {
        localStorage.removeItem(key);
      } else {
        const raw = localStorage.getItem(key);
        if (raw) {
          try {
            const list: any[] = JSON.parse(raw);
            const filtered = list.filter((item) => item.date < cutoffDate);
            localStorage.setItem(key, JSON.stringify(filtered));
          } catch {
            localStorage.removeItem(key);
          }
        }
      }
    };

    if (menus.includes('wellness')) filterOrRemove(WELLNESS_LOCAL_KEY);
    if (menus.includes('rpe')) filterOrRemove(RPE_LOCAL_KEY);
    if (menus.includes('hydration')) filterOrRemove(HYDRATION_LOCAL_KEY);
    if (menus.includes('training')) {
      filterOrRemove(TRAINING_SESSIONS_INFO_KEY);
      filterOrRemove(TRAINING_CALENDAR_KEY);
    }
    localStorage.setItem(CLEAN_SLATE_KEY, 'true');
  } catch (e) {
    console.error('Erro ao apagar dados históricos seletivamente:', e);
  }
}

// Purge any previously auto-seeded synthetic demo data so days without training show 0 entries
export function purgeSyntheticDemoData(): void {
  if (typeof window === 'undefined') return;
  try {
    const isClean = localStorage.getItem(CLEAN_SLATE_KEY);
    if (!isClean) {
      localStorage.setItem(CLEAN_SLATE_KEY, 'true');
    }
  } catch (e) {
    console.error('Erro ao purgar dados sintéticos:', e);
  }
}

// Bulk save Gsheets data merging with local storage
export function saveBulkGsheetsData(
  wellnessData: WellnessEntry[],
  rpeData: RPEEntry[],
  hydrationData: HydrationEntry[]
): { wellnessAdded: number; rpeAdded: number; hydrationAdded: number } {
  if (typeof window === 'undefined') return { wellnessAdded: 0, rpeAdded: 0, hydrationAdded: 0 };

  let wAdded = 0;
  let rAdded = 0;
  let hAdded = 0;

  try {
    purgeSyntheticDemoData();

    const existingW: WellnessEntry[] = JSON.parse(localStorage.getItem(WELLNESS_LOCAL_KEY) || '[]');
    const existingMapW = new Set(existingW.map((i) => i.id || `${i.date}-${i.athleteId}`));

    const mergedW = [...existingW];
    wellnessData.forEach((item) => {
      const key = item.id || `${item.date}-${item.athleteId}`;
      if (!existingMapW.has(key)) {
        mergedW.unshift(item);
        wAdded++;
      }
    });

    const existingR: RPEEntry[] = JSON.parse(localStorage.getItem(RPE_LOCAL_KEY) || '[]');
    const existingMapR = new Set(existingR.map((i) => i.id || `${i.date}-${i.athleteId}`));

    const mergedR = [...existingR];
    rpeData.forEach((item) => {
      const key = item.id || `${item.date}-${item.athleteId}`;
      if (!existingMapR.has(key)) {
        mergedR.unshift(item);
        rAdded++;
      }
    });

    const existingH: HydrationEntry[] = JSON.parse(localStorage.getItem(HYDRATION_LOCAL_KEY) || '[]');
    const existingMapH = new Set(existingH.map((i) => i.id || `${i.date}-${i.athleteId}`));

    const mergedH = [...existingH];
    hydrationData.forEach((item) => {
      const key = item.id || `${item.date}-${item.athleteId}`;
      if (!existingMapH.has(key)) {
        mergedH.unshift(item);
        hAdded++;
      }
    });

    localStorage.setItem(WELLNESS_LOCAL_KEY, JSON.stringify(mergedW));
    localStorage.setItem(RPE_LOCAL_KEY, JSON.stringify(mergedR));
    localStorage.setItem(HYDRATION_LOCAL_KEY, JSON.stringify(mergedH));
  } catch (e) {
    console.error('Erro ao fundir dados do Gsheets:', e);
  }

  return { wellnessAdded: wAdded, rpeAdded: rAdded, hydrationAdded: hAdded };
}


// Offline / LocalStorage entries helper
export function saveWellnessLocally(entry: WellnessEntry, skipApiSync: boolean = false): void {
  if (typeof window === 'undefined') return;
  try {
    const list: WellnessEntry[] = JSON.parse(localStorage.getItem(WELLNESS_LOCAL_KEY) || '[]');
    const index = list.findIndex((item) => item.id === entry.id || (item.date === entry.date && item.athleteId === entry.athleteId));
    if (index !== -1) {
      list[index] = entry;
    } else {
      list.unshift(entry);
    }
    safeSetLocalStorage(WELLNESS_LOCAL_KEY, JSON.stringify(list));
    if (!skipApiSync) {
      secureFetch('/api/wellness', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      }).catch(() => {});
    }
    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao guardar Wellness localmente:', e);
  }
}

export function getWellnessLocally(athleteId?: string): WellnessEntry[] {
  if (typeof window === 'undefined') return [];
  purgeSyntheticDemoData();
  try {
    const list: WellnessEntry[] = JSON.parse(localStorage.getItem(WELLNESS_LOCAL_KEY) || '[]');
    if (athleteId) {
      return list.filter((item) => item.athleteId === athleteId);
    }
    return list;
  } catch {
    return [];
  }
}

export function saveRPELocally(entry: RPEEntry, skipApiSync: boolean = false): void {
  if (typeof window === 'undefined') return;
  try {
    if (!entry.sessionDurationMin || entry.sessionDurationMin <= 0) {
      const sessions = getStoredTrainingSessions();
      entry.sessionDurationMin = sessions[entry.date]?.durationMin || 90;
    }

    const targetType = entry.sessionType || (entry.id && entry.id.includes('gym_lower') ? 'gym_lower' : 'field');
    entry.sessionType = targetType;
    const list: RPEEntry[] = JSON.parse(localStorage.getItem(RPE_LOCAL_KEY) || '[]');
    const index = list.findIndex(
      (item) => item.id === entry.id || (item.date === entry.date && item.athleteId === entry.athleteId && (item.sessionType || (item.id && item.id.includes('gym_lower') ? 'gym_lower' : 'field')) === targetType)
    );
    if (index !== -1) {
      list[index] = entry;
    } else {
      list.unshift(entry);
    }
    safeSetLocalStorage(RPE_LOCAL_KEY, JSON.stringify(list));
    if (!skipApiSync) {
      secureFetch('/api/rpe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      }).catch(() => {});
    }
    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao guardar RPE localmente:', e);
  }
}

export function getRPELocally(athleteId?: string): RPEEntry[] {
  if (typeof window === 'undefined') return [];
  purgeSyntheticDemoData();
  try {
    const list: RPEEntry[] = JSON.parse(localStorage.getItem(RPE_LOCAL_KEY) || '[]');
    const sessions = getStoredTrainingSessions();
    const resolved = list.map((item) => {
      const sType = item.sessionType || (item.id && item.id.includes('gym_lower') ? 'gym_lower' : 'field');
      const defDur = sType === 'gym_lower' ? (sessions[item.date]?.gymDurationMin || 45) : (sessions[item.date]?.durationMin || 90);
      return {
        ...item,
        sessionType: sType,
        sessionDurationMin: item.sessionDurationMin || defDur,
      };
    });
    if (athleteId) {
      return resolved.filter((item) => item.athleteId === athleteId);
    }
    return resolved;
  } catch {
    return [];
  }
}

export function saveHydrationLocally(entry: HydrationEntry, skipApiSync: boolean = false): void {
  if (typeof window === 'undefined') return;
  try {
    const list: HydrationEntry[] = JSON.parse(localStorage.getItem(HYDRATION_LOCAL_KEY) || '[]');
    // Replace if existing for same ID or athlete/date
    const index = list.findIndex((item) => item.id === entry.id || (item.date === entry.date && item.athleteId === entry.athleteId));
    if (index !== -1) {
      list[index] = entry;
    } else {
      list.unshift(entry);
    }
    safeSetLocalStorage(HYDRATION_LOCAL_KEY, JSON.stringify(list));
    if (!skipApiSync) {
      secureFetch('/api/hydration', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(entry),
      }).catch(() => {});
    }
    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao guardar Hidratação localmente:', e);
  }
}

export function updateHydrationLocally(updatedEntry: HydrationEntry): void {
  saveHydrationLocally(updatedEntry);
}

export function deleteHydrationLocally(entryId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const list: HydrationEntry[] = JSON.parse(localStorage.getItem(HYDRATION_LOCAL_KEY) || '[]');
    const filtered = list.filter((item) => item.id !== entryId);
    localStorage.setItem(HYDRATION_LOCAL_KEY, JSON.stringify(filtered));
    secureFetch(`/api/hydration?id=${entryId}`, { method: 'DELETE' }).catch(() => {});
    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao apagar Hidratação localmente:', e);
  }
}

export function getHydrationLocally(athleteId?: string): HydrationEntry[] {
  if (typeof window === 'undefined') return [];
  purgeSyntheticDemoData();
  try {
    const list: HydrationEntry[] = JSON.parse(localStorage.getItem(HYDRATION_LOCAL_KEY) || '[]');
    if (athleteId) {
      return list.filter((item) => item.athleteId === athleteId);
    }
    return list;
  } catch {
    return [];
  }
}

// Training & Match Calendar schedule overrides persistence
export type CalendarDayType = 'training' | 'match' | 'rest';

export function getStoredCalendarSchedule(): Record<string, CalendarDayType> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TRAINING_CALENDAR_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveCalendarSchedule(map: Record<string, CalendarDayType>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(TRAINING_CALENDAR_KEY, JSON.stringify(map));
    secureFetch('/api/training-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'schedule', schedule: map }),
    }).catch(() => {});

    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao guardar calendário de treinos:', e);
  }
}

export function getStoredTrainingSessions(): Record<string, TrainingSessionInfo> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TRAINING_SESSIONS_INFO_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveTrainingSessionInfo(info: TrainingSessionInfo, skipCloudSync = false): void {
  if (typeof window === 'undefined') return;
  try {
    const map = getStoredTrainingSessions();
    const cleanInfo = { ...info };
    if (!cleanInfo.customDeadline || !cleanInfo.customDeadline.trim()) delete cleanInfo.customDeadline;
    if (!cleanInfo.customDeadlineWellness || !cleanInfo.customDeadlineWellness.trim()) delete cleanInfo.customDeadlineWellness;
    if (!cleanInfo.customDeadlineRpe || !cleanInfo.customDeadlineRpe.trim()) delete cleanInfo.customDeadlineRpe;
    cleanInfo.updatedAt = cleanInfo.updatedAt || Date.now();
    map[info.date] = cleanInfo;
    localStorage.setItem(TRAINING_SESSIONS_INFO_KEY, JSON.stringify(map));

    const schedule = getStoredCalendarSchedule();
    schedule[info.date] = info.dayType;
    localStorage.setItem(TRAINING_CALENDAR_KEY, JSON.stringify(schedule));

    if (info.customDeadline !== undefined || info.customDeadlineWellness !== undefined || info.customDeadlineRpe !== undefined) {
      const dConfig = getStoredDeadlineConfig();
      const customMap = { ...(dConfig.customDateDeadlines || {}) };
      const customWellnessMap = { ...(dConfig.customDateDeadlinesWellness || {}) };
      const customRpeMap = { ...(dConfig.customDateDeadlinesRpe || {}) };

      if (info.customDeadline && info.customDeadline.trim()) {
        customMap[info.date] = info.customDeadline.trim();
      } else if (info.customDeadline !== undefined) {
        delete customMap[info.date];
      }

      if (info.customDeadlineWellness && info.customDeadlineWellness.trim()) {
        customWellnessMap[info.date] = info.customDeadlineWellness.trim();
      } else if (info.customDeadlineWellness !== undefined) {
        delete customWellnessMap[info.date];
      }

      if (info.customDeadlineRpe && info.customDeadlineRpe.trim()) {
        customRpeMap[info.date] = info.customDeadlineRpe.trim();
      } else if (info.customDeadlineRpe !== undefined) {
        delete customRpeMap[info.date];
      }

      dConfig.customDateDeadlines = customMap;
      dConfig.customDateDeadlinesWellness = customWellnessMap;
      dConfig.customDateDeadlinesRpe = customRpeMap;
      saveDeadlineConfig(dConfig);
    }

    if (!skipCloudSync) {
      secureFetch('/api/training-sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'session', info: cleanInfo }),
      }).catch(() => {});
    }
    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao guardar informação de treino:', e);
  }
}

export async function saveTrainingSessionInfoAsync(info: TrainingSessionInfo): Promise<boolean> {
  // Update local storage synchronously first and skip redundant unawaited fetch
  saveTrainingSessionInfo(info, true);
  try {
    const cleanInfo = {
      ...info,
      updatedAt: info.updatedAt || Date.now(),
    };
    if (!cleanInfo.customDeadline || !cleanInfo.customDeadline.trim()) delete cleanInfo.customDeadline;
    if (!cleanInfo.customDeadlineWellness || !cleanInfo.customDeadlineWellness.trim()) delete cleanInfo.customDeadlineWellness;
    if (!cleanInfo.customDeadlineRpe || !cleanInfo.customDeadlineRpe.trim()) delete cleanInfo.customDeadlineRpe;

    const res = await secureFetch('/api/training-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'session', info: cleanInfo }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function syncTrainingSessionsToCloud(sessionsToPush?: Record<string, TrainingSessionInfo>): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const sessions = sessionsToPush || getStoredTrainingSessions();
    const schedule = getStoredCalendarSchedule();
    const weeklyPlanRaw = localStorage.getItem(WEEKLY_PLAN_METADATA_KEY);
    const weeklyPlan = weeklyPlanRaw ? JSON.parse(weeklyPlanRaw) : {};

    const res = await secureFetch('/api/training-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'bulk_sessions',
        sessions,
        schedule,
        weeklyPlan,
      }),
    });
    if (res.ok) {
      dispatchDataUpdatedEvent();
    }
    return res.ok;
  } catch (e) {
    console.error('Erro ao sincronizar sessões para a cloud:', e);
    return false;
  }
}

export interface WeeklyPlanMetadata {
  title?: string;
  notes?: string;
  updatedAt?: number;
}

export const WEEKLY_PLAN_METADATA_KEY = 'femperf_weekly_plan_metadata_v1';

export function getStoredWeeklyPlanMetadata(weekStartDate?: string): WeeklyPlanMetadata {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(WEEKLY_PLAN_METADATA_KEY);
    const map: Record<string, WeeklyPlanMetadata> = raw ? JSON.parse(raw) : {};
    if (weekStartDate && map[weekStartDate]) {
      return map[weekStartDate];
    }
    if (map['__current__']) {
      return map['__current__'];
    }
    return {};
  } catch {
    return {};
  }
}

export function saveWeeklyPlanMetadata(weekStartDate: string | undefined, data: { title?: string; notes?: string }): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(WEEKLY_PLAN_METADATA_KEY);
    const map: Record<string, WeeklyPlanMetadata> = raw ? JSON.parse(raw) : {};
    const key = weekStartDate || '__current__';
    const existing = map[key] || {};
    const updated: WeeklyPlanMetadata = {
      ...existing,
      ...data,
      updatedAt: Date.now(),
    };
    if (weekStartDate) {
      map[weekStartDate] = updated;
    }
    map['__current__'] = updated;
    localStorage.setItem(WEEKLY_PLAN_METADATA_KEY, JSON.stringify(map));

    // Cloud async backup
    secureFetch('/api/training-sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'weekly_plan',
        weekStartDate: key,
        metadata: updated,
      }),
    }).catch(() => {});

    dispatchDataUpdatedEvent();
  } catch (e) {
    console.error('Erro ao guardar metadados do microciclo semanal:', e);
  }
}

export function compressImageFile(file: File, callback: (dataUrl: string) => void): void {
  if (!file || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = (event) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const MAX_SIZE = 350;
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > MAX_SIZE) {
          height = Math.round((height * MAX_SIZE) / width);
          width = MAX_SIZE;
        }
      } else {
        if (height > MAX_SIZE) {
          width = Math.round((width * MAX_SIZE) / height);
          height = MAX_SIZE;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.85);
        callback(compressedDataUrl);
      }
    };
    img.src = event.target?.result as string;
  };
  reader.readAsDataURL(file);
}

// ---------------------------------------------------------------------------
// QUESTIONNAIRE DEADLINES & CUTOFF MANAGEMENT
// ---------------------------------------------------------------------------

export const DEFAULT_DEADLINE_CONFIG: QuestionnaireDeadlinesConfig = {
  enabled: true,
  mode: 'fixed',
  defaultRegularTime: '08:15',
  defaultMatchTime: '12:00',
  relativeMinutesBeforeSession: 60,
  strictBlock: false,
  allowLateWithApproval: false,
  applyToWellness: true,
  applyToRpe: true,
  applyToHydration: false, // Sem limites de horário para pesagem
  wellnessRegularTime: '08:15',
  wellnessMatchTime: '12:00',
  wellnessRelativeMinutesBefore: 60,
  rpeRegularTime: '14:00',
  rpeMatchTime: '18:30',
  rpeRelativeMinutesAfter: 90,
  customDateDeadlines: {},
  customDateDeadlinesWellness: {},
  customDateDeadlinesRpe: {},
  athleteLateAuthorizations: {},
};

export function getStoredDeadlineConfig(): QuestionnaireDeadlinesConfig {
  if (typeof window === 'undefined') return DEFAULT_DEADLINE_CONFIG;
  try {
    const raw = localStorage.getItem(DEADLINE_SETTINGS_KEY);
    if (!raw) return DEFAULT_DEADLINE_CONFIG;
    const parsed = JSON.parse(raw);
    let wellnessMatch = parsed.wellnessMatchTime;
    if (!wellnessMatch || wellnessMatch === '11:00') {
      wellnessMatch = '12:00';
    }
    let rpeMatch = parsed.rpeMatchTime;
    if (!rpeMatch || rpeMatch === '22:00') {
      rpeMatch = '18:30';
    }
    return {
      ...DEFAULT_DEADLINE_CONFIG,
      ...parsed,
      enabled: parsed.enabled !== undefined ? parsed.enabled : true,
      strictBlock: false, // NUNCA bloqueia as atletas
      applyToHydration: false, // Pesagem sempre sem restrição
      applyToWellness: parsed.applyToWellness !== undefined ? parsed.applyToWellness : true,
      applyToRpe: parsed.applyToRpe !== undefined ? parsed.applyToRpe : true,
      wellnessRegularTime: parsed.wellnessRegularTime || '08:15',
      wellnessMatchTime: wellnessMatch,
      rpeRegularTime: parsed.rpeRegularTime || '14:00',
      rpeMatchTime: rpeMatch,
      customDateDeadlines: parsed.customDateDeadlines || {},
      customDateDeadlinesWellness: parsed.customDateDeadlinesWellness || {},
      customDateDeadlinesRpe: parsed.customDateDeadlinesRpe || {},
      athleteLateAuthorizations: parsed.athleteLateAuthorizations || {},
    };
  } catch {
    return DEFAULT_DEADLINE_CONFIG;
  }
}

export function saveDeadlineConfig(config: QuestionnaireDeadlinesConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DEADLINE_SETTINGS_KEY, JSON.stringify(config));
    secureFetch('/api/credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deadlineConfig: config }),
    }).catch(() => {});
    window.dispatchEvent(new Event('femperf_credentials_updated'));
    window.dispatchEvent(new Event('femperf_data_updated'));
  } catch (e) {
    console.error('Erro ao guardar configurações de prazos:', e);
  }
}

export interface EffectiveDeadlineResult {
  hasDeadline: boolean;
  deadlineTime: string; // "HH:mm"
  isMatchDay: boolean;
  isTrainingDay: boolean;
  isRestDay: boolean;
  isCustom: boolean;
  isRelativeToSession: boolean;
  sessionStartTime?: string;
  sourceDescription: string;
}

export function getEffectiveDeadlineForDate(
  dateStr: string,
  questionnaireType: 'wellness' | 'rpe' | 'rpe_gym' | 'hydration' = 'wellness'
): EffectiveDeadlineResult {
  // Pesagem (Pré e Pós-Treino) NUNCA tem restrições de horários
  if (questionnaireType === 'hydration') {
    return {
      hasDeadline: false,
      deadlineTime: '23:59',
      isMatchDay: false,
      isTrainingDay: false,
      isRestDay: false,
      isCustom: false,
      isRelativeToSession: false,
      sourceDescription: 'Sem restrições de horários para Pesagem (Pré e Pós-treino)',
    };
  }

  const config = getStoredDeadlineConfig();

  if (!config.enabled) {
    return {
      hasDeadline: false,
      deadlineTime: '23:59',
      isMatchDay: false,
      isTrainingDay: false,
      isRestDay: false,
      isCustom: false,
      isRelativeToSession: false,
      sourceDescription: 'Sem limites de horário ativos',
    };
  }

  // Check if deadline applies to this questionnaire type
  if (questionnaireType === 'wellness' && !config.applyToWellness) {
    return {
      hasDeadline: false,
      deadlineTime: '23:59',
      isMatchDay: false,
      isTrainingDay: false,
      isRestDay: false,
      isCustom: false,
      isRelativeToSession: false,
      sourceDescription: 'Sem limite ativo para Wellness',
    };
  }
  if ((questionnaireType === 'rpe' || questionnaireType === 'rpe_gym') && !config.applyToRpe) {
    return {
      hasDeadline: false,
      deadlineTime: '23:59',
      isMatchDay: false,
      isTrainingDay: false,
      isRestDay: false,
      isCustom: false,
      isRelativeToSession: false,
      sourceDescription: 'Sem limite ativo para PSE',
    };
  }

  const schedule = getStoredCalendarSchedule();
  const sessions = getStoredTrainingSessions();
  const session = sessions[dateStr];
  const dayType = schedule[dateStr] || session?.dayType || 'training';
  let isMatchDay = dayType === 'match' || session?.dayType === 'match' || session?.matchDayOffset === 'MD';

  if (!isMatchDay) {
    try {
      if (getAllMatches().some((m) => m.matchDate === dateStr)) {
        isMatchDay = true;
      }
    } catch {}
  }

  if (!isMatchDay && typeof window !== 'undefined') {
    try {
      const customMatchesRaw = localStorage.getItem(CUSTOM_MATCHES_STORAGE_KEY);
      if (customMatchesRaw) {
        const customMatches = JSON.parse(customMatchesRaw);
        if (Array.isArray(customMatches) && customMatches.some((m: any) => m.matchDate === dateStr || m.date === dateStr)) {
          isMatchDay = true;
        }
      }
    } catch {}
  }

  const isTrainingDay = !isMatchDay && dayType === 'training';
  const isRestDay = !isMatchDay && dayType === 'rest';

  // 0. PSE Ginásio (Membros Inferiores): o prazo nunca pode ser anterior a gymEndTime + 2h (mínimo 18:00 se sem hora de fim)
  if (questionnaireType === 'rpe_gym') {
    const parseTimeToMin = (t?: string): number | null => {
      if (!t || !t.includes(':')) return null;
      const [h, m] = t.split(':').map(Number);
      if (isNaN(h) || isNaN(m)) return null;
      return h * 60 + m;
    };
    const formatMinToTime = (total: number): string => {
      const clamped = Math.max(0, Math.min(1439, total));
      return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
    };

    const rpeBaseStr =
      (config.customDateDeadlinesRpe && config.customDateDeadlinesRpe[dateStr]) ||
      session?.customDeadlineRpe ||
      (isMatchDay ? (config.rpeMatchTime || '18:30') : (config.rpeRegularTime || '14:00'));
    const rpeBaseMin = parseTimeToMin(rpeBaseStr) ?? 840;

    let gymEndMin = parseTimeToMin(session?.gymEndTime);
    if (gymEndMin === null) {
      const gymStartMin = parseTimeToMin(session?.gymStartTime);
      if (gymStartMin !== null) {
        gymEndMin = gymStartMin + (Number(session?.gymDurationMin) || 60);
      }
    }
    const relAfter = Math.max(120, Number(config.rpeRelativeMinutesAfter) || 120);
    const gymDeadlineMin = gymEndMin !== null ? gymEndMin + relAfter : 18 * 60;
    const finalMin = Math.max(rpeBaseMin, gymDeadlineMin);
    const finalTime = formatMinToTime(finalMin);

    return {
      hasDeadline: true,
      deadlineTime: finalTime,
      isMatchDay,
      isTrainingDay,
      isRestDay,
      isCustom: false,
      isRelativeToSession: gymEndMin !== null,
      sessionStartTime: session?.gymStartTime || session?.startTime,
      sourceDescription:
        gymEndMin !== null
          ? `PSE Ginásio MMII (Fim ${formatMinToTime(gymEndMin)} +${Math.round(relAfter / 60)}h: ${finalTime})`
          : `PSE Ginásio MMII (${finalTime})`,
    };
  }

  // 1. Specific custom deadline for this date and questionnaireType
  let customDeadline: string | undefined = undefined;
  if (questionnaireType === 'wellness') {
    customDeadline =
      (config.customDateDeadlinesWellness && config.customDateDeadlinesWellness[dateStr]) ||
      session?.customDeadlineWellness ||
      (config.customDateDeadlines && config.customDateDeadlines[dateStr]) ||
      session?.customDeadline;
  } else if (questionnaireType === 'rpe') {
    customDeadline =
      (config.customDateDeadlinesRpe && config.customDateDeadlinesRpe[dateStr]) ||
      session?.customDeadlineRpe ||
      (config.customDateDeadlines && config.customDateDeadlines[dateStr]) ||
      session?.customDeadline;
  }

  if (customDeadline && customDeadline.includes(':')) {
    return {
      hasDeadline: true,
      deadlineTime: customDeadline,
      isMatchDay,
      isTrainingDay,
      isRestDay,
      isCustom: true,
      isRelativeToSession: false,
      sessionStartTime: session?.startTime,
      sourceDescription: `Personalizado para ${questionnaireType === 'wellness' ? 'Wellness (Pré)' : 'PSE (Pós)'} (${customDeadline})`,
    };
  }

  // 2. Specific session schedule defined
  // Apenas se o modo configurado for explicitamente 'relative_to_session'. Em modo padrão (fixo), horários de treino NUNCA alteram os prazos padrão regulamentares (08:15 / 14:00).
  const hasSpecificSchedule = Boolean(
    config.mode === 'relative_to_session' &&
    session?.startTime &&
    session.startTime.includes(':')
  );

  if (hasSpecificSchedule && session?.startTime) {
    if (questionnaireType === 'wellness') {
      const [h, m] = session.startTime.split(':').map(Number);
      const sessionMinutes = (h || 0) * 60 + (m || 0);
      const relMin = config.wellnessRelativeMinutesBefore || config.relativeMinutesBeforeSession || 60;
      let targetMin = sessionMinutes - relMin;
      if (targetMin < 0) targetMin = 0;
      const tH = Math.floor(targetMin / 60);
      const tM = targetMin % 60;
      const calcTime = `${String(tH).padStart(2, '0')}:${String(tM).padStart(2, '0')}`;
      return {
        hasDeadline: true,
        deadlineTime: calcTime,
        isMatchDay,
        isTrainingDay,
        isRestDay,
        isCustom: false,
        isRelativeToSession: true,
        sessionStartTime: session.startTime,
        sourceDescription: `Auto ${isMatchDay ? 'Jogo' : 'Treino'} das ${session.startTime} (${relMin}min antes: ${calcTime})`,
      };
    } else if (questionnaireType === 'rpe') {
      const baseTime = session.endTime || session.startTime;
      const [h, m] = baseTime.split(':').map(Number);
      const baseMinutes = (h || 0) * 60 + (m || 0) + (session.endTime ? 0 : 90);
      const relMin = config.rpeRelativeMinutesAfter || 60;
      let targetMin = baseMinutes + relMin;
      if (targetMin > 1439) targetMin = 1439;
      const tH = Math.floor(targetMin / 60);
      const tM = targetMin % 60;
      const calcTime = `${String(tH).padStart(2, '0')}:${String(tM).padStart(2, '0')}`;
      return {
        hasDeadline: true,
        deadlineTime: calcTime,
        isMatchDay,
        isTrainingDay,
        isRestDay,
        isCustom: false,
        isRelativeToSession: true,
        sessionStartTime: session.startTime,
        sourceDescription: `Auto ${isMatchDay ? 'Jogo' : 'Treino'} (Fim ${baseTime} +${relMin}min: ${calcTime})`,
      };
    }
  }

  // 3. Match day fixed logic (Pré-Jogo: 12:00, Pós-Jogo: 18:30)
  if (isMatchDay) {
    let matchTime = '12:00';
    if (questionnaireType === 'wellness') {
      matchTime = config.wellnessMatchTime || config.defaultMatchTime || '12:00';
    } else if (questionnaireType === 'rpe') {
      matchTime = config.rpeMatchTime || '18:30';
    }

    return {
      hasDeadline: true,
      deadlineTime: matchTime,
      isMatchDay: true,
      isTrainingDay: false,
      isRestDay: false,
      isCustom: false,
      isRelativeToSession: false,
      sessionStartTime: session?.startTime,
      sourceDescription: `Dia de Jogo (${matchTime})`,
    };
  }

  // 4. Default regular time (Pré-treino: 08:15, Pós-treino: 14:00)
  let regTime = '08:15';
  if (questionnaireType === 'wellness') {
    regTime = config.wellnessRegularTime || config.defaultRegularTime || '08:15';
  } else if (questionnaireType === 'rpe') {
    regTime = config.rpeRegularTime || '14:00';
  }

  return {
    hasDeadline: true,
    deadlineTime: regTime,
    isMatchDay: false,
    isTrainingDay,
    isRestDay,
    isCustom: false,
    isRelativeToSession: false,
    sessionStartTime: session?.startTime,
    sourceDescription: isRestDay ? `Dia de Folga (${regTime})` : `Horário Limite Regulamentar (${regTime})`,
  };
}

export interface DeadlineCheckResult {
  hasDeadline: boolean;
  isPast: boolean;
  strictBlock: boolean;
  isAuthorizedLate?: boolean;
  allowLateWithApproval?: boolean;
  requireApproval?: boolean;
  deadlineTime: string;
  minutesLeft: number;
  minutesRemaining?: number;
  formattedTimeLeft: string;
  effectiveInfo: EffectiveDeadlineResult;
}

export function isAthleteAuthorizedForLateSubmission(
  athleteId: string,
  dateStr?: string,
  questionnaireType: 'wellness' | 'rpe' | 'rpe_gym' | 'hydration' = 'wellness'
): boolean {
  if (!athleteId) return false;
  const config = getStoredDeadlineConfig();
  const auths = config.athleteLateAuthorizations || {};
  const matchesType = (authType?: string) =>
    !authType ||
    authType === 'all' ||
    authType === questionnaireType ||
    (questionnaireType === 'rpe_gym' && authType === 'rpe');

  // 1. Check date-specific authorization: `${athleteId}_${dateStr}`
  if (dateStr) {
    const dateKey = `${athleteId}_${dateStr}`;
    const dateAuth = auths[dateKey];
    if (dateAuth && matchesType(dateAuth.questionnaireType)) {
      return true;
    }
  }

  // 2. Check permanent / general authorization: athleteId
  const permAuth = auths[athleteId];
  if (permAuth) {
    if ((!permAuth.date || !dateStr || permAuth.date === dateStr) && matchesType(permAuth.questionnaireType)) {
      return true;
    }
  }

  return false;
}

export function grantAthleteLateAuthorization(
  athleteId: string,
  athleteName: string,
  dateStr?: string,
  questionnaireType: 'all' | 'wellness' | 'rpe' | 'hydration' = 'all'
): void {
  const config = getStoredDeadlineConfig();
  const auths = { ...(config.athleteLateAuthorizations || {}) };
  const key = dateStr ? `${athleteId}_${dateStr}` : athleteId;

  auths[key] = {
    athleteId,
    athleteName,
    date: dateStr || undefined,
    questionnaireType,
    grantedAt: new Date().toISOString(),
    grantedBy: 'Admin',
  };

  config.athleteLateAuthorizations = auths;
  saveDeadlineConfig(config);
}

export function revokeAthleteLateAuthorization(
  athleteId: string,
  dateStr?: string
): void {
  const config = getStoredDeadlineConfig();
  const auths = { ...(config.athleteLateAuthorizations || {}) };

  if (dateStr) {
    delete auths[`${athleteId}_${dateStr}`];
  }
  delete auths[athleteId];

  config.athleteLateAuthorizations = auths;
  saveDeadlineConfig(config);
}

export function getAllAthleteLateAuthorizations(): LateSubmissionAuthorization[] {
  const config = getStoredDeadlineConfig();
  const auths = config.athleteLateAuthorizations || {};
  return Object.values(auths);
}

export function isSubmissionPastDeadline(
  dateStr: string,
  questionnaireType: 'wellness' | 'rpe' | 'rpe_gym' | 'hydration' = 'wellness',
  athleteId?: string
): DeadlineCheckResult {
  // Pesagem (Pré e Pós-Treino) NUNCA tem restrições de horários
  if (questionnaireType === 'hydration') {
    return {
      hasDeadline: false,
      isPast: false,
      strictBlock: false,
      isAuthorizedLate: false,
      allowLateWithApproval: false,
      requireApproval: false,
      deadlineTime: '23:59',
      minutesLeft: 9999,
      minutesRemaining: 9999,
      formattedTimeLeft: 'Sem limite de horário',
      effectiveInfo: {
        hasDeadline: false,
        deadlineTime: '23:59',
        isMatchDay: false,
        isTrainingDay: false,
        isRestDay: false,
        isCustom: false,
        isRelativeToSession: false,
        sourceDescription: 'Sem restrições de horários para Pesagem (Pré e Pós-treino)',
      },
    };
  }

  const config = getStoredDeadlineConfig();
  const effective = getEffectiveDeadlineForDate(dateStr, questionnaireType);

  // Check if this specific athlete is authorized by the coach to submit late
  const isAuthorized = Boolean(athleteId && isAthleteAuthorizedForLateSubmission(athleteId, dateStr, questionnaireType));

  // Em conformidade com a regra definida:
  // NUNCA bloqueia as atletas de preencher (strictBlock é false).
  // Não requer aprovação prévia para conseguir submeter (requireApproval é false).
  // A submissão é sempre permitida e imediata, ficando registada com atraso/multa se for após a hora limite.
  const strictBlock = false;
  const allowLateWithApproval = false;
  const requireApproval = false;

  if (!config.enabled || !effective.hasDeadline) {
    return {
      hasDeadline: false,
      isPast: false,
      strictBlock: false,
      isAuthorizedLate: isAuthorized,
      allowLateWithApproval: false,
      requireApproval: false,
      deadlineTime: effective.deadlineTime || '23:59',
      minutesLeft: 9999,
      minutesRemaining: 9999,
      formattedTimeLeft: '',
      effectiveInfo: effective,
    };
  }

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  // If target date is in the past (e.g. yesterday), it is past deadline
  if (dateStr < todayStr) {
    return {
      hasDeadline: true,
      isPast: true,
      strictBlock: false,
      isAuthorizedLate: isAuthorized,
      allowLateWithApproval: false,
      requireApproval: false,
      deadlineTime: effective.deadlineTime,
      minutesLeft: -1,
      minutesRemaining: -1,
      formattedTimeLeft: isAuthorized ? 'Autorizada pelo Treinador' : 'Prazo Expirado',
      effectiveInfo: effective,
    };
  }

  // If target date is in the future, it is not past deadline yet
  if (dateStr > todayStr) {
    return {
      hasDeadline: true,
      isPast: false,
      strictBlock: false,
      isAuthorizedLate: isAuthorized,
      allowLateWithApproval: false,
      requireApproval: false,
      deadlineTime: effective.deadlineTime,
      minutesLeft: 9999,
      minutesRemaining: 9999,
      formattedTimeLeft: `Até às ${effective.deadlineTime}`,
      effectiveInfo: effective,
    };
  }

  // Target date is today: compare current time HH:mm with effective.deadlineTime
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const [dH, dM] = effective.deadlineTime.split(':').map(Number);
  const deadlineMinutes = (dH || 0) * 60 + (dM || 0);

  const diff = deadlineMinutes - currentMinutes;
  const isPast = diff <= 0;

  let formattedTimeLeft = '';
  if (isPast) {
    formattedTimeLeft = isAuthorized ? 'Autorizada pelo Treinador' : `Atraso (Limite era às ${effective.deadlineTime})`;
  } else if (diff < 60) {
    formattedTimeLeft = `restam ${diff} min`;
  } else {
    const hLeft = Math.floor(diff / 60);
    const mLeft = diff % 60;
    formattedTimeLeft = mLeft > 0 ? `restam ${hLeft}h ${mLeft}m` : `restam ${hLeft}h`;
  }

  return {
    hasDeadline: true,
    isPast,
    strictBlock: false,
    isAuthorizedLate: isAuthorized,
    allowLateWithApproval: false,
    requireApproval: false,
    deadlineTime: effective.deadlineTime,
    minutesLeft: diff,
    minutesRemaining: diff,
    formattedTimeLeft,
    effectiveInfo: effective,
  };
}

export function approveWellnessSubmission(entryId: string, reviewer = 'Treinador', keepFine = false): void {
  const list = getWellnessLocally();
  const index = list.findIndex((w) => w.id === entryId);
  if (index !== -1) {
    list[index].approvalStatus = 'approved';
    list[index].keepFine = keepFine;
    list[index].reviewedAt = new Date().toISOString();
    list[index].reviewedBy = reviewer;
    saveWellnessLocally(list[index]);
  }
}

export function rejectWellnessSubmission(entryId: string, reviewer = 'Treinador'): void {
  const list = getWellnessLocally();
  const index = list.findIndex((w) => w.id === entryId);
  if (index !== -1) {
    list[index].approvalStatus = 'rejected';
    list[index].reviewedAt = new Date().toISOString();
    list[index].reviewedBy = reviewer;
    saveWellnessLocally(list[index]);
  }
}

export function approveRPESubmission(entryId: string, reviewer = 'Treinador', keepFine = false): void {
  const list = getRPELocally();
  const index = list.findIndex((r) => r.id === entryId);
  if (index !== -1) {
    list[index].approvalStatus = 'approved';
    list[index].keepFine = keepFine;
    list[index].reviewedAt = new Date().toISOString();
    list[index].reviewedBy = reviewer;
    saveRPELocally(list[index]);
  }
}

export function rejectRPESubmission(entryId: string, reviewer = 'Treinador'): void {
  const list = getRPELocally();
  const index = list.findIndex((r) => r.id === entryId);
  if (index !== -1) {
    list[index].approvalStatus = 'rejected';
    list[index].reviewedAt = new Date().toISOString();
    list[index].reviewedBy = reviewer;
    saveRPELocally(list[index]);
  }
}

export function approveAllPendingSubmissions(dateStr?: string, reviewer = 'Treinador', keepFine = false): void {
  const wList = getWellnessLocally();
  wList.forEach((w) => {
    if (w.approvalStatus === 'pending' && (!dateStr || w.date === dateStr)) {
      w.approvalStatus = 'approved';
      w.keepFine = keepFine;
      w.reviewedAt = new Date().toISOString();
      w.reviewedBy = reviewer;
      saveWellnessLocally(w);
    }
  });

  const rList = getRPELocally();
  rList.forEach((r) => {
    if (r.approvalStatus === 'pending' && (!dateStr || r.date === dateStr)) {
      r.approvalStatus = 'approved';
      r.keepFine = keepFine;
      r.reviewedAt = new Date().toISOString();
      r.reviewedBy = reviewer;
      saveRPELocally(r);
    }
  });
}

export function formatSubmissionTime(dateOrIso?: string): string {
  if (!dateOrIso) return '-';
  const str = dateOrIso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return '-';
  }
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(str)) {
    return str.substring(0, 5);
  }
  try {
    const d = new Date(str);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '-';
  }
}

