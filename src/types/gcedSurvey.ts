export type SurveyType = 'student_feedback' | 'classroom_observation';

export type StudentFeedbackTemplate = 'gced_standard' | 'vovinam';

export interface SurveyLecturer {
  id: string;
  name: string;
  email?: string;
  department?: string;
  major?: string;
  avatarColor: string;
  localUser?: string;
  source?: 'database' | 'manual';
  isFallback?: boolean;
}

export type QuestionType =
  | 'likert'
  | 'text'
  | 'multiple_choice'
  | 'select'
  | 'select_other';

export interface SurveyQuestion {
  id: string;
  type: QuestionType;
  label: string;
  category?: string;
  description?: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
  allowOther?: boolean;
  scale?: 5 | 7;
  isSatisfactionScale?: boolean;
  isDifficultyScale?: boolean;
  suggestions?: string[];
}

export interface OneTimeCode {
  code: string;
  used: boolean;
  usedAt?: string;
}

export interface Survey {
  id: string;
  type: SurveyType;
  template?: StudentFeedbackTemplate;
  title: string;
  description: string;
  classId: string;
  badge?: string;
  lecturers: string[]; // Lecturer IDs in display order (used in student_feedback)
  moduleQuestions: SurveyQuestion[];
  lecturerQuestions: SurveyQuestion[]; // Used in student_feedback
  observationTeacherOptions?: string[]; // Used in classroom_observation
  observationClassOptions?: string[]; // Used in classroom_observation
  accessCode: string;
  accessCodeMode?: 'shared' | 'one_time';
  oneTimeCodes?: OneTimeCode[];
  isActive: boolean;
  openFrom?: string;
  openUntil?: string;
  semester?: string;
  year?: number;
  half?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AcademicTermConfig {
  season: string;
  year: number;
  half: string;
  showInTitle: boolean;
}

export interface ModuleFeedback {
  wellOrganized: number | null;
  sufficientMaterials: number | null;
  approachableStaff: number | null;
  matchedOutcomes: number | null;
  satisfactionQuality: number | null;
  improvementSuggestions: string;
  preferredActivities: string;
  [key: string]: number | string | null | undefined;
}

export interface LecturerCriteriaScores {
  respectsStudents: number | null;
  engagingActivities: number | null;
  timelyFeedback: number | null;
  effectiveStrategy: number | null;
  enthusiastic: number | null;
  comments: string;
  [key: string]: number | string | null | undefined;
}

export interface ObservationMetadata {
  teacherName: string;
  className: string;
  notes: string;
}

export interface SurveySubmission {
  id?: string;
  confirmationCode: string;
  submittedAt: string;
  surveyId?: string;
  surveyTitle?: string;
  surveyType?: SurveyType;
  surveyTemplate?: StudentFeedbackTemplate;
  classId: string;
  semester?: string;
  year?: number;
  half?: string;
  moduleFeedback: ModuleFeedback;
  moduleAnswers?: Record<string, number | string>;
  lecturerFeedback: Record<string, LecturerCriteriaScores>;
  lecturerAnswers?: Record<string, Record<string, number | string>>;
  observationMetadata?: ObservationMetadata;
  isOnlineSynced?: boolean;
}

export interface GcedSurveyDatabaseState {
  lecturers: SurveyLecturer[];
  surveys: Survey[];
  submissions: SurveySubmission[];
  programTitle: string;
  programSubtitle: string;
  currentTerm: AcademicTermConfig;
}

export interface GcedDatabaseExportPayload {
  lecturers: SurveyLecturer[];
  surveys: Survey[];
  submissions?: SurveySubmission[];
  programTitle?: string;
  programSubtitle?: string;
  currentTerm?: AcademicTermConfig;
  exportedAt: string;
  schemaVersion: string;
}

export interface ResolvedDbLecturer {
  localUser: string;
  fullName: string;
  email?: string;
  department: string;
  major?: string;
  sessionCount: number;
  matchSource: 'special_mapping' | 'lecturer_table' | 'known_fallback' | 'username_only';
  suggestedSurveyLecturerId: string;
}

export interface DetectedTermClass {
  classId: string;
  subjectCode: string;
  subjectName: string;
  template: StudentFeedbackTemplate;
  semester: string;
  year: number;
  half: string;
  sessionCount: number;
  lecturers: ResolvedDbLecturer[];
  existingSurveyId?: string;
  existingAssignedCount: number;
  syncStatus: 'new' | 'update' | 'synced';
  selected: boolean;
}

export interface TermDetectionReport {
  semester: string;
  year: number;
  half: string;
  formattedTerm: string;
  classes: DetectedTermClass[];
  totalSchedRowsScanned: number;
  totalCourseRowsScanned: number;
  unmatchedUsers: string[];
}
