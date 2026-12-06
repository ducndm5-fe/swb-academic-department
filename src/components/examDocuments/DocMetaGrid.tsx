import React from 'react';
import { ExamFormData } from '../../types/examDocuments';
import { formatDateVN } from '../../utils/examDocuments/helpers';

interface DocMetaGridProps {
  formData: ExamFormData;
}

export const DocMetaGrid: React.FC<DocMetaGridProps> = ({ formData }) => {
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[12px] mb-3 leading-relaxed border-b border-gray-300 pb-2.5">
      <div>
        <span className="font-bold text-black">Tên cơ sở/ Location:</span>{' '}
        <span className="text-blue-900 font-semibold">{formData.location || 'Swinburne Vietnam – Da Nang'}</span>
      </div>
      <div>
        <span className="font-bold text-black">Phòng thi/ Exam room:</span>{' '}
        <span className="text-blue-900 font-bold">{formData.examRoom || '__________________'}</span>
      </div>
      <div>
        <span className="font-bold text-black">Môn/ Course:</span>{' '}
        <span className="text-blue-900 font-bold">{formData.courseName || '__________________'}</span>
      </div>
      <div>
        <span className="font-bold text-black">Ngày thi/ Exam date:</span>{' '}
        <span className="text-blue-900 font-semibold">{formatDateVN(formData.examDate) || '__________________'}</span>
      </div>
      <div>
        <span className="font-bold text-black">Giờ thi/ Exam time:</span>{' '}
        <span className="text-blue-900 font-semibold">{formData.examSlot || '__________________'}</span>
      </div>
      <div>
        <span className="font-bold text-black">Giám thị 1/ Proctor 1:</span>{' '}
        <span className="text-blue-900 font-semibold">{formData.proctor1Name || '__________________'}</span>
      </div>
      <div>
        <span className="font-bold text-black">Giám thị 2/ Proctor 2:</span>{' '}
        <span className="text-blue-900 font-semibold">{formData.proctor2Name || '__________________'}</span>
      </div>
    </div>
  );
};
