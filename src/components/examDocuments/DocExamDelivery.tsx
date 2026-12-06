import React from 'react';
import { ExamFormData } from '../../types/examDocuments';
import { HeaderDoc } from './HeaderDoc';
import { SignatureBlock } from './SignatureBlock';
import {
  formatDateVN,
  getExamHandoverTime,
  resolveAcademicSigner,
} from '../../utils/examDocuments/helpers';

interface DocExamDeliveryProps {
  formData: ExamFormData;
}

export const DocExamDelivery: React.FC<DocExamDeliveryProps> = ({ formData }) => {
  const handoverTime = getExamHandoverTime(formData.examSlot);
  const signer = resolveAcademicSigner(formData);

  return (
    <div
      id="doc-delivery-exam"
      className="doc-container bg-white p-6 sm:p-8 w-full max-w-full mx-auto text-black border border-border-hairline shadow-xs print:shadow-none print:border-none print:p-0"
    >
      <HeaderDoc
        titleVi="BIÊN BẢN GIAO NHẬN TÀI LIỆU THI"
        titleEn="EXAM SHEET DELIVERY RECORD"
        formCode="07.08-BM/ĐH/HDCV/FE 1/0"
      />

      <div className="text-[12px] space-y-1.5 my-3 leading-relaxed">
        <div>
          Hôm nay/ Today, vào ngày/ on <strong className="text-blue-900 underline underline-offset-2">{formatDateVN(formData.examDate)}</strong>, Tại /At:{' '}
          <strong className="text-blue-900">Swinburne Vietnam - Da Nang</strong>
        </div>
        <div>
          {signer.roleVi} / {signer.roleEn}:{' '}
          <strong className="text-blue-900 underline underline-offset-2">{signer.name}</strong>
        </div>
        <div>
          Đã bàn giao / Delivered Tài liệu thi môn/ Exam sheet of:{' '}
          <strong className="text-blue-900 underline underline-offset-2">{formData.courseName || '__________________'}</strong> cho / for:
        </div>
      </div>

      <div className="overflow-x-auto my-4">
        <table className="w-full border-collapse border border-black text-[10px] leading-tight">
          <thead>
            <tr className="bg-gray-100 print:bg-transparent font-bold text-center text-black">
              <th className="border border-black px-1 py-1.5 w-7 text-center align-middle">
                TT<br /><span className="text-[9px] font-normal text-gray-700">No.</span>
              </th>
              <th className="border border-black px-1.5 py-1.5 w-36 text-center align-middle">
                Họ và tên giám thị<br /><span className="text-[9px] font-normal text-gray-700">Proctor’s Full name</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Phòng thi<br /><span className="text-[9px] font-normal text-gray-700">Room no.</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Số lượng đề thi giấy (nếu có)<br /><span className="text-[9px] font-normal text-gray-700">No. of exam sheet (if any)</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-14 text-center align-middle">
                Giờ nhận<br /><span className="text-[9px] font-normal text-gray-700">Received time</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-20 text-center align-middle">
                Ký nhận<br /><span className="text-[9px] font-normal text-gray-700">Signature (when received)</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Tổng số đề thu lại (nếu có)<br /><span className="text-[9px] font-normal text-gray-700">No. of returned exam sheet</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Tổng số bài giấy thu lại (nếu có)<br /><span className="text-[9px] font-normal text-gray-700">No. of received answer sheet</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-14 text-center align-middle">
                Giờ trả<br /><span className="text-[9px] font-normal text-gray-700">Returned time</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-20 text-center align-middle">
                Ký trả<br /><span className="text-[9px] font-normal text-gray-700">Signature (when returned)</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Ghi chú<br /><span className="text-[9px] font-normal text-gray-700">Note</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="h-12">
              <td className="border border-black px-1 py-1 text-center font-medium text-slate-800">1</td>
              <td className="border border-black px-1.5 py-1 font-semibold text-blue-900 text-center">
                {formData.proctor1Name || 'Giám thị 1'}
              </td>
              <td className="border border-black px-1 py-1 text-center font-bold text-blue-900">
                {formData.examRoom}
              </td>
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center font-semibold text-blue-900">
                {handoverTime}
              </td>
              <td className="border border-black px-1 py-0.5 text-center align-middle" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
            </tr>

            <tr className="h-12">
              <td className="border border-black px-1 py-1 text-center font-medium text-slate-800">2</td>
              <td className="border border-black px-1.5 py-1 font-semibold text-blue-900 text-center">
                {formData.proctor2Name || 'Giám thị 2'}
              </td>
              <td className="border border-black px-1 py-1 text-center font-bold text-blue-900">
                {formData.examRoom}
              </td>
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center font-semibold text-blue-900">
                {handoverTime}
              </td>
              <td className="border border-black px-1 py-0.5 text-center align-middle" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-0.5 text-center align-middle" />
              <td className="border border-black px-1 py-1 text-center" />
            </tr>

            {[3, 4].map((no) => (
              <tr key={no} className="h-9 text-gray-400">
                <td className="border border-black px-1 py-1 text-center font-normal">{no}</td>
                <td className="border border-black px-1.5 py-1" />
                <td className="border border-black px-1 py-1 text-center" />
                <td className="border border-black px-1 py-1 text-center" />
                <td className="border border-black px-1 py-1 text-center" />
                <td className="border border-black px-1 py-1 text-center" />
                <td className="border border-black px-1 py-1 text-center" />
                <td className="border border-black px-1 py-1 text-center" />
                <td className="border border-black px-1 py-1 text-center" />
                <td className="border border-black px-1 py-1 text-center" />
                <td className="border border-black px-1 py-1 text-center" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-8 flex justify-end">
        <div className="w-64">
          <SignatureBlock
            type="huong"
            name={signer.name}
            title={signer.roleVi}
            subtitle={signer.roleEn}
            instruction="(Ký, ghi rõ họ tên)"
          />
        </div>
      </div>
    </div>
  );
};
