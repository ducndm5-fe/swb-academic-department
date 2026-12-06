import React from 'react';
import { ExamFormData, ExamStudent } from '../../types/examDocuments';
import { HeaderDoc } from './HeaderDoc';
import { DocMetaGrid } from './DocMetaGrid';
import { SignatureBlock } from './SignatureBlock';
import { resolveAcademicSigner } from '../../utils/examDocuments/helpers';

interface DocAttendanceProps {
  formData: ExamFormData;
  students: ExamStudent[];
}

export const DocAttendance: React.FC<DocAttendanceProps> = ({ formData, students }) => {
  const examTitleVi = `DANH SÁCH SINH VIÊN THI ${formData.examName || 'PROGRESS TEST'}`;
  const examTitleEn = `LIST OF STUDENTS TAKING ${formData.examName || 'PROGRESS TEST'}`;
  const signer = resolveAcademicSigner(formData);

  return (
    <div
      id="doc-attendance"
      className="doc-container bg-white p-6 sm:p-8 w-full max-w-full mx-auto text-black border border-border-hairline shadow-xs print:shadow-none print:border-none print:p-0"
    >
      <HeaderDoc
        titleVi={examTitleVi}
        titleEn={examTitleEn}
        formCode="07.03-BM/ĐH/HDCV/FE 1/0"
      />

      <DocMetaGrid formData={formData} />

      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-black text-[11px] leading-tight">
          <thead>
            <tr className="bg-gray-100 print:bg-transparent font-bold text-center text-black">
              <th className="border border-black px-2 py-2 w-12 text-center align-middle">
                STT<br /><span className="text-[10px] font-normal text-gray-700">No.</span>
              </th>
              <th className="border border-black px-3 py-2 w-36 text-center align-middle">
                MSSV<br /><span className="text-[10px] font-normal text-gray-700">Student ID</span>
              </th>
              <th className="border border-black px-4 py-2 text-center align-middle">
                Họ và tên<br /><span className="text-[10px] font-normal text-gray-700">Full name</span>
              </th>
              <th className="border border-black px-3 py-2 w-48 text-center align-middle">
                Ghi chú<br /><span className="text-[10px] font-normal text-gray-700">Note</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {students.length > 0 ? (
              students.map((student) => (
                <tr key={student.studentId + student.index} className="hover:bg-slate-50 print:hover:bg-transparent">
                  <td className="border border-black px-2 py-1.5 text-center font-medium text-slate-800">
                    {student.index}
                  </td>
                  <td className="border border-black px-3 py-1.5 text-center font-mono font-bold text-blue-900">
                    {student.studentId}
                  </td>
                  <td className="border border-black px-4 py-1.5 font-semibold text-blue-900">
                    {student.fullName}
                  </td>
                  <td className="border border-black px-3 py-1.5 text-blue-900">
                    {student.note || ''}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className="border border-black py-8 text-center text-gray-500 italic">
                  Chưa có sinh viên nào. Vui lòng nhập danh sách vào biểu mẫu bên trên.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex items-center justify-between text-[11px] text-gray-700 pt-2 border-t border-gray-300">
        <div>
          Tổng số sinh viên: <strong className="text-blue-900 font-bold">{students.length}</strong>
        </div>
        <div className="italic text-[10px]">
          Swinburne Vietnam - Examination Documents System
        </div>
      </div>

      <div className="mt-8 grid grid-cols-3 gap-6 pt-4 border-t border-gray-200">
        <div>
          <SignatureBlock
            type="huong"
            name={signer.name}
            title={signer.roleVi}
            subtitle={signer.roleEn}
            instruction="(Ký, ghi rõ họ tên)"
          />
        </div>
        <div>
          <SignatureBlock
            type="proctor1"
            name={formData.proctor1Name || 'Giám thị 1'}
            title="Giám thị trông thi 1/ Proctor 1"
            subtitle="Sign / Name"
            instruction="(Ký tươi, ghi rõ họ tên)"
          />
        </div>
        <div>
          <SignatureBlock
            type="proctor2"
            name={formData.proctor2Name || 'Giám thị 2'}
            title="Giám thị trông thi 2/ Proctor 2"
            subtitle="Sign / Name"
            instruction="(Ký, ghi rõ họ tên)"
          />
        </div>
      </div>
    </div>
  );
};
