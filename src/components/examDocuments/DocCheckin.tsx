import React from 'react';
import { ExamFormData, ExamStudent } from '../../types/examDocuments';
import { HeaderDoc } from './HeaderDoc';
import { DocMetaGrid } from './DocMetaGrid';
import { SignatureBlock } from './SignatureBlock';
import { resolveAcademicSigner } from '../../utils/examDocuments/helpers';

interface DocCheckinProps {
  formData: ExamFormData;
  students: ExamStudent[];
}

export const DocCheckin: React.FC<DocCheckinProps> = ({ formData, students }) => {
  const examTitleVi = `DANH SÁCH SINH VIÊN THI ${formData.examName || 'PROGRESS TEST'}`;
  const examTitleEn = `LIST OF STUDENTS TAKING ${formData.examName || 'PROGRESS TEST'}`;
  const signer = resolveAcademicSigner(formData);

  return (
    <div
      id="doc-checkin"
      className="doc-container bg-white p-6 sm:p-8 w-full max-w-full mx-auto text-black border border-border-hairline shadow-xs print:shadow-none print:border-none print:p-0"
    >
      <HeaderDoc
        titleVi={examTitleVi}
        titleEn={examTitleEn}
        formCode="07.04-BM/ĐH/HDCV/FE 1/0"
      />

      <DocMetaGrid formData={formData} />

      <div className="overflow-x-auto">
        <table className="w-full border-collapse border border-black text-[11px] leading-tight">
          <thead>
            <tr className="bg-gray-100 print:bg-transparent font-bold text-center text-black">
              <th className="border border-black px-1.5 py-2 w-10 text-center align-middle">
                STT<br /><span className="text-[9.5px] font-normal text-gray-700">No.</span>
              </th>
              <th className="border border-black px-2 py-2 w-28 text-center align-middle">
                MSSV<br /><span className="text-[9.5px] font-normal text-gray-700">Student ID</span>
              </th>
              <th className="border border-black px-3 py-2 w-48 text-center align-middle">
                Họ và Tên<br /><span className="text-[9.5px] font-normal text-gray-700">Full name</span>
              </th>
              <th className="border border-black px-2 py-2 w-28 text-center align-middle">
                Ký tên/ Sign<br /><span className="text-[9.5px] font-normal text-gray-700">(Check-in)</span>
              </th>
              <th className="border border-black px-2 py-2 w-28 text-center align-middle">
                Ký tên/ Sign<br /><span className="text-[9.5px] font-normal text-gray-700">(Submission)</span>
              </th>
              <th className="border border-black px-2 py-2 w-14 text-center align-middle">
                Điểm<br /><span className="text-[9.5px] font-normal text-gray-700">Mark</span>
              </th>
              <th className="border border-black px-2 py-2 text-center align-middle">
                Ghi chú<br /><span className="text-[9.5px] font-normal text-gray-700">Note</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {students.length > 0 ? (
              students.map((student) => (
                <tr key={student.studentId + student.index} className="h-8">
                  <td className="border border-black px-1.5 py-1 text-center font-medium text-slate-800">
                    {student.index}
                  </td>
                  <td className="border border-black px-2 py-1 text-center font-mono font-bold text-blue-900">
                    {student.studentId}
                  </td>
                  <td className="border border-black px-3 py-1 font-semibold text-blue-900">
                    {student.fullName}
                  </td>
                  <td className="border border-black px-2 py-1 text-center" />
                  <td className="border border-black px-2 py-1 text-center" />
                  <td className="border border-black px-1 py-1 text-center font-medium" />
                  <td className="border border-black px-2 py-1 text-blue-900">
                    {student.note || ''}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={7} className="border border-black py-8 text-center text-gray-500 italic">
                  Chưa có sinh viên nào. Vui lòng nhập danh sách vào biểu mẫu bên trên.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 text-[12px] font-semibold text-black">
        Tổng số tờ giấy thi/ Total number of exam paper sheets:{' '}
        <span className="font-bold text-blue-900 underline decoration-dotted underline-offset-4 ml-1">
          {formData.totalPaperSheets ? `${formData.totalPaperSheets} tờ` : '______________________'}
        </span>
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
