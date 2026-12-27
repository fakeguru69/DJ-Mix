import React from 'react';
import { Play } from 'lucide-react';
import { PLAYBOOK_TECHNIQUES } from '../data/djCatalog';
import type { TransitionTechnique } from '../types/dj';

interface PlaybookViewProps {
  onDemoTechnique: (tech: TransitionTechnique) => void;
}

export const PlaybookView: React.FC<PlaybookViewProps> = ({ onDemoTechnique }) => {
  const pillars = Array.from(new Set(PLAYBOOK_TECHNIQUES.map((p) => p.pillar)));

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h2 className="font-display text-xl font-semibold text-slate-100">
          Creative DJ Techniques Playbook
        </h2>
        <p className="max-w-2xl text-sm text-slate-400">
          Every mixing technique researched for DJ Player—showing how pro DJs perform it, how Auto-DJ chooses it, and how you can trigger it live on a phone.
        </p>
      </div>

      {pillars.map((pillar) => {
        const items = PLAYBOOK_TECHNIQUES.filter((p) => p.pillar === pillar);
        return (
          <section key={pillar} className="space-y-3">
            <h3 className="border-b border-white/[0.08] pb-2 text-sm font-semibold text-slate-200">
              {pillar}
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#131720] p-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-100">{item.name}</h4>
                      <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                        {item.bestFor.split(',')[0]}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">{item.realCraft}</p>
                    <div className="space-y-1 border-t border-white/[0.06] pt-2 text-[11px] text-slate-400">
                      <p>
                        <span className="font-medium text-slate-200">Auto:</span> {item.autoBehavior}
                      </p>
                      <p>
                        <span className="font-medium text-slate-200">Semi-auto:</span> {item.semiAutoControl}
                      </p>
                    </div>
                  </div>

                  {item.techniqueId && (
                    <button
                      type="button"
                      onClick={() => onDemoTechnique(item.techniqueId!)}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/[0.1] bg-[#1a202c] px-3 text-xs font-semibold text-slate-100 transition-colors hover:border-[#ff5a36]/70 hover:bg-[#ff5a36]/15"
                    >
                      <Play className="h-3.5 w-3.5 fill-[#ff5a36] text-[#ff5a36]" />
                      Try This Transition Live
                    </button>
                  )}
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
};
