import {
  AcademicTermConfig,
  StudentFeedbackTemplate,
  Survey,
  SurveyQuestion,
} from '../../types/gcedSurvey';
import { DEFAULT_TERM_CONFIG, normalizeSeasonName, normalizeSurveyHalf } from './termFormat';

export const AVATAR_COLORS = [
  '#002D72',
  '#DC241F',
  '#0F766E',
  '#1D4ED8',
  '#334155',
  '#B45309',
  '#7C3AED',
  '#0A4D68',
];

export const VOV_LECTURER_NAME = 'Nguyễn Minh Ký';
export const VOV_LECTURER_DEPARTMENT = 'Vovinam Program';

export const DEFAULT_OBSERVATION_CLASSES = [
  'EGC2.2',
  'EGC3.1',
  'EGC6.1',
  'GCS6.1',
];

export const PROGRAM_INFO = {
  title: 'Welcome to Learning Experience Survey',
  institution: 'Swinburne Vietnam',
  campus: 'Danang Location',
};

export const MODULE_QUESTIONS = [
  {
    id: 'wellOrganized',
    title: 'The module was well organized',
    category: 'Structure & Planning',
    description: 'Course structure, weekly syllabus rhythm, and clarity of learning progression.',
  },
  {
    id: 'sufficientMaterials',
    title: 'I had access to sufficient materials to support my learning.',
    category: 'Learning Resources',
    description: 'Readings, slide decks, online references, and supplemental library materials.',
  },
  {
    id: 'approachableStaff',
    title: 'The teaching staffs were approachable.',
    category: 'Faculty Accessibility',
    description: 'Receptiveness to questions, office consultation, and willingness to assist outside lecture.',
  },
  {
    id: 'matchedOutcomes',
    title: 'The coursework, assessment and learning activities matched the learning outcomes set out by the course coordinators.',
    category: 'Assessment Alignment',
    description: 'Constructive alignment between assignments, rubrics, and published syllabus objectives.',
  },
  {
    id: 'satisfactionQuality',
    title: 'How would you rate, on average, your satisfaction with the quality of the course?',
    category: 'Overall Quality Satisfaction',
    description: 'Your holistic evaluation of the module’s academic rigor and value.',
    isSatisfactionScale: true,
  },
];

export const LECTURER_CRITERIA = [
  {
    id: 'respectsStudents',
    text: 'The instructor respects students in class',
    short: 'Respects Students',
  },
  {
    id: 'engagingActivities',
    text: 'The instructor provides engaging and relevant activities in class',
    short: 'Engaging Activities',
  },
  {
    id: 'timelyFeedback',
    text: 'The instructor provides timely feedback on your performance',
    short: 'Timely Feedback',
  },
  {
    id: 'effectiveStrategy',
    text: 'The instructor uses effective teaching strategy',
    short: 'Effective Strategy',
  },
  {
    id: 'enthusiastic',
    text: 'The instructor is enthusiastic in their teaching',
    short: 'Enthusiastic',
  },
];

export const ACTIVITY_SUGGESTIONS = [
  'Interactive Quizzes (Kahoot / Quizizz)',
  'Oxford & Parliamentary Debates',
  'Group Presentations & Pitches',
  'Real-World Case Studies',
  'Creative Multimedia Projects',
  'Peer Review & Critique Sessions',
  'Role-playing & Diplomatic Simulations',
  'Hands-on Community Action Plans',
];

export function slugifyId(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function formatLecturerTeacherOption(name: string, email?: string): string {
  const cleanName = name.trim();
  const cleanEmail = email?.trim();
  return cleanEmail ? `${cleanName} (${cleanEmail})` : cleanName;
}

export function createDefaultStudentFeedbackQuestions(
  template: StudentFeedbackTemplate
): { moduleQuestions: SurveyQuestion[]; lecturerQuestions: SurveyQuestion[] } {
  if (template === 'vovinam') {
    return {
      moduleQuestions: [
        {
          id: 'vovClassEnrolled',
          type: 'multiple_choice',
          label: 'Which Vovinam class are you enrolled in?',
          category: 'I. Module Evaluation',
          required: true,
          options: ['VOV 1', 'VOV 2', 'VOV 3'],
        },
        {
          id: 'vovWellOrganised',
          type: 'likert',
          label: 'The module was well organised',
          category: 'I. Module Evaluation',
          required: true,
          scale: 5,
        },
        {
          id: 'vovClearOutcomes',
          type: 'likert',
          label: 'The expected outcomes of the module were clear to me.',
          category: 'I. Module Evaluation',
          required: true,
          scale: 5,
        },
        {
          id: 'vovPerformanceFeedback',
          type: 'likert',
          label: 'I received feedback on my performance to help me improve my learning.',
          category: 'I. Module Evaluation',
          required: true,
          scale: 5,
        },
        {
          id: 'vovApproachableStaff',
          type: 'likert',
          label: 'The teaching staff were approachable.',
          category: 'I. Module Evaluation',
          required: true,
          scale: 5,
        },
        {
          id: 'vovDifficulty',
          type: 'likert',
          label: 'How difficult (overall) did you find this module?',
          category: 'I. Module Evaluation',
          required: true,
          scale: 5,
          isDifficultyScale: true,
        },
        {
          id: 'vovOverallSatisfaction',
          type: 'likert',
          label: 'How would you rate, on average, your satisfaction with the overall quality of the course?',
          category: 'I. Module Evaluation',
          required: true,
          scale: 5,
          isSatisfactionScale: true,
        },
        {
          id: 'vovLikedActivities',
          type: 'text',
          label: 'What types of activities did you LIKE during your module?',
          category: 'I. Module Evaluation',
          placeholder: 'Share the sessions or exercises you enjoyed most...',
          required: false,
        },
        {
          id: 'vovDislikedActivities',
          type: 'text',
          label: 'What types of activities did you DISLIKE during your module?',
          category: 'I. Module Evaluation',
          placeholder: 'Share any activities that felt less helpful or engaging...',
          required: false,
        },
        {
          id: 'vovSuggestions',
          type: 'text',
          label: 'What suggestions can you offer to help make this module a more valuable learning experience for you?',
          category: 'I. Module Evaluation',
          placeholder: 'Your constructive suggestions for future Vovinam terms...',
          required: true,
        },
      ],
      lecturerQuestions: [
        {
          id: 'vovEthicalStandards',
          type: 'likert',
          label: "Teachers demonstrate high ethical standards - Regarding the teacher's professionalism & punctuality",
          category: 'II. Teaching Performance Evaluation',
          required: true,
          scale: 5,
        },
        {
          id: 'vovTeachingSkills',
          type: 'likert',
          label: 'Teaching skills of teacher - teachers use a variety of appropriate methods and materials',
          category: 'II. Teaching Performance Evaluation',
          required: true,
          scale: 5,
        },
        {
          id: 'vovInstructionSupport',
          type: 'likert',
          label: 'Instruction and support from the teacher - teachers provide guidance for practical exercises, answering questions outside of class,..',
          category: 'II. Teaching Performance Evaluation',
          required: true,
          scale: 5,
        },
        {
          id: 'vovClassroomCulture',
          type: 'likert',
          label: "Classroom culture - Teachers provide a positive learning environment for students, embrace diversity and treat students as an individual, respond to students' questions in class,..",
          category: 'II. Teaching Performance Evaluation',
          required: true,
          scale: 5,
        },
        {
          id: 'vovOtherFeedback',
          type: 'text',
          label: 'Other feedback you would like to contribute regarding your learning experience at Vovinam Program',
          category: 'II. Teaching Performance Evaluation',
          placeholder: 'Additional thoughts or feedback for the instructor...',
          required: false,
        },
      ],
    };
  }

  return {
    moduleQuestions: [
      ...MODULE_QUESTIONS.map((q) => ({
        id: q.id,
        type: 'likert' as const,
        label: q.title,
        category: q.category,
        description: q.description,
        required: true,
        scale: 5 as const,
        isSatisfactionScale: Boolean(q.isSatisfactionScale),
      })),
      {
        id: 'improvementSuggestions',
        type: 'text',
        label: 'What can we do to better improve the learning experience for you?',
        category: 'Feedback & Improvements',
        description: 'Suggestions on pace, assessments, class environment, or syllabus topics.',
        placeholder: 'Share your thoughts on how this module can be further refined...',
        required: false,
      },
      {
        id: 'preferredActivities',
        type: 'text',
        label: 'What types of activities would you like to have more in class? (Quiz, Debate, Presentation, Creative projects…)',
        category: 'Activity Preferences',
        description: 'Click any suggested formats below to quick-add, or write your own custom ideas.',
        placeholder: 'e.g. More interactive simulations, case studies from international organizations, gamified quizzes...',
        required: false,
        suggestions: ACTIVITY_SUGGESTIONS,
      },
    ],
    lecturerQuestions: [
      ...LECTURER_CRITERIA.map((c) => ({
        id: c.id,
        type: 'likert' as const,
        label: c.text,
        category: c.short,
        required: true,
        scale: 5 as const,
      })),
      {
        id: 'comments',
        type: 'text',
        label: 'Additional Comments for Instructor',
        category: 'Open Feedback',
        placeholder: 'Share any specific shout-outs, teaching methods you appreciated, or constructive recommendations...',
        required: false,
      },
    ],
  };
}

export function createDefaultClassroomObservationQuestions(): SurveyQuestion[] {
  return [
    {
      id: 'obsContentKnowledge',
      type: 'likert',
      category: 'A. Lesson content',
      label: 'Lecturer demonstrates a comprehensive knowledge of the lesson',
      required: true,
      scale: 5,
    },
    {
      id: 'obsRealWorld',
      type: 'likert',
      category: 'A. Lesson content',
      label: 'Lecturer provides opportunities for students to connect what they study in classroom with real-world applications',
      required: true,
      scale: 5,
    },
    {
      id: 'obsUpToDate',
      type: 'likert',
      category: 'A. Lesson content',
      label: 'Lecturer provides up-to-date information in the lesson',
      required: true,
      scale: 5,
    },
    {
      id: 'obsTeachingAids',
      type: 'likert',
      category: 'B. Teaching methodology',
      label: 'Lecturer incorporates an appropriate use of teaching aids to enhance instruction',
      required: true,
      scale: 5,
    },
    {
      id: 'obsVaryApproaches',
      type: 'likert',
      category: 'B. Teaching methodology',
      label: 'Lecturer can vary teaching approaches to match what students need',
      required: true,
      scale: 5,
    },
    {
      id: 'obsPositiveEnvironment',
      type: 'likert',
      category: 'C. Classroom management',
      label: 'Lecturer establishes a positive classroom environment',
      required: true,
      scale: 5,
    },
    {
      id: 'obsTimeManagement',
      type: 'likert',
      category: 'C. Classroom management',
      label: 'Lecturer manages class time effectively',
      required: true,
      scale: 5,
    },
    {
      id: 'obsTimelyFeedback',
      type: 'likert',
      category: 'D. Assessment & Feedback',
      label: 'Lecturer provides timely and constructive feedback',
      required: true,
      scale: 5,
    },
    {
      id: 'obsStudentDevelopment',
      type: 'likert',
      category: 'D. Assessment & Feedback',
      label: 'Lecturer provides opportunities for students’ development',
      required: true,
      scale: 5,
    },
    {
      id: 'obsNotes',
      type: 'text',
      category: 'Observation Notes',
      label: 'Observation Notes',
      placeholder: 'Record strengths, classroom dynamics, recommendations, and follow-up points...',
      required: false,
    },
  ];
}

export function migrateSurvey(
  survey: Partial<Survey>,
  fallbackTerm: AcademicTermConfig = DEFAULT_TERM_CONFIG
): Survey {
  const type = survey.type || 'student_feedback';
  const resolvedYear =
    typeof survey.year === 'number' && !Number.isNaN(survey.year)
      ? survey.year
      : fallbackTerm.year;
  return {
    id: survey.id || `survey-${Date.now().toString(36)}`,
    type,
    template:
      type === 'student_feedback'
        ? survey.template || 'gced_standard'
        : undefined,
    title: survey.title || 'Untitled Survey',
    description: survey.description || '',
    classId: survey.classId || 'CLASS',
    badge: survey.badge,
    lecturers: Array.isArray(survey.lecturers) ? survey.lecturers : [],
    moduleQuestions: Array.isArray(survey.moduleQuestions) ? survey.moduleQuestions : [],
    lecturerQuestions: Array.isArray(survey.lecturerQuestions) ? survey.lecturerQuestions : [],
    observationTeacherOptions:
      type === 'classroom_observation'
        ? survey.observationTeacherOptions || []
        : survey.observationTeacherOptions,
    observationClassOptions:
      type === 'classroom_observation'
        ? survey.observationClassOptions || [...DEFAULT_OBSERVATION_CLASSES]
        : survey.observationClassOptions,
    accessCode: survey.accessCode || 'gced',
    accessCodeMode: survey.accessCodeMode || 'shared',
    oneTimeCodes: Array.isArray(survey.oneTimeCodes) ? survey.oneTimeCodes : [],
    isActive: survey.isActive ?? true,
    openFrom: survey.openFrom,
    openUntil: survey.openUntil,
    semester: normalizeSeasonName(survey.semester || fallbackTerm.season),
    year: resolvedYear,
    half: normalizeSurveyHalf(survey.half !== undefined ? survey.half : fallbackTerm.half),
    createdAt: survey.createdAt || new Date().toISOString(),
    updatedAt: survey.updatedAt || new Date().toISOString(),
  };
}

export type SurveyAvailabilityStatus = 'active' | 'inactive' | 'scheduled' | 'expired';

export function getSurveyStatus(survey: Survey, now = new Date()): SurveyAvailabilityStatus {
  if (!survey.isActive) return 'inactive';
  if (survey.openFrom) {
    const from = new Date(survey.openFrom);
    if (!Number.isNaN(from.getTime()) && now < from) return 'scheduled';
  }
  if (survey.openUntil) {
    const until = new Date(survey.openUntil);
    if (!Number.isNaN(until.getTime()) && now > until) return 'expired';
  }
  return 'active';
}

export function generateRandomAccessCode(prefix = 'gc'): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${prefix.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4) || 'gc'}${suffix}`;
}
