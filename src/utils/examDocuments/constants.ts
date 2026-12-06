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

export const SAMPLE_STUDENTS_RAW = `SWD00435 | Bạch Thị Trà My
SWD00457 | Nguyễn Ngọc Tú Quỳnh
SWD00460 | Nguyễn Thị Ngọc Hà
SWD00462 | Nguyễn Hoàng Nguyên Anh
SWD00464 | Phan Trần Nhật Tâm
SWD00467 | Võ Như Thanh Tuyền
SWD00498 | Đặng Diệp Khanh
SWD00504 | Nguyễn Văn Long
SWD00518 | Nguyễn Minh Hoàng
SWD00524 | Phạm Thụy Khuê
SWD00525 | Trần Phan Khải Minh
SWD00529 | Trần Nguyễn Tâm Nhi
SWD00531 | Phạm Xuân Tuấn Dũng
SWD00536 | Phan Tùng Chi
SWD00545 | Huỳnh Đoàn Minh Khang
SWD00553 | Trần Võ Hoài Nam
SWD00566 | Đào Vũ Phước Đạt
SWD00576 | Doãn Anh Khoa
SWD00589 | Cấn Nam Huy
SWD00592 | Nguyễn Vũ Luật
SWD00593 | Huỳnh Mai Thanh Bình
SWH03844 | Lương Cẩm Tú`;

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
  examName: 'PROGRESS TEST 2',
  examDate: getTodayDateString(),
  examSlot: 'Slot 1 - Slot 2 (08:00 - 10:00)',
  examRoom: 'CANBERRA',
  courseName: 'COS10009 - Introduction to Programming',
  location: 'Swinburne Vietnam – Da Nang',
  proctor1Name: 'Trần Văn An',
  proctor1Font: 'Dancing Script',
  proctor2Name: '',
  academicRepRole: 'rep_duc',
  academicRepName: 'Nguyễn Đăng Minh Đức',
  studentListRaw: SAMPLE_STUDENTS_RAW,
  totalPaperSheets: '',
  includeIncidentReport: true,
};
