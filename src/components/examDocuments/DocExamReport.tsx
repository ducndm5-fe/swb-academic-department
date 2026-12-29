import React from 'react';
import { ExamFormData } from '../../types/examDocuments';
import { HeaderDoc } from './HeaderDoc';
import { SignatureBlock } from './SignatureBlock';
import { formatDateParts, formatDateVN, resolveAcademicSigner } from '../../utils/examDocuments/helpers';

interface DocExamReportProps {
  formData: ExamFormData;
}

export const DocExamReport: React.FC<DocExamReportProps> = ({ formData }) => {
  const { day, month, year } = formatDateParts(formData.examDate);
  const signer = resolveAcademicSigner(formData);

  return (
    <div
      id="doc-report"
      className="doc-container bg-white p-6 sm:p-8 w-full max-w-full mx-auto text-black border border-border-hairline shadow-xs print:shadow-none print:border-none print:p-0"
    >
      <HeaderDoc
        titleVi="BÁO CÁO TÌNH HÌNH THI"
        titleEn="EXAM REPORT"
        formCode="07.11-BM/ĐH/HDCV/FE 1/0"
      />

      <div className="space-y-1.5 text-[12px] my-3 leading-relaxed border-b border-gray-300 pb-3">
        <div className="flex">
          <span className="w-52 font-bold text-black">Kỳ thi / Exam:</span>
          <span className="font-bold text-blue-900 underline underline-offset-4 flex-1">
            {formData.examName || '_____________________________________________________________________'}
          </span>
        </div>
        <div className="flex">
          <span className="w-52 font-bold text-black">Ngày thi / Exam date:</span>
          <span className="font-semibold text-blue-900 underline underline-offset-4 flex-1">
            {formatDateVN(formData.examDate) || '_______________________________________________________________'}
          </span>
        </div>
        <div className="flex">
          <span className="w-52 font-bold text-black">Ca thi / Exam slot:</span>
          <span className="font-semibold text-blue-900 underline underline-offset-4 flex-1">
            {formData.examSlot || '__________________________________________________________________'}
          </span>
        </div>
        <div className="flex">
          <span className="w-52 font-bold text-black">Phòng thi / Exam Room No.:</span>
          <span className="font-bold text-blue-900 underline underline-offset-4 flex-1">
            {formData.examRoom || '_________________________________________________________'}
          </span>
        </div>
        <div className="flex">
          <span className="w-52 font-bold text-black">Môn thi / Course:</span>
          <span className="font-bold text-blue-900 underline underline-offset-4 flex-1">
            {formData.courseName || '___________________________________________________________________'}
          </span>
        </div>
      </div>

      <div className="my-3 text-[12px] leading-relaxed">
        <h3 className="font-bold text-[12.5px] uppercase tracking-wide text-black mb-2">
          I. TÌNH HÌNH BUỔI THI / SITUATION
        </h3>

        <div className="pl-2 space-y-3">
          <div>
            <div className="font-semibold text-black">
              1. Công tác tổ chức / Organizational activities
            </div>
            <div className="pl-4 space-y-1 mt-1">
              <div className="flex">
                <span className="w-48 text-gray-800">- Cơ sở vật chất / Facilities:</span>
                <span className="flex-1 border-b border-dotted border-gray-500 min-h-[18px]"></span>
              </div>
              <div className="flex">
                <span className="w-48 text-gray-800">- Tài liệu thi / Exam documents:</span>
                <span className="flex-1 border-b border-dotted border-gray-500 min-h-[18px]"></span>
              </div>
            </div>
          </div>

          <div>
            <div className="font-semibold text-black">
              2. Sinh viên vào muộn / Students who are late
            </div>
            <div className="pl-4 mt-1">
              <div className="w-full border-b border-dotted border-gray-500 min-h-[22px]"></div>
            </div>
          </div>

          <div>
            <div className="font-semibold text-black">
              3. Sinh viên vi phạm quy chế thi / Students who violate the exam regulations
            </div>
            <div className="pl-4 space-y-1 mt-1">
              <div className="w-full border-b border-dotted border-gray-500 min-h-[20px]"></div>
              <div className="w-full border-b border-dotted border-gray-500 min-h-[20px]"></div>
            </div>
          </div>

          <div>
            <div className="font-semibold text-black">
              4. Tình trạng đề thi / Exam sheets status
            </div>
            <div className="pl-4 mt-1">
              <div className="w-full border-b border-dotted border-gray-500 min-h-[22px]"></div>
            </div>
          </div>

          <div>
            <div className="font-semibold text-black">
              5. Khác / Others
            </div>
            <div className="pl-4 mt-1">
              <div className="w-full border-b border-dotted border-gray-500 min-h-[22px]"></div>
            </div>
          </div>
        </div>
      </div>

      <div className="my-4 text-[12px] leading-relaxed">
        <h3 className="font-bold text-[12.5px] uppercase tracking-wide text-black mb-2">
          II. CÁC ĐỀ XUẤT VÀ CÁCH KHẮC PHỤC / RECOMMENDATIONS AND REMEDIES
        </h3>
        <div className="space-y-1.5 pl-2">
          <div className="w-full border-b border-dotted border-gray-500 min-h-[22px]"></div>
          <div className="w-full border-b border-dotted border-gray-500 min-h-[22px]"></div>
        </div>
      </div>

      <div className="mt-8 pt-4">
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
