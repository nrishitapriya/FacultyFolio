import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

const PALETTE = ['#0284c7', '#0d9488', '#0891b2', '#6366f1', '#14b8a6', '#f59e0b', '#64748b']

function ChartCard({ title, subtitle, children, empty }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>
      {empty ? (
        <div className="flex h-60 items-center justify-center rounded-lg bg-slate-50 text-xs text-slate-500">
          No approved records in selected period.
        </div>
      ) : (
        <div className="h-64 w-full">{children}</div>
      )}
    </div>
  )
}

export function PerformanceChartsGrid({ analytics }) {
  if (!analytics) return null
  const deptData = analytics.department_stats || []
  const yearData = analytics.year_stats || []
  const monthData = analytics.month_stats || []
  const catData = analytics.category_distribution || []
  const facultyData = (analytics.faculty_overview || []).slice(0, 10)
  const trendData = analytics.participation_trends || []
  const hasMonthlyRecords = monthData.some((m) => m.fdp_count > 0 || m.training_hours > 0)

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* 1. Department-wise FDP Participation */}
      <ChartCard
        title="1. Department-wise FDP Participation"
        subtitle="Approved FDP programs & active faculty count by department"
        empty={deptData.length === 0}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={deptData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="department" tick={{ fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <Bar dataKey="fdp_count" name="Approved FDPs" fill="#0284c7" radius={[4, 4, 0, 0]} />
            <Bar
              dataKey="participating_faculty"
              name="Participating Faculty"
              fill="#0d9488"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 2. Department-wise Training Hours */}
      <ChartCard
        title="2. Department-wise Training Hours"
        subtitle="Cumulative verified training hours across departments"
        empty={deptData.length === 0}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={deptData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="department" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip formatter={(val) => [`${val} hrs`, 'Total Hours']} />
            <Legend />
            <Bar dataKey="total_hours" name="Training Hours" fill="#0891b2" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 3. Year-wise FDP Participation */}
      <ChartCard
        title="3. Year-wise FDP Participation"
        subtitle="Approved FDPs and unique faculty participation by year"
        empty={yearData.length === 0}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={yearData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="year" tick={{ fontSize: 11 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            <Bar dataKey="fdp_count" name="Approved FDPs" fill="#0d9488" radius={[4, 4, 0, 0]} />
            <Bar dataKey="unique_faculty" name="Unique Faculty" fill="#6366f1" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 4. Year-wise Training Hours */}
      <ChartCard
        title="4. Year-wise Training Hours"
        subtitle="Total training hours completed each year"
        empty={yearData.length === 0}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={yearData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="year" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip formatter={(val) => [`${val} hrs`, 'Training Hours']} />
            <Legend />
            <Bar dataKey="total_hours" name="Training Hours" fill="#0284c7" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 5. Category-wise Training Distribution */}
      <ChartCard
        title="5. Category-wise Training Distribution"
        subtitle="Share of approved training hours by actual program category"
        empty={catData.length === 0}
      >
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={catData}
              dataKey="total_hours"
              nameKey="category"
              cx="50%"
              cy="50%"
              outerRadius={82}
              label={({ category, share_percent }) => `${category} (${share_percent}%)`}
            >
              {catData.map((entry, idx) => (
                <Cell key={entry.category} fill={PALETTE[idx % PALETTE.length]} />
              ))}
            </Pie>
            <Tooltip formatter={(val) => [`${val} hrs`, 'Training Hours']} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 6. Faculty-wise Performance Overview */}
      <ChartCard
        title="6. Faculty-wise Performance Overview"
        subtitle="Top 10 faculty members ranked by approved training hours"
        empty={facultyData.length === 0}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={facultyData} layout="vertical" margin={{ left: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis type="number" tick={{ fontSize: 11 }} />
            <YAxis type="category" dataKey="employee_id" width={68} tick={{ fontSize: 10 }} />
            <Tooltip
              formatter={(val, name) => [
                name === 'total_training_hours' ? `${val} hrs` : val,
                name === 'total_training_hours' ? 'Training Hours' : 'Approved FDPs',
              ]}
            />
            <Legend />
            <Bar
              dataKey="total_training_hours"
              name="Training Hours"
              fill="#0d9488"
              radius={[0, 4, 4, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      {/* 7. Faculty Participation Trends */}
      <div className="lg:col-span-2">
        <ChartCard
          title="7. Faculty Participation Trends"
          subtitle="Chronological monthly participation count and training hours"
          empty={trendData.length === 0}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trendData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Line
                yAxisId="left"
                type="monotone"
                dataKey="fdp_count"
                name="Approved FDPs"
                stroke="#0284c7"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
              <Line
                yAxisId="right"
                type="monotone"
                dataKey="total_hours"
                name="Training Hours"
                stroke="#0d9488"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* 8. Month-wise FDP Participation & Training Hours (Jan-Dec) */}
      <div className="lg:col-span-2">
        <ChartCard
          title="8. Month-wise Performance Analysis (Jan–Dec)"
          subtitle="All 12 months in chronological order with proportional daily hour allocation and per-month category breakdown"
          empty={!hasMonthlyRecords}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={monthData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="month_name" tick={{ fontSize: 11 }} />
              <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11 }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11 }} />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null
                  const row = payload[0]?.payload
                  return (
                    <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-md">
                      <p className="font-bold text-slate-900">{label}</p>
                      <p className="text-sky-700">Approved FDPs: {row.fdp_count}</p>
                      <p className="text-teal-700">Training Hours: {row.training_hours} hrs</p>
                      {row.categories?.length > 0 && (
                        <div className="mt-1.5 border-t border-slate-100 pt-1 text-[11px] text-slate-600">
                          {row.categories.map((c) => (
                            <div key={c.category}>
                              {c.category}: {c.fdp_count} ({c.total_hours} hrs)
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                }}
              />
              <Legend />
              <Bar
                yAxisId="left"
                dataKey="fdp_count"
                name="Approved FDPs"
                fill="#0284c7"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                yAxisId="right"
                dataKey="training_hours"
                name="Training Hours"
                fill="#0d9488"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  )
}
