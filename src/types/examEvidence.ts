export interface ExamEvidenceEmailItem {
  id: string;
  fileName: string;
  fileType: 'eml' | 'msg' | 'pasted_eml';
  subject: string;
  from: string;
  to?: string;
  date?: string;
  bodyPreview: string;
  rawContent: string; // UTF-8 .eml text or base64 data URL for .msg
  addedAt: string;
}

export interface ExamEvidenceScreenshot {
  id: string;
  fileName: string;
  dataUrl: string;
  addedAt: string;
}

export interface ExamEvidenceRecord {
  id?: string;
  examScheduleId: string;
  semester: string;
  year: number;
  termCode: string;
  subjectCode: string;
  subjectName: string;
  className: string;
  examTitle: string;
  emlItems: ExamEvidenceEmailItem[];
  screenshots: ExamEvidenceScreenshot[];
  notes: string;
  updatedByEmail?: string | null;
  updatedAt?: string;
  isDirty?: boolean;
}
