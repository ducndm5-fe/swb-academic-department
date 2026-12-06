/**
 * Domain types for "Class arrangement" (Xếp lớp & thời khóa biểu học kỳ kế tiếp)
 * Strictly persists ONLY into `public.class_arrangement`.
 */

export type ArrangementProgram = 'CS' | 'BUS' | 'MCMN' | 'MN-MMDESV' | 'VOV';

export type ArrangementStatus = 'draft' | 'confirmed';

export type WeekdayNumber = 2 | 3 | 4 | 5 | 6 | 7;

export interface NextTermResolution {
  currentTermCode: string;
  currentTermLabel: string;
  nextTermCode: string;  // e.g. 'Jan-27'
  nextTermLabel: string; // e.g. 'Spring2027'
  order: number;
}

export interface UnitProgramLookup {
  unitCode: string;
  programs: ArrangementProgram[];       // Distinct programs found across sequence_mapping / official minor / VOV / added_courses
  primaryProgram: ArrangementProgram | null; // Null when unmapped
  sheetCodes: string[];                 // e.g. ['CS-AI', 'CS-SD'] or ['Minor MN-MMDESV']
  inSequenceMapping: boolean;
  sourceTag?: 'sequence' | 'minor_design' | 'vov' | 'added';
}

export interface OpenCourseItem {
  unit_code: string;
  unit_name: string;
  program: ArrangementProgram | null;   // Derived from sequence_mapping, MN-MMDESV, VOV, or added_courses.faculty; null if unmapped
  available_programs?: ArrangementProgram[];
  sheet_codes?: string[];
  in_sequence_mapping: boolean;
  is_added?: boolean;
  source_tag?: 'sequence' | 'minor_design' | 'vov' | 'added';
  is_open: boolean;                     // User toggle in Step 1
  class_count: number;                  // Number of classes to generate (e.g. 1, 2, ...)
  expected_students?: number;           // From next-term planning evaluation
  retake_students?: number;
  elective_students?: number;
}

export interface ArrangementClassItem {
  id: string;                           // Stable internal ID, e.g. 'cls_COS20019_01'
  class_name: string;                   // e.g. 'COS20019-01'
  unit_code: string;
  unit_name: string;
  program: ArrangementProgram | null;
  lecturer_key: string | null;          // Prefix before '@' of lecturer.email_fpt, or null ("Đang tìm giảng viên")
  lecturer_name?: string | null;        // Display convenience derived from lecturer table
  student_ids: string[];                // Active confirmed student codes (uppercase)
  expected_student_ids: string[];       // Initial / reference student IDs for comparison & reset
}

export interface ArrangementPlacement {
  class_id: string;
  class_name: string;
  unit_code: string;
  room: string;
  weekday: WeekdayNumber;               // 2 = Thứ 2 .. 7 = Thứ 7
  start_slot: number;                   // 1 or 5 (CS); 1 or 6 (BUS/MCMN)
  slot_ids: number[];                   // e.g. [1,2,3,4] or [6,7,8]
}

export interface ClassArrangementRecord {
  id: string;
  term_code: string;                    // Canonical term code e.g. 'Jan-27'
  term_label: string;                   // Canonical mmm-yy label e.g. 'Jan-27'
  arrangement_name: string;
  status: ArrangementStatus;
  open_courses: OpenCourseItem[];
  classes: ArrangementClassItem[];
  placements: ArrangementPlacement[];
  created_by?: string | null;
  created_by_email?: string | null;
  source?: 'supabase' | 'local';
  created_at: string;
  updated_at: string;
}

export interface ArrangementLecturer {
  id: string;
  lecturer_key: string;                 // Prefix before '@' of email_fpt
  full_name: string;
  email_fpt: string;
  email?: string;
  major?: string;
  title?: string;
  fulltime_parttime?: string;
}

export interface StdListMismatchWarning {
  stdListClassName: string;
  studentCount: number;
  sampleStudents: string[];
  semester?: string;
  year?: number;
  half?: string;
}

export interface ArrangementSourceBundle {
  lecturers: ArrangementLecturer[];
  lecturersSkippedNoEmail: number;
  lecturerRlsWarning: string | null;
  stdListCount: number;
  courseListCount: number;
  stdListBySubject: Map<string, string[]>; // unit_code -> student_ids found in std_list via matched course_list
  stdListMismatches: StdListMismatchWarning[];
  stdListWarning: string | null;
}

export type DropCellLevel = 'green' | 'amber' | 'red' | 'invalid';

export interface PlacementConflictEvaluation {
  canPlace: boolean;
  level: DropCellLevel;
  spannedSlots: number[];
  roomCategory: 'standard' | 'functional';
  functionalWarning: string | null;
  roomConflictClass: ArrangementPlacement | null;
  overlappingStudentIds: string[];
  studentConflictClasses: Array<{
    class_id: string;
    class_name: string;
    unit_code: string;
    student_ids: string[];
    overlapping_slots: number[];
  }>;
  lecturerConflictClasses: Array<{
    class_id: string;
    class_name: string;
    unit_code: string;
    lecturer_key: string;
    overlapping_slots: number[];
  }>;
  reasons: string[];
}
