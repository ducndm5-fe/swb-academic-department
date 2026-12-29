import React from 'react';

interface SignatureProps {
  type?: 'proctor1' | 'proctor2' | 'huong' | 'custom';
  name: string;
  font?: string;
  imageUrl?: string;
  title?: string;
  subtitle?: string;
  instruction?: string;
  showSignature?: boolean;
  showPrintedName?: boolean;
}

export const SignatureBlock: React.FC<SignatureProps> = ({
  name,
  title,
  subtitle,
  instruction = '(Ký, ghi rõ họ tên)',
}) => {
  return (
    <div className="flex flex-col items-center text-center">
      {title && <div className="font-bold text-[13px] text-black leading-snug">{title}</div>}
      {subtitle && <div className="italic text-[11px] text-gray-700 leading-snug">{subtitle}</div>}
      {instruction && <div className="italic text-[10px] text-gray-600 mt-0.5">{instruction}</div>}

      <div className="w-full flex items-center justify-center my-1">
        <div className="h-19 w-full"></div>
      </div>

      <div className="font-semibold text-[13px] text-blue-900 pt-0.5">
        {name}
      </div>
    </div>
  );
};
