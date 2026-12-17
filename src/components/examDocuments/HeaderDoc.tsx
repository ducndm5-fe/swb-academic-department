import React, { useState } from 'react';
import { SWINBURNE_LOGO_URL } from '../../utils/examDocuments/constants';

interface HeaderDocProps {
  titleVi: string;
  titleEn: string;
  formCode?: string;
  showLocationSubtitle?: boolean;
}

export const HeaderDoc: React.FC<HeaderDocProps> = ({
  titleVi,
  titleEn,
  formCode,
  showLocationSubtitle = true,
}) => {
  const [logoFailed, setLogoFailed] = useState(false);

  return (
    <div className="border-b border-black/20 pb-3 mb-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          {!logoFailed ? (
            <img
              src={SWINBURNE_LOGO_URL}
              alt="Swinburne Logo"
              className="h-12 w-auto object-contain shrink-0"
              referrerPolicy="no-referrer"
              onError={() => setLogoFailed(true)}
            />
          ) : (
            <div className="h-12 px-2.5 bg-[#DC241F] text-white flex flex-col justify-center items-start leading-tight rounded-md shrink-0">
              <span className="font-extrabold text-[13px] tracking-wider uppercase">SWIN</span>
              <span className="font-extrabold text-[13px] tracking-wider uppercase text-black bg-white px-1 -mx-0.5">BUR</span>
              <span className="font-extrabold text-[13px] tracking-wider uppercase">* NE *</span>
            </div>
          )}
          <div>
            <div className="text-[13px] font-bold text-black tracking-tight uppercase leading-none">
              Swinburne Vietnam
            </div>
            {showLocationSubtitle && (
              <div className="text-[11px] text-gray-700 font-medium tracking-tight">
                Danang Location · Academic Department
              </div>
            )}
          </div>
        </div>

        {formCode && (
          <div className="text-right">
            <span className="text-[10px] font-mono text-gray-700 border border-gray-300 px-2 py-0.5 rounded-md">
              {formCode}
            </span>
          </div>
        )}
      </div>

      <div className="text-center mt-3">
        <h1 className="text-[17px] font-extrabold text-black uppercase tracking-wide leading-tight">
          {titleVi}
        </h1>
        <h2 className="text-[12.5px] font-bold text-gray-800 uppercase tracking-wider mt-0.5">
          {titleEn}
        </h2>
      </div>
    </div>
  );
};
