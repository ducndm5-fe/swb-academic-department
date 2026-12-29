import { ExamFormData } from '../../types/examDocuments';
import {
  FIXED_SLOTS,
  STANDARD_ROOMS,
  FUNCTIONAL_ROOMS,
  ALL_ROOM_NAMES,
} from '../reschedule/constants';

export {
  FIXED_SLOTS as EXAM_SLOT_LIST,
  STANDARD_ROOMS as RECOMMENDED_ROOMS,
  FUNCTIONAL_ROOMS,
  ALL_ROOM_NAMES as ALL_EXAM_ROOMS,
};

export const SWINBURNE_LOGO_URL =
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTfq3uINjfdp16GpVpvqwtgob1L0Er-wFnl5a3RLu53KvUrgNpLCgxksm7P&s=10';

export const getTodayDateString = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const ACADEMIC_SIGNER_OPTIONS = [
  {
    id: 'academic_head' as const,
    roleTitle: 'Academic Head',
    roleVi: 'Trưởng Ban Đào tạo',
    roleEn: 'Academic Head',
    name: 'Dr. Dương Hoài Lan',
    isFixed: true,
  },
  {
    id: 'rep_duc' as const,
    roleTitle: 'Academic Department Representative',
    roleVi: 'Cán bộ Phòng Đào tạo',
    roleEn: 'Academic Department Representative',
    name: 'Nguyễn Đăng Minh Đức',
    isFixed: false,
  },
  {
    id: 'rep_ha' as const,
    roleTitle: 'Academic Department Representative',
    roleVi: 'Cán bộ Phòng Đào tạo',
    roleEn: 'Academic Department Representative',
    name: 'Đỗ Thanh Thu Hạ',
    isFixed: false,
  },
] as const;

export const INITIAL_FORM_DATA: ExamFormData = {
  examName: '',
  examDate: getTodayDateString(),
  examSlot: '',
  examRoom: '',
  courseName: '',
  location: 'Swinburne Vietnam (Danang)',
  proctor1Name: '',
  proctor1Font: 'Dancing Script',
  proctor2Name: '',
  academicRepRole: 'rep_duc',
  academicRepName: 'Nguyễn Đăng Minh Đức',
  studentListRaw: '',
  totalPaperSheets: '',
  includeIncidentReport: true,
};
