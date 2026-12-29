export interface ExamStudent {
  index: number;
  studentId: string;
  fullName: string;
  note?: string;
}

export type AcademicSignerRole = 'academic_head' | 'rep_duc' | 'rep_ha';

export interface ExamFormData {
  selectedClass?: string;
  examName: string;
  examDate: string; // YYYY-MM-DD
  examSlot: string;
  examRoom: string;
  courseName: string;
  location: string;
  proctor1Name: string;
  proctor1Font: 'Dancing Script' | 'Caveat' | 'Great Vibes';
  proctor2Name: string;
  academicRepRole?: AcademicSignerRole;
  academicRepName: string;
  studentListRaw: string;
  totalPaperSheets: string;
  includeIncidentReport: boolean;
}

export type DocumentType =
  | 'all'
  | 'attendance'
  | 'checkin'
  | 'delivery-exam'
  | 'delivery-answer'
  | 'report'
  | 'incident';
