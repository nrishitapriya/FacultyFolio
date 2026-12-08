import api from './api'

function triggerBlobDownload(blob, headers, fallbackName) {
  const disposition = headers?.['content-disposition'] || ''
  const match = disposition.match(/filename="?([^"]+)"?/i)
  const filename = match?.[1] || fallbackName

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
  return filename
}

function buildPeriodQuery(period = {}) {
  if (typeof period === 'string' || typeof period === 'number') {
    const params = {}
    if (period && String(period) !== 'all') {
      params.period_type = 'calendar_year'
      params.year = Number(period)
    }
    return params
  }
  const params = {}
  if (period.period_type) params.period_type = period.period_type
  if (period.year) params.year = Number(period.year)
  if (period.start_date) params.start_date = period.start_date
  if (period.end_date) params.end_date = period.end_date
  if (period.department?.trim()) params.department = period.department.trim()
  if (Array.isArray(period.faculty_ids) && period.faculty_ids.length > 0) {
    params.faculty_ids = period.faculty_ids.join(',')
  }
  return params
}

export const reportService = {
  async getHistory(params = {}) {
    const cleanParams = {}
    if (params.faculty_id) cleanParams.faculty_id = Number(params.faculty_id)
    if (params.report_type) cleanParams.report_type = params.report_type
    if (params.date_from) cleanParams.date_from = params.date_from
    if (params.date_to) cleanParams.date_to = params.date_to
    if (params.search?.trim()) cleanParams.search = params.search.trim()
    const { data } = await api.get('/api/reports/history', { params: cleanParams })
    return data
  },

  async getById(reportId) {
    const { data } = await api.get(`/api/reports/${reportId}`)
    return data
  },

  async previewIndividual(facultyId, period = {}) {
    const params = buildPeriodQuery(period)
    const { data } = await api.get(`/api/reports/individual/${facultyId}/preview`, { params })
    return data
  },

  async downloadPdf(facultyId, period = {}) {
    const params = buildPeriodQuery(period)
    const response = await api.get(`/api/reports/faculty/${facultyId}/pdf`, {
      params,
      responseType: 'blob',
    })
    return triggerBlobDownload(response.data, response.headers, `FDS_Report_${facultyId}.pdf`)
  },

  async downloadExcel(facultyId, period = {}) {
    const params = buildPeriodQuery(period)
    const response = await api.get(`/api/reports/faculty/${facultyId}/excel`, {
      params,
      responseType: 'blob',
    })
    return triggerBlobDownload(response.data, response.headers, `FDS_Report_${facultyId}.xlsx`)
  },

  async prepareBulk(payload) {
    const { data } = await api.post('/api/reports/bulk-individual/prepare', payload)
    return data
  },

  async generateBulkFacultyItem(batchId, facultyId, period = {}) {
    const params = {
      ...buildPeriodQuery(period),
      include_pdf: period.include_pdf ?? true,
      include_excel: period.include_excel ?? true,
    }
    const { data } = await api.post(
      `/api/reports/bulk-individual/${batchId}/faculty/${facultyId}`,
      null,
      { params },
    )
    return data
  },

  async finalizeBulkZip(payload) {
    const { data } = await api.post('/api/reports/bulk-individual/finalize-zip', payload)
    return data
  },

  async runBulkAtomic(payload) {
    const { data } = await api.post('/api/reports/bulk-individual', payload)
    return data
  },

  async downloadConsolidatedPdf(options = {}) {
    const params = buildPeriodQuery(options)
    const response = await api.get('/api/reports/consolidated/pdf', {
      params,
      responseType: 'blob',
    })
    return triggerBlobDownload(response.data, response.headers, 'FDS_Consolidated_Report.pdf')
  },

  async downloadConsolidatedExcel(options = {}) {
    const params = buildPeriodQuery(options)
    const response = await api.get('/api/reports/consolidated/excel', {
      params,
      responseType: 'blob',
    })
    return triggerBlobDownload(response.data, response.headers, 'FDS_Consolidated_Report.xlsx')
  },

  async postConsolidatedPdf(payload) {
    const response = await api.post('/api/reports/consolidated/pdf', payload, {
      responseType: 'blob',
    })
    return triggerBlobDownload(response.data, response.headers, 'FDS_Consolidated_Report.pdf')
  },

  async postConsolidatedExcel(payload) {
    const response = await api.post('/api/reports/consolidated/excel', payload, {
      responseType: 'blob',
    })
    return triggerBlobDownload(response.data, response.headers, 'FDS_Consolidated_Report.xlsx')
  },

  async postCombinedExcel(payload) {
    const response = await api.post('/api/reports/combined-excel', payload, {
      responseType: 'blob',
    })
    return triggerBlobDownload(
      response.data,
      response.headers,
      'FacultyFolio_Selected_Faculty_Combined_Report.xlsx',
    )
  },

  async downloadStoredReport(reportId, fallbackName = `Report_${reportId}`) {
    const response = await api.get(`/api/reports/${reportId}/download`, {
      responseType: 'blob',
    })
    return triggerBlobDownload(response.data, response.headers, fallbackName)
  },

  async retryReport(reportId) {
    const { data } = await api.post(`/api/reports/${reportId}/retry`)
    return data
  },
}
