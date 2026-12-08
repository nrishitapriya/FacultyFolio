export function StatCard({ title, value, subtitle, icon: Icon, accent = 'sky' }) {
  const accentStyles = {
    sky: 'bg-sky-50 text-sky-700 ring-sky-200/70',
    teal: 'bg-teal-50 text-teal-700 ring-teal-200/70',
    indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200/70',
    cyan: 'bg-cyan-50 text-cyan-700 ring-cyan-200/70',
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-sky-200">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {value}
          </p>
          {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {Icon && (
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ring-1 ${
              accentStyles[accent] || accentStyles.sky
            }`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  )
}
