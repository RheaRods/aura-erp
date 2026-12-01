import React from 'react';

/** Placeholder body for a sub-tab that has no features yet. */
export function EmptyTab({ icon: Icon, title, description, phase }) {
  return (
    <div className="bg-white border border-dashed border-slate-300 rounded-lg px-6 py-14 text-center">
      {Icon && <Icon className="w-8 h-8 text-slate-300 mx-auto mb-3" />}
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">{description}</p>
      {phase && (
        <span className="inline-block mt-4 text-xs font-medium text-slate-500 bg-slate-100 rounded-full px-2.5 py-1">
          Coming in {phase}
        </span>
      )}
    </div>
  );
}

export default EmptyTab;
