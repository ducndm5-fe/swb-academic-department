/**
 * Seed Script: Populate subject_list and sequence_mapping in Supabase
 * from public/assets/sample/course_sequence_mapping.xlsx
 * 
 * RUN COMMAND:
 * SUPABASE_URL=https://xyz.supabase.co SUPABASE_SERVICE_ROLE_KEY=ey... npx tsx scripts/seed-sequence.ts
 * 
 * NOTE: SUPABASE_SERVICE_ROLE_KEY must NEVER be committed to Git or included in frontend client code.
 */

import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';
import { createClient } from '@supabase/supabase-js';
import { parseExcelSubjectList, parseExcelSequenceSheet } from '../src/utils/excelParsers';

async function main() {
  console.log('🚀 [SEED] Bắt đầu script seed danh mục môn và lộ trình lên Supabase...');

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl) {
    console.error('❌ Lỗi: Thiếu biến môi trường SUPABASE_URL (hoặc VITE_SUPABASE_URL)');
    process.exit(1);
  }

  if (!serviceRoleKey) {
    console.error('❌ Lỗi: Thiếu biến môi trường SUPABASE_SERVICE_ROLE_KEY (Service Role Secret)');
    console.error('Vui lòng chạy lệnh dạng:');
    console.error('  SUPABASE_URL=https://xyz.supabase.co SUPABASE_SERVICE_ROLE_KEY=ey... npx tsx scripts/seed-sequence.ts');
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  // Resolve Excel file path
  const excelPath = path.resolve(process.cwd(), 'public/assets/sample/course_sequence_mapping.xlsx');
  if (!fs.existsSync(excelPath)) {
    console.error(`❌ Không tìm thấy file Excel tại đường dẫn: ${excelPath}`);
    process.exit(1);
  }

  console.log(`📖 Đọc file Excel: ${excelPath}`);
  const fileBuffer = fs.readFileSync(excelPath);
  const wb = XLSX.read(fileBuffer, { type: 'buffer' });

  // 1. Seed Subj. List -> subject_list
  const subjListName = wb.SheetNames.find(
    (n) => n.toLowerCase().includes('subj. list') || n.toLowerCase().includes('subject')
  );

  if (subjListName) {
    console.log(`🔍 Đang parse sheet [${subjListName}]...`);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[subjListName], { header: 1, defval: '' }) as any[][];
    const catalog = parseExcelSubjectList(rows);
    console.log(`✅ Đã tìm thấy ${catalog.size} môn học.`);

    const subjectRows = Array.from(catalog.values()).map((c) => ({
      faculty: c.faculty,
      code: c.code,
      type: c.type,
      name: c.name,
      cps: c.cps,
      requisites: c.requisites,
      updated_at: new Date().toISOString(),
    }));

    console.log(`📤 Đang upsert ${subjectRows.length} môn vào bảng [subject_list]...`);
    // Batch in chunks of 200
    const CHUNK_SIZE = 200;
    for (let i = 0; i < subjectRows.length; i += CHUNK_SIZE) {
      const chunk = subjectRows.slice(i, i + CHUNK_SIZE);
      const { error } = await supabase.from('subject_list').upsert(chunk, { onConflict: 'code' });
      if (error) {
        console.error(`❌ Lỗi upsert subject_list chunk ${i / CHUNK_SIZE + 1}:`, error.message);
      }
    }
    console.log('✅ Hoàn thành bảng [subject_list]!');
  } else {
    console.warn('⚠️ Không tìm thấy sheet Subj. List trong file Excel!');
  }

  // 2. Seed Sequence Sheets -> sequence_mapping
  const targetSheets = ['CS-AI', 'CS-SD', 'MCMN-SM', 'MCMN-PR', 'BUS-BA', 'BUS-MKT', 'BUS-IB'];
  const sequenceRows: any[] = [];

  for (const sheetName of wb.SheetNames) {
    const matched = targetSheets.find((ts) => ts.toLowerCase() === sheetName.toLowerCase());
    if (matched) {
      console.log(`🔍 Đang parse sheet lộ trình [${matched}]...`);
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' }) as any[][];
      const parsed = parseExcelSequenceSheet(matched, rows);

      if (parsed) {
        let totalTermsInSheet = 0;
        for (const intake of Object.values(parsed.intakes)) {
          for (const term of intake.terms) {
            sequenceRows.push({
              sheet_code: parsed.sheetCode,
              intake_raw: intake.intakeRaw,
              intake_code: intake.intakeCode,
              term_index: term.termIndex,
              term_name: term.termName,
              courses: term.courses,
              total_courses: intake.totalCoursesCount,
            });
            totalTermsInSheet++;
          }
        }
        console.log(`  -> Sheet [${parsed.sheetCode}]: ${Object.keys(parsed.intakes).length} intakes (${totalTermsInSheet} terms)`);
      }
    }
  }

  if (sequenceRows.length > 0) {
    console.log(`📤 Đang upsert ${sequenceRows.length} dòng vào bảng [sequence_mapping]...`);
    const CHUNK_SIZE = 100;
    for (let i = 0; i < sequenceRows.length; i += CHUNK_SIZE) {
      const chunk = sequenceRows.slice(i, i + CHUNK_SIZE);
      const { error } = await supabase
        .from('sequence_mapping')
        .upsert(chunk, { onConflict: 'sheet_code,intake_code,term_index' });
      if (error) {
        console.error(`❌ Lỗi upsert sequence_mapping chunk ${i / CHUNK_SIZE + 1}:`, error.message);
      }
    }
    console.log('✅ Hoàn thành bảng [sequence_mapping]!');
  } else {
    console.warn('⚠️ Không có dòng dữ liệu sequence nào để nạp!');
  }

  console.log('🎉 [SEED COMPLETE] Hoàn thành toàn bộ quá trình seed dữ liệu lên Supabase!');
}

main().catch((err) => {
  console.error('❌ Lỗi ngoại lệ trong quá trình seed:', err);
  process.exit(1);
});
