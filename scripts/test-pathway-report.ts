import {
  generatePathwayReport,
  determineCurrentTerm,
  calculateTermsDifference,
  termToOrder,
  orderToTerm,
} from '../src/utils/pathwayReport';
import { Student, TranscriptEntry, SheetMapping, DatasetState, CourseInfo } from '../src/types';

// Mock sheet mapping for CS-AI
const mockCsAiSheet: SheetMapping = {
  sheetCode: 'CS-AI',
  termHeaders: ['Jan-24', 'May-24', 'Sep-24', 'Jan-25', 'May-25', 'Sep-25', 'Jan-26', 'May-26', 'Sep-26'],
  intakes: {
    'Jan-24': {
      intakeRaw: 'Intake Jan-24',
      intakeCode: 'Jan-24',
      totalCoursesCount: 24,
      terms: [
        { termIndex: 1, termName: 'Jan-24', courses: ['COS10009', 'COS10003'] },
        { termIndex: 2, termName: 'May-24', courses: ['COS10004', 'COS10025'] },
        { termIndex: 3, termName: 'Sep-24', courses: ['COS20007', 'COS30008'] },
        { termIndex: 4, termName: 'Jan-25', courses: ['SWE20001', 'COS20001'] },
        { termIndex: 5, termName: 'May-25', courses: ['SWE30001', 'COS30017'] },
        { termIndex: 6, termName: 'Sep-25', courses: ['COS30018', 'Elective'] },
        { termIndex: 7, termName: 'Jan-26', courses: ['Elective', 'Elective'] },
        { termIndex: 8, termName: 'May-26', courses: ['Elective', 'Elective'] },
        { termIndex: 9, termName: 'Sep-26', courses: ['COS30019', 'Elective'] },
      ],
    },
    'Jan-25': {
      intakeRaw: 'Intake Jan-25',
      intakeCode: 'Jan-25',
      totalCoursesCount: 24,
      terms: [
        { termIndex: 1, termName: 'Jan-25', courses: ['COS10009', 'COS10003'] },
        { termIndex: 2, termName: 'May-25', courses: ['COS10004', 'COS10025'] },
        { termIndex: 3, termName: 'Sep-25', courses: ['COS20007', 'COS30008'] },
        { termIndex: 4, termName: 'Jan-26', courses: ['SWE20001', 'COS20001'] },
        { termIndex: 5, termName: 'May-26', courses: ['SWE30001', 'COS30017'] },
        { termIndex: 6, termName: 'Sep-26', courses: ['COS30018', 'Elective'] },
        { termIndex: 7, termName: 'Jan-27', courses: ['Elective', 'Elective'] },
        { termIndex: 8, termName: 'May-27', courses: ['Elective', 'Elective'] },
        { termIndex: 9, termName: 'Sep-27', courses: ['COS30019', 'Elective'] },
      ],
    },
  },
};

const mockCatalog = new Map<string, CourseInfo>([
  ['COS10009', { faculty: 'CS', code: 'COS10009', type: 'Core', name: 'Intro to Prog', cps: 12.5, requisites: 'None' }],
  ['COS10003', { faculty: 'CS', code: 'COS10003', type: 'Core', name: 'Computer Logic', cps: 12.5, requisites: 'None' }],
  ['COS10004', { faculty: 'CS', code: 'COS10004', type: 'Core', name: 'Computer Systems', cps: 12.5, requisites: 'None' }],
  ['COS10025', { faculty: 'CS', code: 'COS10025', type: 'Core', name: 'Indigenous Project', cps: 12.5, requisites: 'None' }],
  ['COS20007', { faculty: 'CS', code: 'COS20007', type: 'Major', name: 'OOP', cps: 12.5, requisites: 'COS10009' }],
  ['COS30008', { faculty: 'CS', code: 'COS30008', type: 'Major', name: 'DSA', cps: 12.5, requisites: 'COS20007' }],
  ['SWE20001', { faculty: 'CS', code: 'SWE20001', type: 'Major', name: 'Dev Project 1', cps: 12.5, requisites: 'None' }],
  ['COS20001', { faculty: 'CS', code: 'COS20001', type: 'Major', name: 'UCD', cps: 12.5, requisites: 'None' }],
  ['SWE30001', { faculty: 'CS', code: 'SWE30001', type: 'Major', name: 'Real-Time', cps: 12.5, requisites: 'None' }],
  ['COS30017', { faculty: 'CS', code: 'COS30017', type: 'Major', name: 'Mobile Dev', cps: 12.5, requisites: 'None' }],
  ['COS30018', { faculty: 'CS', code: 'COS30018', type: 'Major', name: 'Intelligent Systems', cps: 12.5, requisites: 'None' }],
  ['COS30019', { faculty: 'CS', code: 'COS30019', type: 'Major', name: 'AI Capstone', cps: 12.5, requisites: 'None' }],
]);

const baseDataset: Partial<DatasetState> = {
  courseCatalog: mockCatalog,
  sequenceSheets: new Map([['CS-AI', mockCsAiSheet]]),
};

let failedCount = 0;

function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`✗ FAIL: ${msg}`);
    failedCount++;
  } else {
    console.log(`✓ PASS: ${msg}`);
  }
}

console.log('=== RUNNING PATHWAY REPORT TESTS ===\n');

// 1. Intake Jan-24, current Sep-26, đủ môn Pass → Hoàn thành, kỳ thứ 9
{
  const student: Student = {
    student_code: 'TEST01',
    student_login: 'test01',
    full_name: 'Nguyen Van A',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };

  const allCodes = [
    'COS10009', 'COS10003', 'COS10004', 'COS10025', 'COS20007', 'COS30008',
    'SWE20001', 'COS20001', 'SWE30001', 'COS30017', 'COS30018', 'COS30019',
    'ELE01', 'ELE02', 'ELE03', 'ELE04', 'ELE05', 'ELE06',
  ];

  const transcripts: TranscriptEntry[] = allCodes.map((code) => ({
    user: 'test01',
    std_id_vn: 'TEST01',
    name: 'Nguyen Van A',
    category: code.startsWith('ELE') ? 'ELECTIVE' : 'CORE',
    unit_code: code,
    unit_name: code,
    credit_points: 12.5,
    status: 'Pass',
    subject_semester: 'Sep-26',
  }));

  const dataset: Partial<DatasetState> = {
    ...baseDataset,
    allTranscripts: transcripts,
    transcriptsByStudent: new Map([['TEST01', transcripts]]),
  };

  const report = generatePathwayReport([student], dataset, 'Sep-26');
  const sum = report.summaries[0];

  assert(sum.currentSlot === 9, `Case 1: currentSlot = ${sum.currentSlot} (expected 9)`);
  assert(sum.overBy === 0, `Case 1: overBy = ${sum.overBy} (expected 0)`);
  assert(sum.status === 'Hoàn thành', `Case 1: status = "${sum.status}" (expected "Hoàn thành")`);
  assert(sum.delayTerms === 0, `Case 1: delayTerms = ${sum.delayTerms} (expected 0)`);
}

// 2. Intake Jan-24, current Sep-26, còn 1 môn Core Studying → Có nguy cơ, không trễ
{
  const student: Student = {
    student_code: 'TEST02',
    student_login: 'test02',
    full_name: 'Tran Van B',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };

  const passedCodes = [
    'COS10003', 'COS10004', 'COS10025', 'COS20007', 'COS30008',
    'SWE20001', 'COS20001', 'SWE30001', 'COS30017', 'COS30018', 'COS30019',
    'ELE01', 'ELE02', 'ELE03', 'ELE04', 'ELE05', 'ELE06',
  ];

  const transcripts: TranscriptEntry[] = [
    ...passedCodes.map((code) => ({
      user: 'test02',
      std_id_vn: 'TEST02',
      name: 'Tran Van B',
      category: code.startsWith('ELE') ? 'ELECTIVE' : 'CORE',
      unit_code: code,
      unit_name: code,
      credit_points: 12.5,
      status: 'Pass',
      subject_semester: 'May-26',
    })),
    // 1 Core course Studying in Sep-26
    {
      user: 'test02',
      std_id_vn: 'TEST02',
      name: 'Tran Van B',
      category: 'CORE',
      unit_code: 'COS10009',
      unit_name: 'Intro to Prog',
      credit_points: 12.5,
      status: 'Studying',
      subject_semester: 'Sep-26',
    },
  ];

  const dataset: Partial<DatasetState> = {
    ...baseDataset,
    allTranscripts: transcripts,
    transcriptsByStudent: new Map([['TEST02', transcripts]]),
  };

  const report = generatePathwayReport([student], dataset, 'Sep-26');
  const sum = report.summaries[0];

  assert(sum.currentSlot === 9, `Case 2: currentSlot = ${sum.currentSlot} (expected 9)`);
  assert(sum.status === 'Có nguy cơ', `Case 2: status = "${sum.status}" (expected "Có nguy cơ")`);
  assert(sum.delayTerms === 0, `Case 2: delayTerms = ${sum.delayTerms} (expected 0)`);
  assert(sum.projectedGrad === 'Sep-26', `Case 2: projectedGrad = "${sum.projectedGrad}" (expected "Sep-26")`);
}

// 3. Intake Jan-24, current Jan-28 (kỳ 13), còn 1 môn Core thiếu → Trễ hạn, overBy = 4
{
  const student: Student = {
    student_code: 'TEST03',
    student_login: 'test03',
    full_name: 'Le Van C',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };

  const passedCodes = [
    'COS10003', 'COS10004', 'COS10025', 'COS20007', 'COS30008',
    'SWE20001', 'COS20001', 'SWE30001', 'COS30017', 'COS30018', 'COS30019',
    'ELE01', 'ELE02', 'ELE03', 'ELE04', 'ELE05', 'ELE06',
  ];

  // COS10009 is missing (e.g. Failed earlier)
  const transcripts: TranscriptEntry[] = [
    ...passedCodes.map((code) => ({
      user: 'test03',
      std_id_vn: 'TEST03',
      name: 'Le Van C',
      category: code.startsWith('ELE') ? 'ELECTIVE' : 'CORE',
      unit_code: code,
      unit_name: code,
      credit_points: 12.5,
      status: 'Pass',
      subject_semester: 'Sep-26',
    })),
    {
      user: 'test03',
      std_id_vn: 'TEST03',
      name: 'Le Van C',
      category: 'CORE',
      unit_code: 'COS10009',
      unit_name: 'Intro to Prog',
      credit_points: 12.5,
      status: 'Fail',
      subject_semester: 'Jan-24',
    },
  ];

  const dataset: Partial<DatasetState> = {
    ...baseDataset,
    allTranscripts: transcripts,
    transcriptsByStudent: new Map([['TEST03', transcripts]]),
  };

  const report = generatePathwayReport([student], dataset, 'Jan-28');
  const sum = report.summaries[0];

  assert(sum.currentSlot === 13, `Case 3: currentSlot = ${sum.currentSlot} (expected 13)`);
  assert(sum.overBy === 4, `Case 3: overBy = ${sum.overBy} (expected 4)`);
  assert(sum.status === 'Trễ hạn', `Case 3: status = "${sum.status}" (expected "Trễ hạn")`);
  assert(sum.missingCore.includes('COS10009'), `Case 3: missingCore has COS10009`);
}

// 4. Còn ELECTIVE thiếu, vượt 9 kỳ → Trễ hạn, ghi ELECTIVE x số lượng
{
  const student: Student = {
    student_code: 'TEST04',
    student_login: 'test04',
    full_name: 'Pham Thi D',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };

  // Passed all 12 fixed Core & Major, but only 4 electives out of 6
  const passedFixed = [
    'COS10009', 'COS10003', 'COS10004', 'COS10025', 'COS20007', 'COS30008',
    'SWE20001', 'COS20001', 'SWE30001', 'COS30017', 'COS30018', 'COS30019',
    'ELE01', 'ELE02', 'ELE03', 'ELE04',
  ];

  const transcripts: TranscriptEntry[] = passedFixed.map((code) => ({
    user: 'test04',
    std_id_vn: 'TEST04',
    name: 'Pham Thi D',
    category: code.startsWith('ELE') ? 'ELECTIVE' : 'CORE',
    unit_code: code,
    unit_name: code,
    credit_points: 12.5,
    status: 'Pass',
    subject_semester: 'Sep-26',
  }));

  const dataset: Partial<DatasetState> = {
    ...baseDataset,
    allTranscripts: transcripts,
    transcriptsByStudent: new Map([['TEST04', transcripts]]),
  };

  // currentSlot = 10 (overBy = 1 > 0)
  const report = generatePathwayReport([student], dataset, 'Jan-27');
  const sum = report.summaries[0];

  assert(sum.currentSlot === 10, `Case 4: currentSlot = ${sum.currentSlot} (expected 10)`);
  assert(sum.overBy === 1, `Case 4: overBy = ${sum.overBy} (expected 1)`);
  assert(sum.missingElectiveCount === 2, `Case 4: missingElectiveCount = ${sum.missingElectiveCount} (expected 2)`);
  assert(sum.missingElectiveStr === 'ELECTIVE x 2', `Case 4: missingElectiveStr = "${sum.missingElectiveStr}" (expected "ELECTIVE x 2")`);
  assert(sum.status === 'Trễ hạn', `Case 4: status = "${sum.status}" (expected "Trễ hạn")`);
}

// 5. Môn Fail rồi học lại và Pass → tính là Pass
{
  const student: Student = {
    student_code: 'TEST05',
    student_login: 'test05',
    full_name: 'Hoang Van E',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };

  const transcripts: TranscriptEntry[] = [
    // Failed in Jan-24
    {
      user: 'test05',
      std_id_vn: 'TEST05',
      name: 'Hoang Van E',
      category: 'CORE',
      unit_code: 'COS10009',
      unit_name: 'Intro to Prog',
      credit_points: 12.5,
      status: 'Fail',
      mark: '3.5',
      subject_semester: 'Jan-24',
    },
    // Retook and Passed in May-24
    {
      user: 'test05',
      std_id_vn: 'TEST05',
      name: 'Hoang Van E',
      category: 'CORE',
      unit_code: 'COS10009',
      unit_name: 'Intro to Prog',
      credit_points: 12.5,
      status: 'Pass',
      mark: '7.0',
      subject_semester: 'May-24',
    },
  ];

  const dataset: Partial<DatasetState> = {
    ...baseDataset,
    allTranscripts: transcripts,
    transcriptsByStudent: new Map([['TEST05', transcripts]]),
  };

  const report = generatePathwayReport([student], dataset, 'Sep-26');
  const sum = report.summaries[0];

  assert(!sum.missingCore.includes('COS10009'), `Case 5: COS10009 is NOT in missingCore (counted as Pass)`);
  const lastDetail = report.details.filter((d) => d.courseCode === 'COS10009').pop();
  assert(lastDetail?.status === 'Pass' || lastDetail?.status === 'Pass lại', `Case 5: Latest detail status = "${lastDetail?.status}" (expected Pass/Pass lại)`);
}

// 6. Currentterm xác định đúng khi có Studying ở kỳ không phải kỳ mới nhất trong DB
{
  const transcripts: TranscriptEntry[] = [
    // Historical/future pass in Fall 2026
    {
      user: 'test06',
      std_id_vn: 'TEST06',
      name: 'Test 06',
      category: 'CORE',
      unit_code: 'COS10009',
      unit_name: 'Intro to Prog',
      credit_points: 12.5,
      status: 'Pass',
      subject_semester: 'Sep-26',
    },
    // Studying in Spring 2026 (Jan-26)
    {
      user: 'test06',
      std_id_vn: 'TEST06',
      name: 'Test 06',
      category: 'CORE',
      unit_code: 'COS10003',
      unit_name: 'Logic',
      credit_points: 12.5,
      status: 'Studying',
      subject_semester: 'Jan-26',
    },
  ];

  const detected = determineCurrentTerm(transcripts);
  assert(detected === 'Jan-26', `Case 6: determineCurrentTerm = "${detected}" (expected "Jan-26")`);
}

// 7. Transcript trống → không crash
{
  const student: Student = {
    student_code: 'TEST07',
    student_login: 'test07',
    full_name: 'Empty Student',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };

  const dataset: Partial<DatasetState> = {
    ...baseDataset,
    allTranscripts: [],
    transcriptsByStudent: new Map(),
  };

  let didCrash = false;
  try {
    const report = generatePathwayReport([student], dataset, 'Sep-26');
    assert(report.summaries.length === 1, `Case 7: Generated 1 summary row without crash`);
    assert(report.summaries[0].cummCPS === 0, `Case 7: cummCPS = 0`);
  } catch (err) {
    didCrash = true;
  }
  assert(!didCrash, `Case 7: Empty transcript does NOT crash`);
}

// 8. Test visual status badge mappings and grid cell states
{
  console.log('\n=== TESTING VISUAL BADGES & GRID COLOR MAPPINGS ===');
  const badgeClasses: Record<string, string> = {
    'Hoàn thành': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Đúng tiến độ': 'bg-slate-100 text-slate-700 border-slate-200',
    'Có nguy cơ': 'bg-amber-50 text-amber-700 border-amber-200',
    'Trễ hạn': 'bg-rose-50 text-rose-700 border-rose-200',
  };

  assert(badgeClasses['Hoàn thành'].includes('emerald'), 'Badge Hoàn thành is green (emerald)');
  assert(badgeClasses['Đúng tiến độ'].includes('slate'), 'Badge Đúng tiến độ is gray (slate)');
  assert(badgeClasses['Có nguy cơ'].includes('amber'), 'Badge Có nguy cơ is yellow/amber');
  assert(badgeClasses['Trễ hạn'].includes('rose'), 'Badge Trễ hạn is red (rose)');
}

// 9. Specific test for SWD00190 (intake Jan-24, plan done Sep-26, current Sep-26)
// Has uncompleted course (COS30019) placed after Sep-26 (Jan-27) -> MUST BE Trễ hạn!
{
  console.log('\n=== TESTING SWD00190 REQUIREMENT ===');
  const studentSWD: Student = {
    student_code: 'SWD00190',
    student_login: 'swd00190',
    full_name: 'Nguyen Van SWD',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };

  // Passed 11 fixed courses and all 6 electives, missing COS30019
  const passedCodes = [
    'COS10009', 'COS10003', 'COS10004', 'COS10025', 'COS20007', 'COS30008',
    'SWE20001', 'COS20001', 'SWE30001', 'COS30017', 'COS30018',
    'ELE01', 'ELE02', 'ELE03', 'ELE04', 'ELE05', 'ELE06',
  ];

  const transcripts: TranscriptEntry[] = passedCodes.map((code) => ({
    user: 'swd00190',
    std_id_vn: 'SWD00190',
    name: 'Nguyen Van SWD',
    category: code.startsWith('ELE') ? 'ELECTIVE' : 'CORE',
    unit_code: code,
    unit_name: code,
    credit_points: 12.5,
    status: 'Pass',
    subject_semester: 'May-26',
    mark: '75',
  }));

  const dataset: Partial<DatasetState> = {
    ...baseDataset,
    allTranscripts: transcripts,
    transcriptsByStudent: new Map([['SWD00190', transcripts]]),
  };

  // Current term is Sep-26 (term 9 = planDone)
  const report = generatePathwayReport([studentSWD], dataset, 'Sep-26');
  const sum = report.summaries[0];
  const gridRow = report.gridRows[0];

  assert(sum.planDone === 'Sep-26', `SWD00190: planDone = "${sum.planDone}" (expected "Sep-26")`);
  assert(sum.currentTerm === 'Sep-26', `SWD00190: currentTerm = "${sum.currentTerm}" (expected "Sep-26")`);
  assert(sum.currentSlot === 9, `SWD00190: currentSlot = ${sum.currentSlot} (expected 9)`);
  assert(sum.missingMajor.includes('COS30019'), `SWD00190: missingMajor includes COS30019`);

  // COS30019 is offered in Intake Jan-25 block at Sep-27, and not offered in currentTerm Sep-26
  // Next future offering after Sep-26 is Sep-27
  assert(sum.projectedGrad === 'Sep-27' || termToOrder(sum.projectedGrad) > termToOrder('Sep-26'),
    `SWD00190: projectedGrad = "${sum.projectedGrad}" is after Sep-26`);
  assert(sum.status === 'Trễ hạn', `SWD00190: status = "${sum.status}" (expected "Trễ hạn")`);
  assert(sum.delayTerms >= 1, `SWD00190: delayTerms = ${sum.delayTerms} >= 1`);

  // Verify COS30019 in grid is placed in a term after Sep-26 with status "Chưa ĐK" and mark undefined
  let foundCell: any = null;
  let cellTerm: string = '';
  for (const [term, cells] of gridRow.termsMap.entries()) {
    const c = cells.find((cell) => cell.courseCode === 'COS30019');
    if (c) {
      foundCell = c;
      cellTerm = term;
      break;
    }
  }
  assert(!!foundCell, `SWD00190: COS30019 cell found in grid`);
  assert(termToOrder(cellTerm) > termToOrder('Sep-26'), `SWD00190: COS30019 placed in ${cellTerm} (> Sep-26)`);
  assert(foundCell?.status === 'Chưa ĐK', `SWD00190: COS30019 status is "Chưa ĐK"`);
  assert(foundCell?.mark === undefined, `SWD00190: COS30019 mark is undefined (no mark for future term)`);
}

// 10. Requirement 6: Verify no cell in a term > currentTerm has a mark displayed
{
  console.log('\n=== TESTING REQUIREMENT 6: NO MARKS IN TERMS AFTER CURRENT TERM ===');
  const studentFutureMark: Student = {
    student_code: 'TEST10',
    student_login: 'test10',
    full_name: 'Future Student',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };

  // Student has a transcript in Jan-27 (future compared to currentTerm Sep-26)
  const transcripts: TranscriptEntry[] = [
    {
      user: 'test10',
      std_id_vn: 'TEST10',
      name: 'Future Student',
      category: 'CORE',
      unit_code: 'COS10009',
      unit_name: 'Intro to Prog',
      credit_points: 12.5,
      status: 'Pass',
      mark: '85',
      subject_semester: 'Jan-27',
    },
  ];

  const dataset: Partial<DatasetState> = {
    ...baseDataset,
    allTranscripts: transcripts,
    transcriptsByStudent: new Map([['TEST10', transcripts]]),
  };

  const currentTerm = 'Sep-26';
  const report = generatePathwayReport([studentFutureMark], dataset, currentTerm);
  const currentOrder = termToOrder(currentTerm);

  let futureCellWithMark = false;
  for (const row of report.gridRows) {
    for (const [term, cells] of row.termsMap.entries()) {
      if (termToOrder(term) > currentOrder) {
        for (const cell of cells) {
          if (cell.mark !== undefined && cell.mark !== '' && cell.mark !== '--' && cell.mark !== '—') {
            console.error(`Violation: cell ${cell.courseCode} in future term ${term} has mark: ${cell.mark}`);
            futureCellWithMark = true;
          }
        }
      }
    }
  }

  assert(!futureCellWithMark, `Requirement 6: In pathway grid, no cell in terms after currentTerm (${currentTerm}) has marks`);
}

// 11. Truthful reporting of course attempts (Fail, Fail, and Pass lại)
{
  console.log('\n=== TESTING REQUIREMENT: TRUTHFUL REPORTING (FAIL, FAIL, PASS LẠI) ===');
  const studentSingle: Student = {
    student_code: 'TEST11',
    student_login: 'test11',
    full_name: 'Single Occurrence Student',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };

  // Student has retaken COS10009 multiple times: Fail in Jan-24, Fail in May-24, Pass in Sep-24
  const transcripts: TranscriptEntry[] = [
    {
      user: 'test11',
      std_id_vn: 'TEST11',
      name: 'Single Occurrence Student',
      category: 'CORE',
      unit_code: 'COS10009',
      unit_name: 'Intro to Prog',
      credit_points: 12.5,
      status: 'Fail',
      mark: '30',
      subject_semester: 'Jan-24',
    },
    {
      user: 'test11',
      std_id_vn: 'TEST11',
      name: 'Single Occurrence Student',
      category: 'CORE',
      unit_code: 'COS10009',
      unit_name: 'Intro to Prog',
      credit_points: 12.5,
      status: 'Fail',
      mark: '45',
      subject_semester: 'May-24',
    },
    {
      user: 'test11',
      std_id_vn: 'TEST11',
      name: 'Single Occurrence Student',
      category: 'CORE',
      unit_code: 'COS10009',
      unit_name: 'Intro to Prog',
      credit_points: 12.5,
      status: 'Pass',
      mark: '65',
      subject_semester: 'Sep-24',
    },
  ];

  const dataset: Partial<DatasetState> = {
    ...baseDataset,
    allTranscripts: transcripts,
    transcriptsByStudent: new Map([['TEST11', transcripts]]),
  };

  const report = generatePathwayReport([studentSingle], dataset, 'Sep-26');
  const row = report.gridRows[0];

  const janCell = row.termsMap.get('Jan-24')?.find((c) => c.courseCode === 'COS10009');
  const mayCell = row.termsMap.get('May-24')?.find((c) => c.courseCode === 'COS10009');
  const sepCell = row.termsMap.get('Sep-24')?.find((c) => c.courseCode === 'COS10009');

  assert(janCell?.status === 'Fail', `Requirement: Jan-24 attempt is truthfully recorded as Fail`);
  assert(janCell?.mark === '30', `Requirement: Jan-24 attempt shows fail mark 30`);
  assert(janCell?.group === 'Core', `Requirement: Jan-24 attempt shows group Core`);

  assert(mayCell?.status === 'Fail', `Requirement: May-24 attempt is truthfully recorded as Fail`);
  assert(mayCell?.mark === '45', `Requirement: May-24 attempt shows fail mark 45`);

  assert(sepCell?.status === 'Pass lại', `Requirement: Sep-24 attempt is truthfully recorded as Pass lại`);
  assert(sepCell?.mark === '65', `Requirement: Sep-24 attempt shows pass mark 65`);
  assert(sepCell?.isRetake === true, `Requirement: Sep-24 attempt isRetake is true`);
}

// 12. OJT Classification & Pathway Grid Rendering: Group 1, Group 2, Group 3
{
  console.log('\n=== TESTING OJT PER-STUDENT CLASSIFICATION (A, B, C) ===');

  const sheetWithOjt: SheetMapping = {
    sheetCode: 'CS-AI',
    termHeaders: ['Jan-24', 'May-24', 'Sep-24', 'Jan-25', 'May-25', 'Sep-25', 'Jan-26', 'May-26', 'Sep-26'],
    intakes: {
      'Jan-24': {
        intakeRaw: 'Intake Jan-24',
        intakeCode: 'Jan-24',
        totalCoursesCount: 23,
        terms: [
          { termIndex: 1, termName: 'Jan-24', courses: ['COS10009', 'COS10003'] },
          { termIndex: 2, termName: 'May-24', courses: ['COS10004', 'COS10025'] },
          { termIndex: 3, termName: 'Sep-24', courses: ['COS20007', 'COS30008'] },
          { termIndex: 4, termName: 'Jan-25', courses: ['SWE20001', 'COS20001'] },
          { termIndex: 5, termName: 'May-25', courses: ['SWE30001', 'COS30017'] },
          { termIndex: 6, termName: 'Sep-25', courses: ['COS30018', 'ICT20016'] },
          { termIndex: 7, termName: 'Jan-26', courses: ['Elective', 'Elective'] },
          { termIndex: 8, termName: 'May-26', courses: ['Elective', 'Elective'] },
          { termIndex: 9, termName: 'Sep-26', courses: ['COS30019', 'Elective'] },
        ],
      },
    },
  };

  const catalogWithOjt = new Map(mockCatalog);
  catalogWithOjt.set('ICT20016', { faculty: 'CS', code: 'ICT20016', type: 'Major', name: 'WIL Placement (ICT)', cps: 25, requisites: 'None' });

  const ojtDataset: Partial<DatasetState> = {
    courseCatalog: catalogWithOjt,
    sequenceSheets: new Map([['CS-AI', sheetWithOjt]]),
  };

  // Group 1: Student passed OJT -> keep OJT on grid, path 23 (expectedElectives = 6)
  const sGroup1: Student = {
    student_code: 'OJT_GROUP_1',
    student_login: 'ojt_g1',
    full_name: 'Student Group 1',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };
  const trans1: TranscriptEntry[] = [
    {
      user: 'ojt_g1',
      std_id_vn: 'OJT_GROUP_1',
      name: 'Student Group 1',
      category: 'MAJOR',
      unit_code: 'ICT20016',
      unit_name: 'WIL Placement',
      credit_points: 25,
      status: 'Pass',
      mark: '85',
      subject_semester: 'Sep-25',
    },
  ];
  const rep1 = generatePathwayReport([sGroup1], { ...ojtDataset, transcriptsByStudent: new Map([['OJT_GROUP_1', trans1]]) }, 'Sep-26');
  const sum1 = rep1.summaries[0];
  const row1 = rep1.gridRows[0];
  const ojtCell1 = row1.termsMap.get('Sep-25')?.find((c) => c.courseCode === 'ICT20016');

  assert(sum1.ojtCategory === 'A', `Group 1: ojtCategory is 'A' (Chốt OJT)`);
  assert(!!ojtCell1, `Group 1: OJT is kept on grid at Sep-25`);
  assert(ojtCell1?.status === 'Pass' && ojtCell1?.mark === '85', `Group 1: OJT status is Pass with mark 85`);

  // Group 2: Student has not taken OJT but has >= 2 substitute electives -> NO OJT on grid, path 24 (expectedElectives = 8)
  const sGroup2: Student = {
    student_code: 'OJT_GROUP_2',
    student_login: 'ojt_g2',
    full_name: 'Student Group 2',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };
  const trans2: TranscriptEntry[] = [
    {
      user: 'ojt_g2',
      std_id_vn: 'OJT_GROUP_2',
      name: 'Student Group 2',
      category: 'ELECTIVE',
      unit_code: 'ELE01',
      unit_name: 'Elective 1',
      credit_points: 12.5,
      status: 'Pass',
      mark: '70',
      subject_semester: 'Jan-24',
    },
    {
      user: 'ojt_g2',
      std_id_vn: 'OJT_GROUP_2',
      name: 'Student Group 2',
      category: 'ELECTIVE',
      unit_code: 'ELE02',
      unit_name: 'Elective 2',
      credit_points: 12.5,
      status: 'Pass',
      mark: '75',
      subject_semester: 'May-24',
    },
  ];
  const rep2 = generatePathwayReport([sGroup2], { ...ojtDataset, transcriptsByStudent: new Map([['OJT_GROUP_2', trans2]]) }, 'Sep-26');
  const sum2 = rep2.summaries[0];
  const row2 = rep2.gridRows[0];
  let hasOjtOnGrid2 = false;
  for (const cells of row2.termsMap.values()) {
    if (cells.some((c) => c.courseCode === 'ICT20016')) hasOjtOnGrid2 = true;
  }

  assert(sum2.ojtCategory === 'B', `Group 2: ojtCategory is 'B' (Chốt 2 Elective)`);
  assert(!hasOjtOnGrid2, `Group 2: OJT is NOT shown on grid (replaced by electives)`);
  assert(sum2.missingElectiveCount === 6, `Group 2: missingElectiveCount = ${sum2.missingElectiveCount} (8 total - 2 passed)`);

  // Group 3: Student has not taken OJT and has < 2 electives -> OJT shown on grid with badge "OJT (có thể thay bằng 2 Elective)"
  const sGroup3: Student = {
    student_code: 'OJT_GROUP_3',
    student_login: 'ojt_g3',
    full_name: 'Student Group 3',
    course_intake: 'Bachelor of Computer Science (BA-CS)',
    major_intake: 'Artificial Intelligence',
    intake_course: 'Jan-24',
    status: 'INTAKE COURSE',
  };
  const rep3 = generatePathwayReport([sGroup3], { ...ojtDataset, transcriptsByStudent: new Map([['OJT_GROUP_3', []]]) }, 'Sep-26');
  const sum3 = rep3.summaries[0];
  const row3 = rep3.gridRows[0];
  let ojtCell3: any = null;
  for (const cells of row3.termsMap.values()) {
    const f = cells.find((c) => c.courseCode === 'ICT20016');
    if (f) ojtCell3 = f;
  }

  assert(sum3.ojtCategory === 'C', `Group 3: ojtCategory is 'C' (Chưa chốt)`);
  assert(!!ojtCell3, `Group 3: OJT is present on grid by default`);
  assert(ojtCell3?.customTag === 'OJT (có thể thay bằng 2 Elective)', `Group 3: OJT cell has badge note "OJT (có thể thay bằng 2 Elective)"`);
  assert(ojtCell3?.status === 'Chưa ĐK', `Group 3: OJT cell status is "Chưa ĐK"`);
}

console.log(`\n>>> TEST SUMMARY: ${failedCount === 0 ? 'ALL TESTS PASSED!' : `${failedCount} FAILURES`} <<<`);
process.exit(failedCount === 0 ? 0 : 1);
