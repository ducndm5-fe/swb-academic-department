import React from 'react';
import { ExamFormData } from '../../types/examDocuments';
import { HeaderDoc } from './HeaderDoc';
import { SignatureBlock } from './SignatureBlock';
import { formatDateParts, formatDateVN, resolveAcademicSigner } from '../../utils/examDocuments/helpers';

interface DocExamIncidentProps {
  formData: ExamFormData;
}

export const DocExamIncident: React.FC<DocExamIncidentProps> = ({ formData }) => {
  const { day, month, year } = formatDateParts(formData.examDate);
  const signer = resolveAcademicSigner(formData);

  return (
    <div
      id="doc-incident"
      className="doc-container bg-white p-6 sm:p-8 w-full max-w-full mx-auto text-black border border-border-hairline shadow-xs print:shadow-none print:border-none print:p-0"
    >
      <HeaderDoc
        titleVi="BIÊN BẢN GHI NHẬN SỰ CỐ TRONG PHÒNG THI"
        titleEn="EXAM INCIDENT REPORT"
        formCode="07.15-BM/ĐH/HDCV/FE 1/0"
      />

      <div className="space-y-1.5 text-[12px] my-3 leading-relaxed border-b border-gray-300 pb-3">
        <div className="flex">
          <span className="w-52 font-bold text-black">Môn thi / Course:</span>
          <span className="font-bold text-blue-900 underline underline-offset-4 flex-1">
            {formData.courseName || '_____________________________________________________________________'}
          </span>
        </div>
        <div className="flex">
          <span className="w-52 font-bold text-black">Phòng thi / Exam room No.:</span>
          <span className="font-bold text-blue-900 underline underline-offset-4 flex-1">
            {formData.examRoom || '_________________________________________________________'}
          </span>
        </div>
        <div className="flex">
          <span className="w-52 font-bold text-black">Ngày thi / Exam date:</span>
          <span className="font-semibold text-blue-900 underline underline-offset-4 flex-1">
            {formatDateVN(formData.examDate) || '_______________________________________________________________'}
          </span>
        </div>
        <div className="flex">
          <span className="w-52 font-bold text-black">Ca thi (giờ) / Slot:</span>
          <span className="font-semibold text-blue-900 underline underline-offset-4 flex-1">
            {formData.examSlot || '__________________________________________________________________'}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto my-4">
        <table className="w-full border-collapse border border-black text-[9.5px] leading-tight">
          <thead>
            <tr className="bg-gray-100 print:bg-transparent font-bold text-center text-black">
              <th className="border border-black px-1 py-1.5 w-7 text-center align-middle">
                STT<br /><span className="text-[8.5px] font-normal text-gray-700">No.</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                MSSV<br /><span className="text-[8.5px] font-normal text-gray-700">Student ID</span>
              </th>
              <th className="border border-black px-1.5 py-1.5 w-32 text-center align-middle">
                HỌ & TÊN<br /><span className="text-[8.5px] font-normal text-gray-700">Full name</span>
              </th>
              <th className="border border-black px-1.5 py-1.5 w-40 text-center align-middle">
                SINH VIÊN GHI NHẬN SỰ CỐ PHÒNG THI<br />
                <span className="text-[8.5px] font-normal text-gray-700">Student who records incident<sup>1</sup></span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                CHỮ KÝ SINH VIÊN<br />
                <span className="text-[8.5px] font-normal text-gray-700">Signature</span>
              </th>
              <th className="border border-black px-1.5 py-1.5 w-40 text-center align-middle">
                XÁC NHẬN SỰ CỐ TRONG PHÒNG THI<br />
                <span className="text-[8.5px] font-normal text-gray-700">Confirmation about incident<sup>2</sup></span>
              </th>
              <th className="border border-black px-1.5 py-1.5 w-40 text-center align-middle">
                BIỆN PHÁP XỬ LÝ (Trong/sau khi thi)<br />
                <span className="text-[8.5px] font-normal text-gray-700">Handling method<sup>3</sup></span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                KÝ TÊN<br /><span className="text-[8.5px] font-normal text-gray-700">Signature</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-14 text-center align-middle">
                GHI CHÚ<br /><span className="text-[8.5px] font-normal text-gray-700">Note</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {[1, 2, 3, 4].map((num) => (
              <tr key={num} className="h-14">
                <td className="border border-black px-1 py-1 text-center font-medium">
                  {num}.
                </td>
                <td className="border border-black px-1 py-1" />
                <td className="border border-black px-1.5 py-1" />
                <td className="border border-black px-1.5 py-1" />
                <td className="border border-black px-1 py-1" />
                <td className="border border-black px-1.5 py-1" />
                <td className="border border-black px-1.5 py-1" />
                <td className="border border-black px-1.5 py-1" />
                <td className="border border-black px-1.5 py-1" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 space-y-1 text-[10px] text-gray-700 italic border-t border-gray-300 pt-2.5 leading-relaxed">
        <div>
          <sup>1</sup> Cột này dành cho Sinh viên ghi nhận sự cố. / <em>This column is for students recording the exam incident.</em>
        </div>
        <div>
          <sup>2</sup> Cột này chỉ dành cho cán bộ IT hoặc Giám thị / <em>This column is only for IT staff or Proctor.</em>
        </div>
        <div>
          <sup>3</sup> Cột này dành cho Trưởng Ban Đào Tạo, cán bộ IT (trường hợp sự cố kỹ thuật thì phải xử lý ngay) / <em>This column is for Head of Academic Department, or Head of IT Department (in case there is a technical issue needed to be handled immediately)</em>
        </div>
      </div>

      <div className="mt-6 pt-3">
        <div className="text-right italic text-[11.5px] mb-3">
          Đà Nẵng, ngày / date <span className="font-bold text-blue-900 not-italic">{day}</span> tháng / month <span className="font-bold text-blue-900 not-italic">{month}</span> năm / year <span className="font-bold text-blue-900 not-italic">{year}</span>
        </div>

        <div className="grid grid-cols-3 gap-6 text-center pt-2 border-t border-gray-200">
          <div>
            <SignatureBlock
              type="huong"
              name={signer.name}
              title={signer.roleVi}
              subtitle={signer.roleEn}
              instruction="(Signature, full name and position)"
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
    </div>
  );
};
