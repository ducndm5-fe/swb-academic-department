import React from 'react';
import { ExamFormData } from '../../types/examDocuments';
import { HeaderDoc } from './HeaderDoc';
import { SignatureBlock } from './SignatureBlock';
import { formatDateVN, resolveAcademicSigner } from '../../utils/examDocuments/helpers';

interface DocAnswerDeliveryProps {
  formData: ExamFormData;
}

export const DocAnswerDelivery: React.FC<DocAnswerDeliveryProps> = ({ formData }) => {
  const signer = resolveAcademicSigner(formData);
  return (
    <div
      id="doc-delivery-answer"
      className="doc-container bg-white p-6 sm:p-8 w-full max-w-full mx-auto text-black border border-border-hairline shadow-xs print:shadow-none print:border-none print:p-0"
    >
      <HeaderDoc
        titleVi="BIÊN BẢN GIAO NHẬN BÀI THI"
        titleEn="ANSWER SHEET DELIVERY RECORD"
        formCode="07.12-BM/ĐH/HDCV/FE 1/0"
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
          Đã bàn giao / Delivered Bài thi môn / Answer sheet of:{' '}
          <strong className="text-blue-900 underline underline-offset-2">{formData.courseName || '__________________'}</strong> cho / for:
        </div>
      </div>

      <div className="overflow-x-auto my-4">
        <table className="w-full border-collapse border border-black text-[10px] leading-tight">
          <thead>
            <tr className="bg-gray-100 print:bg-transparent font-bold text-center text-black">
              <th className="border border-black px-1 py-1.5 w-7 text-center align-middle">
                TT<br /><span className="text-[8.5px] font-normal text-gray-700">No.</span>
              </th>
              <th className="border border-black px-1.5 py-1.5 w-36 text-center align-middle">
                Họ và tên người nhận<br /><span className="text-[8.5px] font-normal text-gray-700">Receiver</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-14 text-center align-middle">
                Số lượng bài thi giấy<br /><span className="text-[8.5px] font-normal text-gray-700">No. of answer sheet</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-12 text-center align-middle">
                Số tờ<br /><span className="text-[8.5px] font-normal text-gray-700">No. of pages</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-14 text-center align-middle">
                Phần thi<br /><span className="text-[8.5px] font-normal text-gray-700">Exam part</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Phòng chấm<br /><span className="text-[8.5px] font-normal text-gray-700">Grading Dept</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Ký nhận<br /><span className="text-[8.5px] font-normal text-gray-700">Signature</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Tổng số bài giấy thu lại<br /><span className="text-[8.5px] font-normal text-gray-700">Received answer sheet</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-12 text-center align-middle">
                Số tờ<br /><span className="text-[8.5px] font-normal text-gray-700">No. of pages</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Ký trả<br /><span className="text-[8.5px] font-normal text-gray-700">Signature</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Người chấm 1<br /><span className="text-[8.5px] font-normal text-gray-700">Marker 1</span>
              </th>
              <th className="border border-black px-1 py-1.5 w-16 text-center align-middle">
                Người chấm 2<br /><span className="text-[8.5px] font-normal text-gray-700">Marker 2</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="h-11">
              <td className="border border-black px-1 py-1 text-center font-medium text-slate-800">1</td>
              <td className="border border-black px-1.5 py-1 font-semibold text-blue-900 text-center">
                {formData.proctor1Name || 'Giám thị 1'}
              </td>
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center text-blue-900">Final</td>
              <td className="border border-black px-1 py-1 text-center text-blue-900">Academic</td>
              <td className="border border-black px-1 py-1 text-center align-middle" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
            </tr>

            <tr className="h-11">
              <td className="border border-black px-1 py-1 text-center font-medium text-slate-800">2</td>
              <td className="border border-black px-1.5 py-1 font-semibold text-blue-900 text-center">
                {formData.proctor2Name || 'Giám thị 2'}
              </td>
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center text-blue-900">Final</td>
              <td className="border border-black px-1 py-1 text-center text-blue-900">Academic</td>
              <td className="border border-black px-1 py-1 text-center align-middle" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center align-middle" />
              <td className="border border-black px-1 py-1 text-center" />
              <td className="border border-black px-1 py-1 text-center" />
            </tr>

            {[3, 4].map((no) => (
              <tr key={no} className="h-9">
                <td className="border border-black px-1 py-1 text-center text-gray-500 font-medium">{no}</td>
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
