import React from 'react';
import { MIX_NOTE_SECTIONS, MIX_NOTE_SOURCES } from '../data/mixNotes';

export const MixNotesView: React.FC = () => {
  const jump = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-5 pb-4">
      <div className="space-y-1.5">
        <h2 className="font-display text-xl font-semibold text-slate-100">Mix notes</h2>
        <p className="text-sm leading-relaxed text-slate-400">
          The rules the automatic DJ is mixing by. A move is only used when the two songs can pay for it.
        </p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {MIX_NOTE_SECTIONS.map((section) => (
          <button
            key={section.id}
            type="button"
            onClick={() => jump(`notes-${section.id}`)}
            className="min-h-[40px] shrink-0 rounded-full border border-white/[0.1] bg-[#171b24] px-3 text-xs font-semibold text-slate-200"
          >
            {section.title}
          </button>
        ))}
      </div>

      {MIX_NOTE_SECTIONS.map((section) => (
        <section key={section.id} id={`notes-${section.id}`} className="scroll-mt-3 space-y-3">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-100">{section.title}</h3>
            <p className="text-xs leading-relaxed text-slate-400">{section.lead}</p>
          </div>
          {section.notes.map((note) => (
            <article key={note.id} className="space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#131720] p-4">
              <h4 className="text-sm font-semibold text-slate-100">{note.title}</h4>
              <p className="text-xs leading-relaxed text-slate-300">{note.when}</p>
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300/90">Works if</p>
                <ul className="space-y-1.5">
                  {note.works.map((line) => (
                    <li key={line} className="text-xs leading-relaxed text-slate-300">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-1.5 border-t border-white/[0.06] pt-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-200/90">Leave it</p>
                <ul className="space-y-1.5">
                  {note.skip.map((line) => (
                    <li key={line} className="text-xs leading-relaxed text-slate-400">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </section>
      ))}

      <section className="space-y-2 rounded-2xl border border-white/[0.06] bg-[#10141b] p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Where this comes from</h3>
        <ul className="space-y-2">
          {MIX_NOTE_SOURCES.map((source) => (
            <li key={source.name} className="text-[11px] leading-relaxed text-slate-500">
              <span className="text-slate-400">{source.name}. </span>
              {source.detail}
            </li>
          ))}
        </ul>
        <p className="text-[11px] leading-relaxed text-slate-600">
          Vocals and drums are estimated from the recording. The app cannot pull a vocal off a record, so a busy chorus is cut or echoed instead of “cleaned up”.
        </p>
      </section>
    </div>
  );
};
