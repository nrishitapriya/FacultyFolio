/**
 * Parse CSV text into an array of row objects keyed by normalized header names.
 */
export function parseCsvText(csvText) {
  const lines = []
  let currentRow = []
  let currentCell = ''
  let inQuotes = false

  const text = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!text) return { headers: [], rows: [] }

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    const next = text[i + 1]

    if (ch === '"') {
      if (inQuotes && next === '"') {
        currentCell += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === ',' && !inQuotes) {
      currentRow.push(currentCell.trim())
      currentCell = ''
    } else if (ch === '\n' && !inQuotes) {
      currentRow.push(currentCell.trim())
      if (currentRow.some((cell) => cell !== '')) {
        lines.push(currentRow)
      }
      currentRow = []
      currentCell = ''
    } else {
      currentCell += ch
    }
  }

  currentRow.push(currentCell.trim())
  if (currentRow.some((cell) => cell !== '')) {
    lines.push(currentRow)
  }

  if (lines.length === 0) return { headers: [], rows: [] }

  const headers = lines[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'))
  const rows = lines.slice(1).map((values, idx) => {
    const obj = { _rowNumber: idx + 2 }
    headers.forEach((header, colIdx) => {
      obj[header] = values[colIdx] ?? ''
    })
    return obj
  })

  return { headers, rows }
}

export const FACULTY_CSV_TEMPLATE = [
  'faculty_name,employee_id,department,designation,email',
  'Dr. Priya Sharma,FAC101,Computer Science,Associate Professor,priya.sharma@college.edu',
  'Prof. Arjun Nair,FAC102,Electronics & Communication,Assistant Professor,arjun.nair@college.edu',
].join('\n')

export const FDP_CSV_TEMPLATE = [
  'employee_id,program_name,category,duration_hours,start_date,end_date,year,organizer',
  'FAC101,Generative AI in Engineering Education,FDP,30,2025-01-06,2025-01-10,2025,AICTE ATAL',
  'FAC101,Cloud Architecture Workshop,Workshop,16,2024-08-12,2024-08-14,2024,NPTEL',
].join('\n')
