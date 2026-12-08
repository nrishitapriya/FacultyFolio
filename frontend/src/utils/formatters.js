export function formatHours(hours) {
  const num = Number(hours || 0)
  return `${Number.isInteger(num) ? num : num.toFixed(1)} hrs`
}

export function formatDate(dateStr) {
  if (!dateStr) return '—'
  const parsed = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return dateStr
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export function escapeCsvCell(value) {
  const str = String(value ?? '')
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function downloadTextFile(content, filename, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function exportRowsToCsv(headers, rows, filename) {
  const headerLine = headers.map((h) => escapeCsvCell(h.label)).join(',')
  const bodyLines = rows.map((row) =>
    headers.map((h) => escapeCsvCell(row[h.key])).join(','),
  )
  downloadTextFile([headerLine, ...bodyLines].join('\n'), filename, 'text/csv;charset=utf-8')
}
