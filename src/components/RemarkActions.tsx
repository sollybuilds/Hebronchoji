import React from 'react';

interface RemarkActionsProps {
  autoRemark: string;
  value: string;
  onChange: (value: string) => void;
}

const linkButtonClass =
  'text-[11px] font-bold underline underline-offset-2 rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-pink-500 disabled:cursor-not-allowed disabled:text-slate-400 disabled:no-underline';

export const RemarkActions: React.FC<RemarkActionsProps> = ({ autoRemark, value, onChange }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <p className="text-[11px] text-slate-500">
      {autoRemark ? 'Automatic remark is used if left blank.' : 'An automatic remark appears once scores are entered.'}
    </p>
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={() => onChange(autoRemark)}
        disabled={!autoRemark}
        className={`${linkButtonClass} text-pink-700 hover:text-pink-800`}
      >
        Use auto remark
      </button>
      <button
        type="button"
        onClick={() => onChange('')}
        disabled={!value}
        className={`${linkButtonClass} text-slate-600 hover:text-slate-900`}
      >
        Clear
      </button>
    </div>
  </div>
);
