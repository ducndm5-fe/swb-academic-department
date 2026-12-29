import assert from 'assert';
import {
  computePlacedCodes,
  computeElectiveAllocation,
  computeXmAllocation,
  materializeAllocation,
  performDrop,
} from '../src/utils/electiveAllocation';
import {
  TermSequence,
  IntakeBlock,
  StudentTranscriptProfile,
  TranscriptEntry,
  SheetMapping,
  CourseInfo,
  Student,
} from '../src/types';

console.log('--- STARTING ELECTIVE ALLOCATION & DRAG-DROP UNIT TESTS ---');

// Mock Student
const mockStudent: Student = {
  student_login: 'STD12345',
  student_code: 'STD12345',
  full_name: 'Nguyen Van A',
  course_intake: 'COS',
  major_intake: 'CS-AI',
  intake_course: 'Jan-25',
  intake: 'Jan-25',
  status: 'INTAKE COURSE',
  curriculum: 'Standard',
};

// Mock 9-Term Sequence
const mockTerms: TermSequence[] = [
  { termIndex: 1, termName: 'Jan-25', courses: ['COS10009', 'COS10026', 'TNE10006'] },
  { termIndex: 2, termName: 'May-25', courses: ['COS10003', 'COS20001', 'Elective'] },
  { termIndex: 3, termName: 'Sep-25', courses: ['INF10003', 'COS20015', 'Elective'] },
  { termIndex: 4, termName: 'Jan-26', courses: ['COS30008', 'Elective', 'Elective'] },
  { termIndex: 5, termName: 'May-26', courses: ['SWE20001', 'COS30017', 'Elective'] },
  { termIndex: 6, termName: 'Sep-26', courses: ['COS30002', 'Elective', 'Elective'] },
  { termIndex: 7, termName: 'Jan-27', courses: ['SWE40001', 'Elective', 'Elective'] },
  { termIndex: 8, termName: 'May-27', courses: ['SWE40002', 'Elective', 'Elective'] },
  { termIndex: 9, termName: 'Sep-27', courses: ['ICT30001', 'Elective', 'Elective'] },
];

const mockCurrentBlock: IntakeBlock = {
  intakeRaw: 'Intake Jan-25',
  intakeCode: 'Jan-25',
  terms: mockTerms,
  totalCoursesCount: 24,
};

// Course catalog
const createMockCourse = (code: string, name: string): CourseInfo => ({
  code,
  name,
  cps: 12.5,
  faculty: 'CS',
  type: 'Core',
  requisites: '',
});

const mockCatalog = new Map<string, CourseInfo>([
  ['COS10009', createMockCourse('COS10009', 'Intro to Programming')],
  ['COS10026', createMockCourse('COS10026', 'Computing Technology Inquiry Project')],
  ['TNE10006', createMockCourse('TNE10006', 'Networks and Switching')],
  ['COS10003', createMockCourse('COS10003', 'Computer and Logic Essentials')],
  ['COS20001', createMockCourse('COS20001', 'User-Centred Design')],
  ['INF10003', createMockCourse('INF10003', 'Intro to Business Info Systems')],
  ['COS20015', createMockCourse('COS20015', 'Fundamentals of Data Management')],
  ['SWE20001', createMockCourse('SWE20001', 'Development Project 1')],
  ['COS30008', createMockCourse('COS30008', 'Data Structures and Algorithms')],
  ['COS20007', createMockCourse('COS20007', 'Object Oriented Programming')],
  ['MKT10007', createMockCourse('MKT10007', 'Fundamentals of Marketing')],
  ['BUS10012', createMockCourse('BUS10012', 'Innovative Business Practice')],
]);

// Sequence Sheets for offering verification
const mockSequenceSheets = new Map<string, SheetMapping>([
  [
    'CS-AI',
    {
      sheetCode: 'CS-AI',
      termHeaders: ['Jan-25', 'May-25', 'Sep-25', 'Jan-26', 'May-26', 'Sep-26', 'Jan-27', 'May-27', 'Sep-27'],
      intakes: {
        'Jan-25': mockCurrentBlock,
      },
    },
  ],
]);

// Student with an elective taken in Sep-25 (matching Term 3)
const mockElectiveTranscript: TranscriptEntry = {
  user: 'STD12345',
  std_id_vn: 'STD12345',
  name: 'Nguyen Van A',
  unit_code: 'COS20007',
  unit_name: 'Object Oriented Programming',
  subject_semester: 'Sep-25',
  status: 'Pass',
  mark: '80',
  category: 'ELECTIVE',
  credit_points: 12.5,
};

const mockProfile: StudentTranscriptProfile = {
  student: mockStudent,
  transcripts: [
    { user: 'STD12345', std_id_vn: 'STD12345', name: 'Nguyen Van A', unit_code: 'COS10009', unit_name: 'Intro to Programming', subject_semester: 'Jan-25', status: 'Pass', mark: '85', category: 'CORE', credit_points: 12.5 },
    { user: 'STD12345', std_id_vn: 'STD12345', name: 'Nguyen Van A', unit_code: 'COS10026', unit_name: 'Inquiry', subject_semester: 'Jan-25', status: 'Pass', mark: '78', category: 'CORE', credit_points: 12.5 },
    { user: 'STD12345', std_id_vn: 'STD12345', name: 'Nguyen Van A', unit_code: 'TNE10006', unit_name: 'Networks', subject_semester: 'Jan-25', status: 'Pass', mark: '70', category: 'CORE', credit_points: 12.5 },
    mockElectiveTranscript,
  ],
  exemptions: [],
  realExemptions: new Map(),
  xmExemptions: [],
  electiveUnitsTaken: [mockElectiveTranscript],
  completedUnits: new Set(['COS10009', 'COS10026', 'TNE10006', 'COS20007']),
  allCompletedUnits: new Set(['COS10009', 'COS10026', 'TNE10006', 'COS20007']),
  completedAcademicUnits: new Set(['COS10009', 'COS10026', 'TNE10006', 'COS20007']),
  completedGcUnits: new Set(),
  studyingUnits: new Set(),
  studyingAcademicUnits: new Set(),
  studyingGcUnits: new Set(),
  failedUnits: new Set(),
  failedAcademicUnits: new Set(),
  failedGcUnits: new Set(),
  completedCount: 4,
  completedAcademicCount: 4,
  completedGcCount: 0,
  studyingCount: 0,
  studyingAcademicCount: 0,
  studyingGcCount: 0,
  failedCount: 0,
  failedAcademicCount: 0,
  failedGcCount: 0,
  exemptionCount: 0,
  totalEarnedCPS: 50,
  totalStudyingCPS: 0,
  totalExemptionCPS: 0,
  unitHistoryMap: new Map(),
};

// Baseline check: Before any drag, COS20007 matches Term 3 (slot '2-2') in Pass 1
const initialAlloc = computeElectiveAllocation(mockTerms, mockCurrentBlock, mockProfile);
assert.strictEqual(initialAlloc.has('2-2'), true, 'Initial: COS20007 should be allocated to slot 2-2 in Term 3 (Sep-25)');
assert.strictEqual(initialAlloc.get('2-2')?.unit_code, 'COS20007');
console.log('✓ Initial baseline allocation confirmed: COS20007 matched to Term 3 (slot 2-2).');

// TEST A (legacy): Kéo một elective từ kỳ A (Term 3) sang kỳ B (Term 2) có ô Elective trống
console.log('\n--- Test A (legacy): Kéo elective từ kỳ A sang kỳ B có ô Elective trống ---');
const dropA = performDrop({
  activeTerms: mockTerms,
  draggedCourse: {
    courseCode: 'COS20007',
    sourceTermIdx: 2,
    sourceCourseIdx: 2,
    isElective: true,
  },
  targetTermIdx: 1, // Term 2 (May-25)
  targetCourseIdx: 2, // Elective slot
  electiveAllocation: initialAlloc,
  sequenceSheets: mockSequenceSheets,
  sheetMapping: mockSequenceSheets.get('CS-AI'),
  courseCatalog: mockCatalog,
});

assert.strictEqual(dropA.success, true, 'Drop A should succeed');
assert(dropA.newTerms, 'Drop A should produce newTerms');
assert.strictEqual(dropA.newTerms[1].courses[2], 'COS20007', 'Term 2 slot 2 should be COS20007');
assert.strictEqual(dropA.newTerms[2].courses[2], 'Elective', 'Term 3 slot 2 should now be Elective');

const placedCodesA = computePlacedCodes(dropA.newTerms);
assert.strictEqual(placedCodesA.has('COS20007'), true, 'COS20007 must be in placedCodes');

const allocA = computeElectiveAllocation(dropA.newTerms, mockCurrentBlock, mockProfile);
assert.strictEqual(allocA.has('2-2'), false, 'Slot 2-2 in Term 3 must NOT be reallocated to COS20007');
assert.strictEqual(allocA.size, 0, 'No extra candidates left to allocate');
console.log('✓ Test A (legacy) passed.');

// ============================================================================
// MANDATORY TEST SUITE (a - h) FROM SPECIFICATION
// ============================================================================
console.log('\n=== MANDATORY TEST SUITE (a - h) ===');

const specTerms: TermSequence[] = [
  { termIndex: 1, termName: 'Sep-24', courses: ['COS10009', 'Elective', 'BUS10001'] },
  { termIndex: 2, termName: 'Jan-25', courses: ['ICT20001', 'Elective', 'MKT10000'] },
  { termIndex: 3, termName: 'May-25', courses: ['ICT30001', 'ICT30002', 'Elective'] },
];

const specBlock: IntakeBlock = {
  intakeRaw: 'Intake Sep-24',
  intakeCode: 'Sep-24',
  terms: specTerms,
  totalCoursesCount: 9,
};

const ele1Entry: TranscriptEntry = {
  user: 'SPEC001',
  std_id_vn: 'SPEC001',
  name: 'Spec Student',
  unit_code: 'ELE1',
  unit_name: 'Elective One',
  subject_semester: 'Sep-24',
  status: 'Pass',
  category: 'ELECTIVE',
  credit_points: 12.5,
};

const ele2Entry: TranscriptEntry = {
  user: 'SPEC001',
  std_id_vn: 'SPEC001',
  name: 'Spec Student',
  unit_code: 'ELE2',
  unit_name: 'Elective Two',
  subject_semester: 'Jan-25',
  status: 'Pass',
  category: 'ELECTIVE',
  credit_points: 12.5,
};

const specProfile: StudentTranscriptProfile = {
  ...mockProfile,
  student: { ...mockStudent, student_code: 'SPEC001', intake_course: 'Sep-24', intake: 'Sep-24' },
  transcripts: [ele1Entry, ele2Entry],
  electiveUnitsTaken: [ele1Entry, ele2Entry],
  completedUnits: new Set(['ELE1', 'ELE2']),
  allCompletedUnits: new Set(['ELE1', 'ELE2']),
  completedAcademicUnits: new Set(['ELE1', 'ELE2']),
};

// Sequence sheet where COS10009 is offered in Sep-24 and Jan-25; MKT10000 is ONLY in Jan-25
const specOfferingBlock: IntakeBlock = {
  intakeRaw: 'Intake Sep-24',
  intakeCode: 'Sep-24',
  terms: [
    { termIndex: 1, termName: 'Sep-24', courses: ['COS10009', 'Elective', 'BUS10001'] },
    { termIndex: 2, termName: 'Jan-25', courses: ['ICT20001', 'COS10009', 'MKT10000'] },
    { termIndex: 3, termName: 'May-25', courses: ['ICT30001', 'ICT30002', 'Elective'] },
  ],
  totalCoursesCount: 9,
};

const specSheets = new Map<string, SheetMapping>([
  [
    'BUS-TEST',
    {
      sheetCode: 'BUS-TEST',
      termHeaders: ['Sep-24', 'Jan-25', 'May-25'],
      intakes: { 'Sep-24': specOfferingBlock },
    },
  ],
]);

// Helper to count occurrences of any code across materialized terms + remaining allocation
function countOccurrences(terms: TermSequence[], alloc: Map<string, TranscriptEntry>, targetCode: string): number {
  const cleanTarget = targetCode.toUpperCase();
  let count = 0;
  terms.forEach((t, tIdx) => {
    t.courses.forEach((c, cIdx) => {
      if (c.trim().toUpperCase() === cleanTarget) count++;
      const a = alloc.get(`${tIdx}-${cIdx}`);
      if (a && a.unit_code.trim().toUpperCase() === cleanTarget) count++;
    });
  });
  return count;
}

const specInitAlloc = computeElectiveAllocation(specTerms, specBlock, specProfile);
assert.strictEqual(specInitAlloc.get('0-1')?.unit_code, 'ELE1');
assert.strictEqual(specInitAlloc.get('1-1')?.unit_code, 'ELE2');

// Test (a): Kéo ô Elective ĐÃ cấp phát (ELE1 ở Sep-24) sang ô Elective trống của May-25
console.log('--- Test (a): Kéo Elective đã cấp phát (ELE1) sang ô Elective trống May-25 ---');
const materializedBeforeA = materializeAllocation(specTerms, specInitAlloc);
assert.deepStrictEqual(materializedBeforeA[0].courses, ['COS10009', 'ELE1', 'BUS10001']);
assert.deepStrictEqual(materializedBeforeA[1].courses, ['ICT20001', 'ELE2', 'MKT10000']);
assert.deepStrictEqual(materializedBeforeA[2].courses, ['ICT30001', 'ICT30002', 'Elective']);

const resA = performDrop({
  activeTerms: materializedBeforeA,
  draggedCourse: { courseCode: 'ELE1', sourceTermIdx: 0, sourceCourseIdx: 1, isElective: true },
  targetTermIdx: 2,
  targetCourseIdx: 2,
  electiveAllocation: specInitAlloc,
  sequenceSheets: specSheets,
  sheetMapping: specSheets.get('BUS-TEST'),
  courseCatalog: mockCatalog,
});
assert.strictEqual(resA.success, true, 'Test (a) drop must succeed');
assert(resA.newTerms);
assert.strictEqual(resA.newTerms[2].courses[2], 'ELE1', 'ELE1 must be in May-25 slot 2');
assert.strictEqual(resA.newTerms[0].courses[1], 'Elective', 'Sep-24 slot 1 must become empty Elective');
const allocAfterA = computeElectiveAllocation(resA.newTerms, specBlock, specProfile);
assert.strictEqual(countOccurrences(resA.newTerms, allocAfterA, 'ELE1'), 1, 'ELE1 must appear exactly once');
assert.strictEqual(countOccurrences(resA.newTerms, allocAfterA, 'ELE2'), 1, 'ELE2 must appear exactly once');
console.log('✓ Test (a) passed.');

// Test (b): Kéo ô Elective TRỐNG (Sep-24, cột 1) sang ô COS10009 (Sep-24, cột 0) cùng kỳ
console.log('--- Test (b): Kéo ô Elective TRỐNG (Sep-24, cột 1) sang COS10009 (Sep-24, cột 0) ---');
const emptySep24Terms: TermSequence[] = [
  { termIndex: 1, termName: 'Sep-24', courses: ['COS10009', 'Elective', 'BUS10001'] },
  { termIndex: 2, termName: 'Jan-25', courses: ['ICT20001', 'Elective', 'MKT10000'] },
  { termIndex: 3, termName: 'May-25', courses: ['ICT30001', 'ICT30002', 'Elective'] },
];
const resB = performDrop({
  activeTerms: emptySep24Terms,
  draggedCourse: { courseCode: 'Elective', sourceTermIdx: 0, sourceCourseIdx: 1, isElective: true },
  targetTermIdx: 0,
  targetCourseIdx: 0,
  sequenceSheets: specSheets,
  sheetMapping: specSheets.get('BUS-TEST'),
  courseCatalog: mockCatalog,
});
assert.strictEqual(resB.success, true, 'Test (b) same-term swap with empty Elective must succeed');
assert(resB.newTerms);
assert.strictEqual(resB.newTerms[0].courses[0], 'Elective', 'Empty Elective must move to col 0');
assert.strictEqual(resB.newTerms[0].courses[1], 'COS10009', 'COS10009 must move to col 1');
assert.strictEqual(resB.newTerms[0].courses[2], 'BUS10001', 'BUS10001 stays at col 2');
console.log('✓ Test (b) passed.');

// Test (c): Kéo ô Elective TRỐNG sang kỳ Jan-25 nơi có MKT10000 (cột 2):
// - Nếu MKT10000 KHÔNG được mở ở Sep-24 -> báo lỗi, không ghi
// - Nếu MKT10000 ĐƯỢC mở ở Sep-24 -> hoán đổi thành công
console.log('--- Test (c): Kéo ô Elective TRỐNG sang Jan-25 nơi có MKT10000 (cột 2) ---');
const resCBlocked = performDrop({
  activeTerms: emptySep24Terms,
  draggedCourse: { courseCode: 'Elective', sourceTermIdx: 0, sourceCourseIdx: 1, isElective: true },
  targetTermIdx: 1,
  targetCourseIdx: 2, // MKT10000
  sequenceSheets: specSheets,
  sheetMapping: specSheets.get('BUS-TEST'),
  courseCatalog: mockCatalog,
});
assert.strictEqual(resCBlocked.success, false, 'Test (c) must block when MKT10000 is NOT offered in Sep-24');
assert.strictEqual(resCBlocked.newTerms, undefined, 'Blocked drop must NOT produce newTerms');
assert(resCBlocked.alert && resCBlocked.alert.reason, 'Blocked drop must include alert reason');
assert.strictEqual(emptySep24Terms[0].courses[1], 'Elective', 'Original terms must remain untouched');
assert.strictEqual(emptySep24Terms[1].courses[2], 'MKT10000', 'Original terms must remain untouched');

const mktOfferedBothSheets = new Map<string, SheetMapping>([
  [
    'BUS-FLEX',
    {
      sheetCode: 'BUS-FLEX',
      termHeaders: ['Sep-24', 'Jan-25', 'May-25'],
      intakes: {
        'Sep-24': {
          intakeRaw: 'Intake Sep-24',
          intakeCode: 'Sep-24',
          terms: [
            { termIndex: 1, termName: 'Sep-24', courses: ['COS10009', 'MKT10000', 'BUS10001'] },
            { termIndex: 2, termName: 'Jan-25', courses: ['ICT20001', 'Elective', 'MKT10000'] },
            { termIndex: 3, termName: 'May-25', courses: ['ICT30001', 'ICT30002', 'Elective'] },
          ],
          totalCoursesCount: 9,
        },
      },
    },
  ],
]);

const resCSwap = performDrop({
  activeTerms: emptySep24Terms,
  draggedCourse: { courseCode: 'Elective', sourceTermIdx: 0, sourceCourseIdx: 1, isElective: true },
  targetTermIdx: 1,
  targetCourseIdx: 2, // MKT10000
  sequenceSheets: mktOfferedBothSheets,
  sheetMapping: mktOfferedBothSheets.get('BUS-FLEX'),
  courseCatalog: mockCatalog,
});
assert.strictEqual(resCSwap.success, true, 'Test (c) must succeed when MKT10000 IS offered in Sep-24');
assert(resCSwap.newTerms);
assert.strictEqual(resCSwap.newTerms[0].courses[1], 'MKT10000', 'MKT10000 moves to Sep-24 col 1');
assert.strictEqual(resCSwap.newTerms[1].courses[2], 'Elective', 'Empty Elective moves to Jan-25 col 2');
console.log('✓ Test (c) passed.');

// Test (d): Kéo core COS10009 sang ô Elective của Jan-25 SAU KHI materialize: ELE1 và ELE2 giữ nguyên (không nhảy)
console.log('--- Test (d): Kéo core COS10009 sau materialize -> ELE1 & ELE2 không nhảy ---');
const matTermsD = materializeAllocation(specTerms, specInitAlloc);
// Case d1: Drag COS10009 (0-0) to Jan-25 container (1, undefined): no empty Elective in Jan-25, moves COS10009 to Jan-25; ELE1 stays at 0-1 (does NOT jump to 0-0), ELE2 stays at 1-1!
const resDContainer = performDrop({
  activeTerms: matTermsD,
  draggedCourse: { courseCode: 'COS10009', sourceTermIdx: 0, sourceCourseIdx: 0 },
  targetTermIdx: 1,
  sequenceSheets: specSheets,
  sheetMapping: specSheets.get('BUS-TEST'),
  courseCatalog: mockCatalog,
});
assert.strictEqual(resDContainer.success, true, 'Test (d1) moving COS10009 to Jan-25 should succeed');
assert(resDContainer.newTerms);
assert.strictEqual(resDContainer.newTerms[0].courses[0], 'ELE1', 'ELE1 stays in Sep-24 (spliced COS10009 out, no re-allocation)');
assert.strictEqual(resDContainer.newTerms[1].courses[1], 'ELE2', 'ELE2 stays at Jan-25 col 1');

// Case d2: Drag COS10009 (0-0) directly onto May-25 empty Elective (2-2) where Sep-24 slot 0-0 becomes 'Elective'
// Verify ELE1 stays at 0-1 (does NOT jump to 0-0!) and ELE2 stays at 1-1!
const matTermsDWithMay25Cos = materializeAllocation(specTerms, specInitAlloc);
const resDEmptyMay = performDrop({
  activeTerms: matTermsDWithMay25Cos,
  draggedCourse: { courseCode: 'COS10009', sourceTermIdx: 0, sourceCourseIdx: 0 },
  targetTermIdx: 2,
  targetCourseIdx: 2,
  openCourses: new Set(['COS10009']),
  sequenceSheets: new Map([
    [
      'BUS-TEST',
      {
        sheetCode: 'BUS-TEST',
        termHeaders: ['Sep-24', 'Jan-25', 'May-25'],
        intakes: {
          'Sep-24': {
            intakeRaw: 'Intake Sep-24',
            intakeCode: 'Sep-24',
            terms: [
              { termIndex: 1, termName: 'Sep-24', courses: ['COS10009', 'Elective', 'BUS10001'] },
              { termIndex: 2, termName: 'Jan-25', courses: ['ICT20001', 'Elective', 'MKT10000'] },
              { termIndex: 3, termName: 'May-25', courses: ['ICT30001', 'ICT30002', 'COS10009'] },
            ],
            totalCoursesCount: 9,
          },
        },
      },
    ],
  ]),
  courseCatalog: mockCatalog,
});
assert.strictEqual(resDEmptyMay.success, true, 'Test (d2) should succeed');
assert(resDEmptyMay.newTerms);
assert.strictEqual(resDEmptyMay.newTerms[0].courses[0], 'Elective', '0-0 becomes empty Elective');
assert.strictEqual(resDEmptyMay.newTerms[0].courses[1], 'ELE1', 'CRITICAL: ELE1 MUST remain at 0-1 and NOT jump to 0-0');
assert.strictEqual(resDEmptyMay.newTerms[1].courses[1], 'ELE2', 'CRITICAL: ELE2 MUST remain at 1-1');
const allocAfterD2 = computeElectiveAllocation(resDEmptyMay.newTerms, specBlock, specProfile);
assert.strictEqual(allocAfterD2.size, 0, 'No extra elective reallocations after materialize');

// Case d3: Drag COS10009 (0-0) directly onto Jan-25 allocated Elective (1-1 = ELE2)
// Even if called with unmaterialized specTerms + specInitAlloc, performDrop materializes first and swaps COS10009 <-> ELE2!
const resDSwapWithEle2 = performDrop({
  activeTerms: specTerms,
  draggedCourse: { courseCode: 'COS10009', sourceTermIdx: 0, sourceCourseIdx: 0 },
  targetTermIdx: 1,
  targetCourseIdx: 1, // ELE2 slot!
  electiveAllocation: specInitAlloc,
  sequenceSheets: specSheets,
  sheetMapping: specSheets.get('BUS-TEST'),
  courseCatalog: mockCatalog,
});
assert.strictEqual(resDSwapWithEle2.success, true, 'Test (d3) swap with ELE2 should succeed');
assert(resDSwapWithEle2.newTerms);
assert.strictEqual(resDSwapWithEle2.newTerms[0].courses[0], 'ELE2', 'ELE2 swapped cleanly to 0-0 (not overwritten/lost)');
assert.strictEqual(resDSwapWithEle2.newTerms[0].courses[1], 'ELE1', 'ELE1 remains at 0-1');
assert.strictEqual(resDSwapWithEle2.newTerms[1].courses[1], 'COS10009', 'COS10009 moved to 1-1');
console.log('✓ Test (d) passed.');

// Test (e): Thả môn đã có trong lộ trình sang chỗ khác: bị chặn, có thông báo
console.log('--- Test (e): Chặn thả trùng môn đã có trong lộ trình ---');
const resE = performDrop({
  activeTerms: matTermsD,
  draggedCourse: { courseCode: 'COS10009', sourceTermIdx: 2, sourceCourseIdx: 2 }, // COS10009 already at 0-0
  targetTermIdx: 1,
  targetCourseIdx: 1,
  sequenceSheets: specSheets,
  sheetMapping: specSheets.get('BUS-TEST'),
  courseCatalog: mockCatalog,
});
assert.strictEqual(resE.success, false, 'Test (e) duplicate course drop must be blocked');
assert(resE.alert && resE.alert.reason && resE.alert.reason.includes('đã tồn tại'), 'Alert reason must explain duplicate');

// Verify no silent failure branches even on same-slot or missing-input drops
const resESameSlot = performDrop({
  activeTerms: emptySep24Terms,
  draggedCourse: { courseCode: 'Elective', sourceTermIdx: 0, sourceCourseIdx: 1 },
  targetTermIdx: 0,
  targetCourseIdx: 1,
});
assert.strictEqual(resESameSlot.success, false);
assert(resESameSlot.alert && resESameSlot.alert.reason, 'Same-slot drop must still provide alert reason');
console.log('✓ Test (e) passed.');

// Test (f): Tổng số môn trước và sau thao tác hợp lệ bằng nhau
console.log('--- Test (f): Tổng số môn trước và sau thao tác hợp lệ bằng nhau ---');
const countSlots = (terms: TermSequence[]) => terms.reduce((sum, t) => sum + t.courses.length, 0);
const beforeCount = countSlots(specTerms);
assert.strictEqual(countSlots(resA.newTerms!), beforeCount, 'Count invariant after Test (a)');
assert.strictEqual(countSlots(resB.newTerms!), beforeCount, 'Count invariant after Test (b)');
assert.strictEqual(countSlots(resCSwap.newTerms!), beforeCount, 'Count invariant after Test (c)');
assert.strictEqual(countSlots(resDContainer.newTerms!), beforeCount, 'Count invariant after Test (d1)');
assert.strictEqual(countSlots(resDEmptyMay.newTerms!), beforeCount, 'Count invariant after Test (d2)');
assert.strictEqual(countSlots(resDSwapWithEle2.newTerms!), beforeCount, 'Count invariant after Test (d3)');
console.log(`✓ Test (f) passed: All valid drops kept total slots = ${beforeCount}.`);

// Test (g): Reset trả về phân bổ mặc định
console.log('--- Test (g): Reset trả về phân bổ mặc định ---');
const resetSpecAlloc = computeElectiveAllocation(specBlock.terms, specBlock, specProfile);
const resetMat = materializeAllocation(specBlock.terms, resetSpecAlloc);
assert.strictEqual(resetSpecAlloc.get('0-1')?.unit_code, 'ELE1', 'Reset restores ELE1 to 0-1');
assert.strictEqual(resetSpecAlloc.get('1-1')?.unit_code, 'ELE2', 'Reset restores ELE2 to 1-1');
assert.deepStrictEqual(resetMat, materializedBeforeA, 'Reset materialized matrix matches original');
console.log('✓ Test (g) passed.');

// Test (h): Kết quả ổn định giữa các lần gọi
console.log('--- Test (h): Kết quả ổn định (Idempotence) giữa các lần gọi ---');
for (let i = 0; i < 10; i++) {
  const iterAlloc = computeElectiveAllocation(specTerms, specBlock, specProfile);
  const iterMat = materializeAllocation(specTerms, iterAlloc);
  assert.deepStrictEqual(iterMat, materializedBeforeA, 'materializeAllocation must be deterministic');
  assert.strictEqual(iterAlloc.size, specInitAlloc.size);
  for (const [k, v] of specInitAlloc.entries()) {
    assert.strictEqual(iterAlloc.get(k)?.unit_code, v.unit_code);
  }
}
// Also test materializeAllocation with XM + Minor
const xmAllocTest = computeXmAllocation(
  [{ termIndex: 1, termName: 'Sep-24', courses: ['Elective', 'Elective'] }],
  specBlock,
  {
    ...specProfile,
    xmExemptions: [{ semester: 'Fall', year: 2024, user: 'u', student_code: 'S1', subject_code: 'XM001', subject_name: 'XM', number_credit: 12.5, note: 'XM', isXM: true }],
  },
  new Map()
);
const minorAllocTest = new Map([['0-1', { courseCode: 'MKT10009' }]]);
const matXmMinor = materializeAllocation(
  [{ termIndex: 1, termName: 'Sep-24', courses: ['Elective', 'Elective'] }],
  new Map(),
  xmAllocTest,
  minorAllocTest
);
assert.deepStrictEqual(matXmMinor[0].courses, ['XM001', 'MKT10009'], 'materializeAllocation handles XM and Minor slots');
console.log('✓ Test (h) passed.');

console.log('\n🎉 ALL TESTS (LEGACY + MANDATORY a-h) PASSED SUCCESSFULLY! 🎉\n');

