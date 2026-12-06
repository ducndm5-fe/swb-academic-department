import {
  ExamSlotDefinition,
  RoomDefinition,
  RescheduleRequest,
} from '../../types/reschedule';

export const DEFAULT_SIGNER_NAME = 'Academic Department';

export const INACTIVE_STUDENT_STATUS_KEYWORDS = [
  'withdrawn',
  'withdraw',
  'deferred',
  'defer',
  'dropped',
  'drop',
  'inactive',
  'leave',
  'cancel',
  'graduated',
  'change campus',
  'completed and waiting',
  'do - transfer',
  'đã rút',
  'rút môn',
  'bảo lưu',
  'nghỉ học',
  'thôi học',
];

export const FIXED_SLOTS: ExamSlotDefinition[] = [
  { id: 1, name: 'Slot 1', timeRange: '08:00 - 09:00', startTime: '08:00', endTime: '09:00', shift: 'morning' },
  { id: 2, name: 'Slot 2', timeRange: '09:00 - 10:00', startTime: '09:00', endTime: '10:00', shift: 'morning' },
  { id: 3, name: 'Slot 3', timeRange: '10:00 - 11:00', startTime: '10:00', endTime: '11:00', shift: 'morning' },
  { id: 4, name: 'Slot 4', timeRange: '11:00 - 12:00', startTime: '11:00', endTime: '12:00', shift: 'morning' },
  { id: 5, name: 'Slot 5', timeRange: '13:00 - 14:00', startTime: '13:00', endTime: '14:00', shift: 'afternoon' },
  { id: 6, name: 'Slot 6', timeRange: '14:00 - 15:00', startTime: '14:00', endTime: '15:00', shift: 'afternoon' },
  { id: 7, name: 'Slot 7', timeRange: '15:00 - 16:00', startTime: '15:00', endTime: '16:00', shift: 'afternoon' },
  { id: 8, name: 'Slot 8', timeRange: '16:00 - 17:00', startTime: '16:00', endTime: '17:00', shift: 'afternoon' },
  { id: 9, name: 'Slot 9', timeRange: '17:00 - 18:00', startTime: '17:00', endTime: '18:00', shift: 'evening' },
  { id: 10, name: 'Slot 10', timeRange: '18:00 - 19:00', startTime: '18:00', endTime: '19:00', shift: 'evening' },
];

export const STANDARD_ROOMS: string[] = [
  'CANBERRA',
  'DARWIN',
  'INDIA',
  'JAPAN',
  'MALAYSIA',
  'MEDIA & COMM',
  'MELBOURNE',
  'SYDNEY',
];

export const FUNCTIONAL_ROOMS: string[] = [
  'GCEC HALL',
  'INNOVATION LAB',
  'KOREA',
  'MINDFULNESS HALL',
  'SPORTS HALL',
  'STUDIO',
];

export const ALL_ROOM_DEFINITIONS: RoomDefinition[] = [
  ...STANDARD_ROOMS.map((r) => ({
    name: r,
    category: 'standard' as const,
    capacity: 35,
    description: 'Phòng học / Thi tiêu chuẩn, trang bị đầy đủ máy chiếu & điều hòa.',
  })),
  ...FUNCTIONAL_ROOMS.map((r) => ({
    name: r,
    category: 'functional' as const,
    capacity: 60,
    description: 'Phòng đa năng / Hội trường - Cần kiểm tra lịch sự kiện trước khi xếp.',
  })),
];

export const ALL_ROOM_NAMES = ALL_ROOM_DEFINITIONS.map((r) => r.name);

export const EMPTY_REQUEST: RescheduleRequest = {
  id: 'req-empty',
  targetType: 'class',
  className: '',
  selectedStudentIds: [],
  originalSessionId: undefined,
  courseCode: '',
  courseName: '',
  originalDate: '',
  originalSlotIds: [],
  originalRoom: '',
  targetDate: '',
  slotDuration: 2,
  shiftPreference: 'all',
  preferredRoom: 'auto',
  reason: '',
  requestedBy: '',
  lecturerName: '',
  newLecturerName: '',
};
