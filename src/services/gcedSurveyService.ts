import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  AcademicTermConfig,
  DetectedTermClass,
  GcedDatabaseExportPayload,
  GcedSurveyDatabaseState,
  OneTimeCode,
  Survey,
  SurveyLecturer,
  SurveySubmission,
} from '../types/gcedSurvey';
import {
  AVATAR_COLORS,
  createDefaultStudentFeedbackQuestions,
  formatLecturerTeacherOption,
  generateRandomAccessCode,
  migrateSurvey,
  PROGRAM_INFO,
  slugifyId,
} from '../utils/gcedSurvey/questionTemplates';
import {
  DEFAULT_TERM_CONFIG,
  formatSemesterYearToMmmYy,
  formatSurveyTerm,
  normalizeSeasonName,
  normalizeSurveyHalf,
} from '../utils/gcedSurvey/termFormat';
import { loadCorePeopleAsLecturerRows } from './coreAcademicService';
import { isLegacyTablesHidden, recordBlockedLegacyRead } from './legacyHideConfig';
import {
  buildDbLecturerLookup,
  DbLecturerRow,
  normalizeLocalUser,
} from '../utils/gcedSurvey/dbSync';
import { fetchAll } from '../utils/supabaseLoader';

interface AppSettingsRow {
  id: string;
  program_title: string;
  program_subtitle: string;
  current_term: AcademicTermConfig;
  updated_at: string;
}

interface LecturerRow {
  id: string;
  name: string;
  email: string | null;
  department: string;
  avatar_color: string;
  created_at?: string;
  updated_at?: string;
}

interface SurveyRow {
  id: string;
  type: 'student_feedback' | 'classroom_observation';
  template: 'gced_standard' | 'vovinam' | null;
  title: string;
  description: string;
  class_id: string;
  badge: string | null;
  module_questions: Survey['moduleQuestions'];
  lecturer_questions: Survey['lecturerQuestions'];
  observation_teacher_options: string[] | null;
  observation_class_options: string[] | null;
  access_code: string;
  access_code_mode: 'shared' | 'one_time';
  one_time_codes: OneTimeCode[];
  is_active: boolean;
  open_from: string | null;
  open_until: string | null;
  semester?: string | null;
  year?: number | null;
  half?: string | null;
  created_at: string;
  updated_at: string;
}

interface SurveyLecturerRow {
  survey_id: string;
  lecturer_id: string;
  sort_order: number;
  lecturer_name?: string | null;
  lecturer_email?: string | null;
  local_user?: string | null;
  department?: string | null;
}

interface SubmissionRow {
  id?: string;
  confirmation_code: string;
  submitted_at: string;
  survey_id: string | null;
  survey_title: string | null;
  survey_type: 'student_feedback' | 'classroom_observation';
  survey_template: 'gced_standard' | 'vovinam' | null;
  class_id: string;
  semester?: string | null;
  year?: number | null;
  half?: string | null;
  module_feedback: SurveySubmission['moduleFeedback'];
  module_answers: Record<string, number | string> | null;
  lecturer_feedback: SurveySubmission['lecturerFeedback'];
  lecturer_answers: Record<string, Record<string, number | string>> | null;
  observation_metadata: SurveySubmission['observationMetadata'] | null;
}

function mapLecturerRow(row: LecturerRow): SurveyLecturer {
  return {
    id: row.id,
    name: row.name,
    email: row.email || undefined,
    department: row.department || 'Global Citizenship Education',
    avatarColor: row.avatar_color || '#002D72',
  };
}

function toLecturerRow(lec: SurveyLecturer): LecturerRow {
  return {
    id: lec.id,
    name: lec.name.trim(),
    email: lec.email?.trim() || null,
    department: lec.department?.trim() || 'Global Citizenship Education',
    avatar_color: lec.avatarColor || '#002D72',
  };
}

function mapSurveyRow(
  row: SurveyRow,
  lecturerIds: string[],
  fallbackTerm: AcademicTermConfig = DEFAULT_TERM_CONFIG
): Survey {
  return migrateSurvey(
    {
      id: row.id,
      type: row.type,
      template: row.template || undefined,
      title: row.title,
      description: row.description || '',
      classId: row.class_id,
      badge: row.badge || undefined,
      lecturers: lecturerIds,
      moduleQuestions: Array.isArray(row.module_questions) ? row.module_questions : [],
      lecturerQuestions: Array.isArray(row.lecturer_questions) ? row.lecturer_questions : [],
      observationTeacherOptions: row.observation_teacher_options || undefined,
      observationClassOptions: row.observation_class_options || undefined,
      accessCode: row.access_code,
      accessCodeMode: row.access_code_mode || 'shared',
      oneTimeCodes: Array.isArray(row.one_time_codes) ? row.one_time_codes : [],
      isActive: row.is_active,
      openFrom: row.open_from || undefined,
      openUntil: row.open_until || undefined,
      semester: row.semester || undefined,
      year: typeof row.year === 'number' ? row.year : undefined,
      half: row.half !== undefined && row.half !== null ? row.half : undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    fallbackTerm
  );
}

function toSurveyRow(
  survey: Survey,
  fallbackTerm: AcademicTermConfig = DEFAULT_TERM_CONFIG
): SurveyRow {
  const migrated = migrateSurvey(survey, fallbackTerm);
  return {
    id: migrated.id,
    type: migrated.type,
    template:
      migrated.type === 'student_feedback' ? migrated.template || 'gced_standard' : null,
    title: migrated.title,
    description: migrated.description || '',
    class_id: migrated.classId,
    badge: migrated.badge || null,
    module_questions: migrated.moduleQuestions,
    lecturer_questions: migrated.lecturerQuestions,
    observation_teacher_options: migrated.observationTeacherOptions || null,
    observation_class_options: migrated.observationClassOptions || null,
    access_code: migrated.accessCode,
    access_code_mode: migrated.accessCodeMode || 'shared',
    one_time_codes: migrated.oneTimeCodes || [],
    is_active: migrated.isActive,
    open_from: migrated.openFrom || null,
    open_until: migrated.openUntil || null,
    semester: normalizeSeasonName(migrated.semester || fallbackTerm.season),
    year: migrated.year ?? fallbackTerm.year,
    half: normalizeSurveyHalf(migrated.half ?? fallbackTerm.half),
    created_at: migrated.createdAt,
    updated_at: migrated.updatedAt,
  };
}

function mapSubmissionRow(
  row: SubmissionRow,
  surveyMap: Map<string, Survey>,
  fallbackTerm: AcademicTermConfig = DEFAULT_TERM_CONFIG
): SurveySubmission {
  const linkedSurvey = row.survey_id ? surveyMap.get(row.survey_id) : undefined;
  return {
    id: row.id || undefined,
    confirmationCode: row.confirmation_code,
    submittedAt: row.submitted_at,
    surveyId: row.survey_id || undefined,
    surveyTitle: row.survey_title || undefined,
    surveyType: row.survey_type || 'student_feedback',
    surveyTemplate: row.survey_template || undefined,
    classId: row.class_id,
    semester: normalizeSeasonName(row.semester || linkedSurvey?.semester || fallbackTerm.season),
    year:
      typeof row.year === 'number'
        ? row.year
        : linkedSurvey?.year ?? fallbackTerm.year,
    half: normalizeSurveyHalf(
      row.half !== undefined && row.half !== null
        ? row.half
        : linkedSurvey?.half ?? fallbackTerm.half
    ),
    moduleFeedback: row.module_feedback,
    moduleAnswers: row.module_answers || undefined,
    lecturerFeedback: row.lecturer_feedback || {},
    lecturerAnswers: row.lecturer_answers || undefined,
    observationMetadata: row.observation_metadata || undefined,
    isOnlineSynced: true,
  };
}

function isMissingTableError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  return /(relation|table).*does not exist|could not find the table.*schema cache/i.test(
    error.message || ''
  );
}

function isMissingJoinSnapshotColumnError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === '42703' || error.code === 'PGRST204') {
    return /\b(lecturer_name|lecturer_email|local_user|department)\b/i.test(
      error.message || ''
    );
  }
  return (
    /\b(lecturer_name|lecturer_email|local_user|department)\b/i.test(error.message || '') &&
    /(column|schema cache)/i.test(error.message || '')
  );
}

function isMissingTermColumnError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === '42703' || error.code === 'PGRST204') {
    return /\b(semester|year|half)\b/i.test(error.message || '');
  }
  return (
    /\b(semester|year|half)\b/i.test(error.message || '') &&
    /(column|schema cache)/i.test(error.message || '')
  );
}

function stripTermColumns<T extends object>(row: T): Omit<T, 'semester' | 'year' | 'half'> {
  const copy = { ...row } as Record<string, unknown>;
  delete copy.semester;
  delete copy.year;
  delete copy.half;
  return copy as Omit<T, 'semester' | 'year' | 'half'>;
}

async function syncSurveyLecturersJoin(
  surveyId: string,
  lecturerIds: string[],
  lecturerLookup?: Map<string, SurveyLecturer>,
  validLecturerIds?: Set<string>
): Promise<void> {
  const { error: delErr } = await supabase
    .from('gced_survey_form_lecturers')
    .delete()
    .eq('survey_id', surveyId);
  if (delErr) throw delErr;

  const uniqueOrdered: string[] = [];
  for (const lid of lecturerIds) {
    if (!uniqueOrdered.includes(lid)) {
      if (!validLecturerIds || validLecturerIds.has(lid)) {
        uniqueOrdered.push(lid);
      }
    }
  }

  if (uniqueOrdered.length === 0) return;

  const richRows: SurveyLecturerRow[] = uniqueOrdered.map((lecturerId, idx) => {
    const lec = lecturerLookup?.get(lecturerId);
    return {
      survey_id: surveyId,
      lecturer_id: lecturerId,
      sort_order: idx,
      lecturer_name: lec?.name || null,
      lecturer_email: lec?.email || null,
      local_user: lec?.localUser || null,
      department: lec?.department || null,
    };
  });

  let { error: insErr } = await supabase
    .from('gced_survey_form_lecturers')
    .insert(richRows);

  if (isMissingJoinSnapshotColumnError(insErr)) {
    const basicRows: SurveyLecturerRow[] = uniqueOrdered.map((lecturerId, idx) => ({
      survey_id: surveyId,
      lecturer_id: lecturerId,
      sort_order: idx,
    }));
    ({ error: insErr } = await supabase
      .from('gced_survey_form_lecturers')
      .insert(basicRows));
  }
  if (insErr) throw insErr;
}

export async function loadGcedSurveyState(): Promise<GcedSurveyDatabaseState> {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase chưa được cấu hình trong hệ thống.');
  }

  const [settingsRes, lecturersRes, surveysRes, linksRes, submissionsRows, dbLecturerRes] =
    await Promise.all([
      supabase.from('gced_survey_settings').select('*').eq('id', 'global').maybeSingle(),
      supabase
        .from('gced_survey_lecturers')
        .select('*')
        .order('created_at', { ascending: true }),
      supabase
        .from('gced_survey_forms')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase
        .from('gced_survey_form_lecturers')
        .select('*')
        .order('sort_order', { ascending: true }),
      fetchAll<SubmissionRow>((from, to) =>
        supabase
          .from('gced_survey_submissions')
          .select('*')
          .order('submitted_at', { ascending: false })
          .range(from, to)
      ),
      loadCorePeopleAsLecturerRows().then(async (res) => {
        if (res.rows.length > 0) return { data: res.rows, error: null };
        if (isLegacyTablesHidden()) {
          recordBlockedLegacyRead('lecturer', 'gcedSurveyService');
          return { data: [], error: null };
        }
        return supabase.from('lecturer').select('*');
      }),
    ]);

  if (settingsRes.error) throw settingsRes.error;
  if (lecturersRes.error && !isMissingTableError(lecturersRes.error)) {
    throw lecturersRes.error;
  }
  if (surveysRes.error) throw surveysRes.error;
  if (linksRes.error) throw linksRes.error;

  const settings = settingsRes.data as AppSettingsRow | null;
  const resolvedTerm: AcademicTermConfig = settings?.current_term
    ? {
        ...DEFAULT_TERM_CONFIG,
        ...settings.current_term,
        season: normalizeSeasonName(settings.current_term.season || DEFAULT_TERM_CONFIG.season),
        half: normalizeSurveyHalf(settings.current_term.half ?? DEFAULT_TERM_CONFIG.half),
      }
    : { ...DEFAULT_TERM_CONFIG };

  const dbLecturerLookup = buildDbLecturerLookup(
    ((dbLecturerRes.error ? [] : dbLecturerRes.data) || []) as DbLecturerRow[]
  );

  const lecturerMap = new Map<string, SurveyLecturer>();
  if (!lecturersRes.error) {
    ((lecturersRes.data || []) as LecturerRow[]).forEach((row) => {
      const mapped = mapLecturerRow(row);
      lecturerMap.set(mapped.id, mapped);
    });
  }

  const linksBySurvey = new Map<string, string[]>();
  ((linksRes.data || []) as SurveyLecturerRow[]).forEach((link, idx) => {
    const arr = linksBySurvey.get(link.survey_id) || [];
    arr.push(link.lecturer_id);
    linksBySurvey.set(link.survey_id, arr);

    // Ensure assigned lecturer resolves even if `gced_survey_lecturers` is empty or dropped
    if (!lecturerMap.has(link.lecturer_id)) {
      const handleCandidate = normalizeLocalUser(
        link.local_user || link.lecturer_id.replace(/^lec-/, '')
      );
      const fromDb = handleCandidate ? dbLecturerLookup.get(handleCandidate) : undefined;
      const name =
        fromDb?.fullName ||
        link.lecturer_name?.trim() ||
        handleCandidate ||
        link.lecturer_id;

      lecturerMap.set(link.lecturer_id, {
        id: link.lecturer_id,
        name,
        email: fromDb?.email || link.lecturer_email || undefined,
        department:
          fromDb?.department || link.department || 'Global Citizenship Education',
        major: fromDb?.major,
        avatarColor: AVATAR_COLORS[idx % AVATAR_COLORS.length],
        localUser: fromDb?.localUser || handleCandidate || undefined,
        source: 'database',
      });
    }
  });

  const lecturers = Array.from(lecturerMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'vi')
  );

  const surveys = ((surveysRes.data || []) as SurveyRow[]).map((row) =>
    mapSurveyRow(row, linksBySurvey.get(row.id) || [], resolvedTerm)
  );
  const surveyMap = new Map(surveys.map((s) => [s.id, s]));

  const submissions = submissionsRows.map((row) =>
    mapSubmissionRow(row, surveyMap, resolvedTerm)
  );

  return {
    lecturers,
    surveys,
    submissions,
    programTitle: settings?.program_title || PROGRAM_INFO.title,
    programSubtitle:
      settings?.program_subtitle ||
      `Global Citizenship Education Program – ${PROGRAM_INFO.institution} (${PROGRAM_INFO.campus})`,
    currentTerm: resolvedTerm,
  };
}

export async function upsertSurveyLecturer(lecturer: SurveyLecturer): Promise<SurveyLecturer> {
  const clean: SurveyLecturer = {
    id: lecturer.id,
    name: lecturer.name.trim(),
    email: lecturer.email?.trim() || undefined,
    department: lecturer.department?.trim() || 'Global Citizenship Education',
    avatarColor: lecturer.avatarColor || '#002D72',
    localUser: lecturer.localUser,
    source: lecturer.source,
  };

  const { error } = await supabase
    .from('gced_survey_lecturers')
    .upsert(toLecturerRow(clean), { onConflict: 'id' });
  if (error && !isMissingTableError(error)) throw error;
  return clean;
}

export async function upsertSurveyLecturersBatch(lecturers: SurveyLecturer[]): Promise<void> {
  if (lecturers.length === 0) return;
  const rows = lecturers.map(toLecturerRow);
  const { error } = await supabase
    .from('gced_survey_lecturers')
    .upsert(rows, { onConflict: 'id' });
  if (error && !isMissingTableError(error)) throw error;
}

export async function deleteSurveyLecturer(lecturerId: string): Promise<void> {
  const { error } = await supabase
    .from('gced_survey_lecturers')
    .delete()
    .eq('id', lecturerId);
  if (error && !isMissingTableError(error)) throw error;
}

export async function upsertSurveyForm(
  survey: Survey,
  fallbackTerm: AcademicTermConfig = DEFAULT_TERM_CONFIG,
  lecturerPool: SurveyLecturer[] = []
): Promise<Survey> {
  const clean = migrateSurvey(survey, fallbackTerm);
  const row = toSurveyRow(clean, fallbackTerm);

  let { error } = await supabase
    .from('gced_survey_forms')
    .upsert(row, { onConflict: 'id' });

  if (isMissingTermColumnError(error)) {
    ({ error } = await supabase
      .from('gced_survey_forms')
      .upsert(stripTermColumns(row), { onConflict: 'id' }));
  }
  if (error) throw error;

  const lecturerPoolMap = new Map(lecturerPool.map((l) => [l.id, l]));
  const assignedToMirror = clean.lecturers
    .map((id) => lecturerPoolMap.get(id))
    .filter((l): l is SurveyLecturer => Boolean(l));

  // Best-effort sync to gced_survey_lecturers if the table exists (keeps external Student View compatible; ignored if dropped)
  if (assignedToMirror.length > 0) {
    await upsertSurveyLecturersBatch(assignedToMirror);
  }

  const { data: lecRows, error: lecErr } = await supabase
    .from('gced_survey_lecturers')
    .select('id');

  let validSet: Set<string> | undefined;
  if (lecErr) {
    if (!isMissingTableError(lecErr)) throw lecErr;
    // Table has been retired/dropped -> save all assigned lecturer IDs directly in join table
    validSet = undefined;
  } else {
    validSet = new Set(((lecRows || []) as { id: string }[]).map((r) => r.id));
  }

  await syncSurveyLecturersJoin(clean.id, clean.lecturers, lecturerPoolMap, validSet);
  return clean;
}

export async function deleteSurveyForm(surveyId: string): Promise<void> {
  const { error } = await supabase
    .from('gced_survey_forms')
    .delete()
    .eq('id', surveyId);
  if (error) throw error;
}

export async function updateCurrentTermConfig(
  state: GcedSurveyDatabaseState,
  patch: Partial<AcademicTermConfig>
): Promise<AcademicTermConfig> {
  const nextTerm: AcademicTermConfig = {
    ...state.currentTerm,
    ...patch,
    season: normalizeSeasonName(patch.season ?? state.currentTerm.season),
    half: normalizeSurveyHalf(patch.half !== undefined ? patch.half : state.currentTerm.half),
  };

  const { error } = await supabase.from('gced_survey_settings').upsert(
    {
      id: 'global',
      program_title: state.programTitle,
      program_subtitle: state.programSubtitle,
      current_term: nextTerm,
    },
    { onConflict: 'id' }
  );
  if (error) throw error;
  return nextTerm;
}

export async function clearAllSurveySubmissions(): Promise<void> {
  const { error } = await supabase
    .from('gced_survey_submissions')
    .delete()
    .neq('confirmation_code', '__never__');
  if (error) throw error;
}

export async function deleteSurveySubmission(
  submission: Pick<SurveySubmission, 'id' | 'confirmationCode'>
): Promise<void> {
  const query = supabase.from('gced_survey_submissions').delete();
  const { error } = submission.id
    ? await query.eq('id', submission.id)
    : await query.eq('confirmation_code', submission.confirmationCode);
  if (error) throw error;
}

/**
 * Syncs selected classes detected from `sched_list` + `course_list` + `lecturer` into:
 * 1) `gced_survey_lecturers` (ensuring FK targets exist with full names & emails)
 * 2) `gced_survey_forms` (creates missing surveys or updates lecturer assignments & titles)
 * 3) `gced_survey_form_lecturers` (ordered lecturer list per class)
 * 4) Optionally updates any `classroom_observation` surveys in that term with detected classes & teachers.
 */
export async function syncDetectedTermClasses(params: {
  selectedClasses: DetectedTermClass[];
  existingSurveys: Survey[];
  existingLecturers: SurveyLecturer[];
  fallbackTerm: AcademicTermConfig;
  syncObservationOptions?: boolean;
}): Promise<{
  createdCount: number;
  updatedCount: number;
  syncedLecturersCount: number;
}> {
  const {
    selectedClasses,
    existingSurveys,
    existingLecturers,
    fallbackTerm,
    syncObservationOptions = true,
  } = params;

  const lecturerToUpsertMap = new Map<string, SurveyLecturer>();
  const existingLecMap = new Map(existingLecturers.map((l) => [l.id, l]));
  let colorIdx = existingLecturers.length;

  for (const cls of selectedClasses) {
    for (const resolved of cls.lecturers) {
      const id = resolved.suggestedSurveyLecturerId;
      if (lecturerToUpsertMap.has(id)) continue;
      const existing = existingLecMap.get(id);
      lecturerToUpsertMap.set(id, {
        id,
        name: resolved.fullName,
        email: resolved.email || existing?.email,
        department: resolved.department || existing?.department || 'Global Citizenship Education',
        avatarColor: existing?.avatarColor || AVATAR_COLORS[colorIdx % AVATAR_COLORS.length],
        localUser: resolved.localUser,
        source: 'database',
      });
      colorIdx++;
    }
  }

  const lecturersToSave = Array.from(lecturerToUpsertMap.values());
  if (lecturersToSave.length > 0) {
    await upsertSurveyLecturersBatch(lecturersToSave);
  }

  let createdCount = 0;
  let updatedCount = 0;
  const now = new Date().toISOString();

  for (const cls of selectedClasses) {
    const existing = cls.existingSurveyId
      ? existingSurveys.find((s) => s.id === cls.existingSurveyId)
      : undefined;
    const assignedIds = cls.lecturers.map((l) => l.suggestedSurveyLecturerId);

    if (existing) {
      const updatedSurvey: Survey = {
        ...existing,
        lecturers: assignedIds,
        semester: cls.semester,
        year: cls.year,
        half: existing.half ?? cls.half ?? '',
        updatedAt: now,
      };
      await upsertSurveyForm(updatedSurvey, fallbackTerm, lecturersToSave);
      updatedCount++;
    } else {
      const templates = createDefaultStudentFeedbackQuestions(cls.template);
      const termTag = slugifyId(formatSemesterYearToMmmYy(cls.semester, cls.year));
      const newId = `survey-${slugifyId(cls.classId)}-${termTag || Date.now().toString(36)}`;
      const newSurvey: Survey = {
        id: newId,
        type: 'student_feedback',
        template: cls.template,
        title: cls.subjectName || cls.classId,
        description:
          cls.template === 'vovinam'
            ? 'Student learning experience & teaching performance feedback for Vovinam classes.'
            : `Student learning experience & teaching evaluation for ${cls.classId}.`,
        classId: cls.classId,
        badge:
          cls.template === 'vovinam'
            ? 'Vovinam'
            : formatSemesterYearToMmmYy(cls.semester, cls.year),
        lecturers: assignedIds,
        moduleQuestions: templates.moduleQuestions.map((q) => ({ ...q })),
        lecturerQuestions: templates.lecturerQuestions.map((q) => ({ ...q })),
        accessCode: generateRandomAccessCode(cls.classId),
        accessCodeMode: 'shared',
        oneTimeCodes: [],
        isActive: true,
        semester: cls.semester,
        year: cls.year,
        half: cls.half || '',
        createdAt: now,
        updatedAt: now,
      };
      await upsertSurveyForm(newSurvey, fallbackTerm, lecturersToSave);
      createdCount++;
    }
  }

  // Also sync any Classroom Observation survey in the same term (by semester + year, ignoring display half)
  if (syncObservationOptions && selectedClasses.length > 0) {
    const targetSem = normalizeSeasonName(selectedClasses[0].semester).toLowerCase();
    const targetYr = selectedClasses[0].year;

    const obsSurveys = existingSurveys.filter((s) => {
      if (s.type !== 'classroom_observation') return false;
      const sSem = normalizeSeasonName(s.semester).toLowerCase();
      return sSem === targetSem && s.year === targetYr;
    });

    const detectedClassOptions = Array.from(
      new Set(selectedClasses.map((c) => c.classId))
    ).sort();
    const detectedTeacherOptions = Array.from(
      new Set(
        selectedClasses.flatMap((c) =>
          c.lecturers.map((l) => formatLecturerTeacherOption(l.fullName, l.email))
        )
      )
    ).sort();

    for (const obs of obsSurveys) {
      const mergedClasses = Array.from(
        new Set([...(obs.observationClassOptions || []), ...detectedClassOptions])
      );
      const mergedTeachers = Array.from(
        new Set([...(obs.observationTeacherOptions || []), ...detectedTeacherOptions])
      );
      await upsertSurveyForm(
        {
          ...obs,
          observationClassOptions: mergedClasses,
          observationTeacherOptions: mergedTeachers,
          updatedAt: now,
        },
        fallbackTerm
      );
    }
  }

  return {
    createdCount,
    updatedCount,
    syncedLecturersCount: lecturersToSave.length,
  };
}

function csvEscape(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportSubmissionsToCsv(
  submissions: SurveySubmission[],
  surveysById?: Map<string, Survey>
): string {
  const baseHeaders = [
    'Confirmation Code',
    'Submitted At',
    'Term',
    'Survey Type',
    'Survey Template',
    'Class ID',
    'Survey Title',
    'Observed Teacher',
    'Observed Class',
  ];

  const moduleKeys = new Set<string>();
  const lecturerNames = new Set<string>();
  const lecturerCriteriaByName = new Map<string, Set<string>>();

  submissions.forEach((sub) => {
    Object.keys(sub.moduleAnswers || sub.moduleFeedback || {}).forEach((k) =>
      moduleKeys.add(k)
    );
    Object.entries(sub.lecturerFeedback || {}).forEach(([lecName, scores]) => {
      lecturerNames.add(lecName);
      if (!lecturerCriteriaByName.has(lecName)) {
        lecturerCriteriaByName.set(lecName, new Set());
      }
      Object.keys(scores || {}).forEach((crit) =>
        lecturerCriteriaByName.get(lecName)!.add(crit)
      );
    });
  });

  const moduleHeaderList = Array.from(moduleKeys);
  const lecturerHeaderList: { label: string; lecturer: string; key: string }[] = [];
  Array.from(lecturerNames).forEach((lec) => {
    const keys = Array.from(lecturerCriteriaByName.get(lec) || []);
    keys.forEach((k) => {
      lecturerHeaderList.push({
        label: `${lec} - ${k}`,
        lecturer: lec,
        key: k,
      });
    });
  });

  const allHeaders = [
    ...baseHeaders,
    ...moduleHeaderList.map((k) => `Module/Criteria: ${k}`),
    ...lecturerHeaderList.map((item) => item.label),
  ];

  const rows = submissions.map((sub) => {
    const linked = sub.surveyId ? surveysById?.get(sub.surveyId) : undefined;
    const termFormatted = formatSurveyTerm(
      sub.semester || linked?.semester,
      sub.year ?? linked?.year,
      sub.half !== undefined ? sub.half : linked?.half
    );
    const modData = { ...(sub.moduleFeedback || {}), ...(sub.moduleAnswers || {}) };
    return [
      sub.confirmationCode,
      sub.submittedAt,
      termFormatted,
      sub.surveyType || 'student_feedback',
      sub.surveyTemplate || '',
      sub.classId,
      sub.surveyTitle || '',
      sub.observationMetadata?.teacherName || '',
      sub.observationMetadata?.className || '',
      ...moduleHeaderList.map((k) => modData[k] ?? ''),
      ...lecturerHeaderList.map(
        (item) => sub.lecturerFeedback?.[item.lecturer]?.[item.key] ?? ''
      ),
    ]
      .map(csvEscape)
      .join(',');
  });

  return '\uFEFF' + [allHeaders.map(csvEscape).join(','), ...rows].join('\n');
}

export async function exportGcedDatabaseJson(): Promise<string> {
  const state = await loadGcedSurveyState();
  const payload: GcedDatabaseExportPayload = {
    lecturers: state.lecturers,
    surveys: state.surveys,
    submissions: state.submissions,
    programTitle: state.programTitle,
    programSubtitle: state.programSubtitle,
    currentTerm: state.currentTerm,
    exportedAt: new Date().toISOString(),
    schemaVersion: '2.1-portal',
  };
  return JSON.stringify(payload, null, 2);
}

export async function importGcedDatabaseJson(
  jsonText: string
): Promise<{ importedLecturers: number; importedSurveys: number; importedSubmissions: number }> {
  const payload = JSON.parse(jsonText) as Partial<GcedDatabaseExportPayload>;
  if (!Array.isArray(payload.lecturers) || !Array.isArray(payload.surveys)) {
    throw new Error('File JSON không hợp lệ: cần có mảng lecturers và surveys.');
  }

  const nextTerm: AcademicTermConfig = payload.currentTerm
    ? {
        ...DEFAULT_TERM_CONFIG,
        ...payload.currentTerm,
        season: normalizeSeasonName(payload.currentTerm.season || DEFAULT_TERM_CONFIG.season),
        half: normalizeSurveyHalf(payload.currentTerm.half ?? DEFAULT_TERM_CONFIG.half),
      }
    : { ...DEFAULT_TERM_CONFIG };

  const cleanLecturers: SurveyLecturer[] = payload.lecturers.map((l) => ({
    id: String(l.id || `lec-${Date.now().toString(36)}`),
    name: String(l.name || 'Unnamed Lecturer').trim(),
    email: l.email ? String(l.email).trim() : undefined,
    department: l.department ? String(l.department).trim() : 'Global Citizenship Education',
    avatarColor: l.avatarColor || '#002D72',
  }));

  const cleanSurveys: Survey[] = payload.surveys.map((s) => migrateSurvey(s, nextTerm));
  const cleanSubmissions: SurveySubmission[] = Array.isArray(payload.submissions)
    ? payload.submissions
    : [];

  const { error: settingsErr } = await supabase.from('gced_survey_settings').upsert(
    {
      id: 'global',
      program_title: payload.programTitle || PROGRAM_INFO.title,
      program_subtitle:
        payload.programSubtitle ||
        `Global Citizenship Education Program – ${PROGRAM_INFO.institution} (${PROGRAM_INFO.campus})`,
      current_term: nextTerm,
    },
    { onConflict: 'id' }
  );
  if (settingsErr) throw settingsErr;

  if (cleanLecturers.length > 0) {
    await upsertSurveyLecturersBatch(cleanLecturers);
  }

  if (cleanSurveys.length > 0) {
    const surveyRows = cleanSurveys.map((s) => toSurveyRow(s, nextTerm));
    let { error: surveyErr } = await supabase
      .from('gced_survey_forms')
      .upsert(surveyRows, { onConflict: 'id' });
    if (isMissingTermColumnError(surveyErr)) {
      ({ error: surveyErr } = await supabase
        .from('gced_survey_forms')
        .upsert(surveyRows.map(stripTermColumns), { onConflict: 'id' }));
    }
    if (surveyErr) throw surveyErr;

    const lecturerLookup = new Map(cleanLecturers.map((l) => [l.id, l]));
    for (const survey of cleanSurveys) {
      await syncSurveyLecturersJoin(survey.id, survey.lecturers, lecturerLookup);
    }
  }

  if (cleanSubmissions.length > 0) {
    const surveyMap = new Map(cleanSurveys.map((s) => [s.id, s]));
    const submissionRows: SubmissionRow[] = cleanSubmissions.map((sub) => {
      const linked = sub.surveyId ? surveyMap.get(sub.surveyId) : undefined;
      return {
        confirmation_code: sub.confirmationCode,
        submitted_at: sub.submittedAt || new Date().toISOString(),
        survey_id: linked ? sub.surveyId || null : null,
        survey_title: sub.surveyTitle || null,
        survey_type: sub.surveyType || 'student_feedback',
        survey_template: sub.surveyTemplate || null,
        class_id: sub.classId,
        semester: normalizeSeasonName(sub.semester || linked?.semester || nextTerm.season),
        year: typeof sub.year === 'number' ? sub.year : linked?.year ?? nextTerm.year,
        half: normalizeSurveyHalf(
          sub.half !== undefined && sub.half !== null
            ? sub.half
            : linked?.half ?? nextTerm.half
        ),
        module_feedback: sub.moduleFeedback || ({} as SurveySubmission['moduleFeedback']),
        module_answers: sub.moduleAnswers || null,
        lecturer_feedback: sub.lecturerFeedback || {},
        lecturer_answers: sub.lecturerAnswers || null,
        observation_metadata: sub.observationMetadata || null,
      };
    });

    let { error: subErr } = await supabase
      .from('gced_survey_submissions')
      .upsert(submissionRows, { onConflict: 'confirmation_code' });
    if (isMissingTermColumnError(subErr)) {
      ({ error: subErr } = await supabase
        .from('gced_survey_submissions')
        .upsert(submissionRows.map(stripTermColumns), {
          onConflict: 'confirmation_code',
        }));
    }
    if (subErr) throw subErr;
  }

  return {
    importedLecturers: cleanLecturers.length,
    importedSurveys: cleanSurveys.length,
    importedSubmissions: cleanSubmissions.length,
  };
}

export const GCED_SURVEY_SCHEMA_SQL = `-- Swinburne Vietnam (Danang) - GCED & VOV Survey System Schema
-- Note: semester + year determine the academic term data; half is optional & display-only for student view.

create table if not exists public.gced_survey_settings (
  id text primary key default 'global',
  program_title text not null,
  program_subtitle text not null,
  current_term jsonb not null default '{"season":"Fall","year":2026,"half":"","showInTitle":true}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.gced_survey_lecturers (
  id text primary key,
  name text not null,
  email text,
  department text not null default 'Global Citizenship Education',
  avatar_color text not null default '#002D72',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gced_survey_forms (
  id text primary key,
  type text not null default 'student_feedback',
  template text,
  title text not null,
  description text not null default '',
  class_id text not null,
  badge text,
  module_questions jsonb not null default '[]'::jsonb,
  lecturer_questions jsonb not null default '[]'::jsonb,
  observation_teacher_options jsonb,
  observation_class_options jsonb,
  access_code text not null,
  access_code_mode text not null default 'shared',
  one_time_codes jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  open_from timestamptz,
  open_until timestamptz,
  semester text not null default 'Fall',
  year integer not null default 2026,
  half text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.gced_survey_form_lecturers (
  survey_id text not null references public.gced_survey_forms(id) on delete cascade,
  lecturer_id text not null references public.gced_survey_lecturers(id) on delete cascade,
  sort_order integer not null default 0,
  assigned_at timestamptz not null default now(),
  primary key (survey_id, lecturer_id)
);

create table if not exists public.gced_survey_submissions (
  id uuid primary key default gen_random_uuid(),
  confirmation_code text not null unique,
  submitted_at timestamptz not null default now(),
  survey_id text references public.gced_survey_forms(id) on delete set null,
  survey_title text,
  survey_type text not null default 'student_feedback',
  survey_template text,
  class_id text not null,
  semester text not null default 'Fall',
  year integer not null default 2026,
  half text not null default '',
  module_feedback jsonb not null default '{}'::jsonb,
  module_answers jsonb not null default '{}'::jsonb,
  lecturer_feedback jsonb not null default '{}'::jsonb,
  lecturer_answers jsonb not null default '{}'::jsonb,
  observation_metadata jsonb,
  created_at timestamptz not null default now()
);

-- SQL Query xử lý / chuẩn hóa cột display half (chỉ dùng để hiển thị ngoài Student View):
alter table public.gced_survey_forms alter column half set default '';
alter table public.gced_survey_submissions alter column half set default '';

-- Xóa 'Half 2' mặc định cũ nếu muốn để trống hiển thị mặc định (giữ nguyên semester & year):
update public.gced_survey_settings
set current_term = jsonb_set(current_term, '{half}', '""'::jsonb, true),
    updated_at = now()
where id = 'global' and coalesce(current_term->>'half', '') = 'Half 2';

update public.gced_survey_forms
set half = '', updated_at = now()
where half = 'Half 2';

update public.gced_survey_submissions
set half = ''
where half = 'Half 2';

-- =============================================================================
-- Migration: Bo su dung bang gced_survey_lecturers (lay giang vien tu sched_list + lecturer)
-- Luu y: Neu van dang chay app Student View (5. swb-survey) doc tu gced_survey_lecturers,
-- chi can chay Buoc 1 + Buoc 2 (go FK & them snapshot) ma KHONG can drop table;
-- portal se tu dong dong bo best-effort khi ban gan giang vien.
-- =============================================================================

-- Buoc 1: Go rang buoc FK tren gced_survey_form_lecturers va them cot snapshot
alter table public.gced_survey_form_lecturers
  drop constraint if exists gced_survey_form_lecturers_lecturer_id_fkey;

alter table public.gced_survey_form_lecturers
  add column if not exists lecturer_name text,
  add column if not exists lecturer_email text,
  add column if not exists local_user text,
  add column if not exists department text;

-- Buoc 2: Backfill snapshot tu gced_survey_lecturers (neu bang van con)
do $$
begin
  if to_regclass('public.gced_survey_lecturers') is not null then
    update public.gced_survey_form_lecturers fl
    set lecturer_name = coalesce(fl.lecturer_name, l.name),
        lecturer_email = coalesce(fl.lecturer_email, l.email),
        department = coalesce(fl.department, l.department)
    from public.gced_survey_lecturers l
    where fl.lecturer_id = l.id;
  end if;
end $$;

-- Buoc 3 (Tuy chon - chi chay khi Student View khong con doc gced_survey_lecturers):
-- drop table if exists public.gced_survey_lecturers;`;
