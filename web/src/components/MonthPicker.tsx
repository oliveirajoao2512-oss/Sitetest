import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addMonths, currentMonth, monthLabel } from '../../../shared/dates';

export function MonthPicker({ month, onChange }: { month: string; onChange: (m: string) => void }) {
  const isCurrent = month === currentMonth();
  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
      <button type="button" aria-label="Mês anterior" onClick={() => onChange(addMonths(month, -1))}
        className="rounded-lg p-1.5 text-ink-2 hover:bg-bg hover:text-ink"><ChevronLeft size={18} /></button>
      <span className="inline-block min-w-[9.5rem] text-center text-sm font-semibold first-letter:uppercase">{monthLabel(month)}</span>
      <button type="button" aria-label="Próximo mês" onClick={() => onChange(addMonths(month, 1))}
        className="rounded-lg p-1.5 text-ink-2 hover:bg-bg hover:text-ink"><ChevronRight size={18} /></button>
      {!isCurrent && (
        <button type="button" onClick={() => onChange(currentMonth())}
          className="ml-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-2 hover:bg-bg hover:text-ink">Hoje</button>
      )}
    </div>
  );
}
