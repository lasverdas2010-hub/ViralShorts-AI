import React from 'react';
import { ShortIdea, Language } from '../types';
import { BrainCircuit } from './Icons';
import { translations } from '../translations';

interface IdeaCardProps {
  idea: ShortIdea;
  index: number;
  language: Language;
  onClick: () => void;
  isSelected: boolean;
}

const IdeaCard: React.FC<IdeaCardProps> = ({ idea, index, language, onClick, isSelected }) => {
  const t = translations[language];

  return (
    <button 
      onClick={onClick}
      className={`text-left w-full h-full relative overflow-hidden transition-all duration-300 rounded-xl p-6 border shadow-lg group
        ${isSelected 
            ? 'bg-indigo-900/40 border-indigo-500 shadow-indigo-500/20 scale-[1.02]' 
            : 'bg-slate-900 border-slate-800 hover:border-indigo-500/50 hover:bg-slate-800/80 hover:-translate-y-1'
        }
      `}
    >
      <div className={`absolute top-0 right-0 p-4 transition-opacity ${isSelected ? 'opacity-30' : 'opacity-10 group-hover:opacity-20'}`}>
        <h1 className={`text-6xl font-bold ${isSelected ? 'text-indigo-400' : 'text-slate-700'}`}>{index + 1}</h1>
      </div>
      
      <div className="relative z-10">
        <div className="flex items-center gap-2 mb-3">
          <span className={`text-xs font-bold px-2 py-1 rounded-full uppercase tracking-wider ${isSelected ? 'bg-indigo-500 text-white' : 'bg-indigo-500/20 text-indigo-300'}`}>
            {idea.estimatedEngagement}
          </span>
          <span className="bg-slate-950/50 text-slate-400 text-xs font-medium px-2 py-1 rounded-full border border-slate-800">
            {idea.visualStyle}
          </span>
        </div>

        <h3 className={`text-xl font-bold mb-2 transition-colors ${isSelected ? 'text-white' : 'text-white group-hover:text-indigo-400'}`}>
          {idea.title}
        </h3>

        <div className={`rounded-lg p-3 mb-4 border transition-colors ${isSelected ? 'bg-indigo-950/50 border-indigo-500/30' : 'bg-slate-950/50 border-slate-800/50'}`}>
            <p className="text-sm text-indigo-200 font-mono">
                <span className="text-indigo-500 font-bold mr-2">{t.hook}:</span>
                "{idea.hook}"
            </p>
        </div>

        <p className="text-slate-300 text-sm mb-4 leading-relaxed">
          {idea.description}
        </p>

        {idea.reasoning && (
          <div className="mt-4 pt-4 border-t border-slate-800 flex items-start gap-2">
            <BrainCircuit className="w-4 h-4 text-purple-400 mt-0.5 flex-shrink-0" />
            <p className="text-xs text-purple-200/80 italic">
               {t.geminiThought}: {idea.reasoning}
            </p>
          </div>
        )}
      </div>

      {/* Selection Indicator Ring */}
      {isSelected && (
          <div className="absolute inset-0 border-2 border-indigo-500 rounded-xl pointer-events-none"></div>
      )}
    </button>
  );
};

export default IdeaCard;