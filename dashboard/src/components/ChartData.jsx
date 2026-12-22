import React from 'react';
import { ChevronRight } from 'lucide-react';
import Figure from './Figure';

// The figures of a chart as a table, under it (v13, WCAG 1.1.1 and 1.4.1): what a curve or a bar shows
// to the eye, for a screen reader, the keyboard, or whoever wants the exact values.
//   <ChartData label="Volume de tickets" data={rows} x={['Jour', 'date']} series={[['Ouverts', 'opened']]} />
// A column is [title, key of the row, or a function of the row, and (v14.5) row → the query of the tickets
// behind the figure, components/Figure.jsx].
const read = (row, key) => (typeof key === 'function' ? key(row) : row[key]) ?? '—';

export default function ChartData({ label, data, x, series }) {
  if (!data?.length) return null;
  return (
    <details data-chart-data className="group mt-2 text-xs">
      <summary className="inline-flex min-h-6 items-center gap-1 cursor-pointer list-none text-ink-3 hover:text-ink-1 [&::-webkit-details-marker]:hidden">
        <ChevronRight size={12} className="transition-transform group-open:rotate-90" aria-hidden="true" />Voir les chiffres<span className="sr-only"> : <span>{label}</span></span>
      </summary>
      <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-overlay/8" tabIndex={0} role="region" aria-label={label}>
        <table className="w-full">
          <thead>
            <tr className="border-b border-overlay/8 text-left text-ink-3">
              {[x, ...series].map(([title]) => <th key={title} scope="col" className="px-3 py-1.5 font-medium">{title}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.map((row, i) => (
              <tr key={i} className="border-b border-overlay/4 last:border-0 text-ink-2 tabular-nums">
                <th scope="row" className="px-3 py-1 text-left font-normal">{read(row, x[1])}</th>
                {series.map(([title, key, behind]) => <td key={title} className="px-3 py-1"><Figure q={read(row, key) !== '—' && Number(read(row, key)) !== 0 ? behind?.(row) : null} title={`${title} · ${read(row, x[1])}`}>{read(row, key)}</Figure></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
