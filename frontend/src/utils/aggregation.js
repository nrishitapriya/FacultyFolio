export function groupFdpsByCategory(records = []) {
  const map = new Map()
  for (const rec of records) {
    const key = rec.category || 'Uncategorized'
    const current = map.get(key) || { category: key, fdp_count: 0, total_hours: 0 }
    current.fdp_count += 1
    current.total_hours = Number((current.total_hours + Number(rec.duration_hours || 0)).toFixed(2))
    map.set(key, current)
  }
  return Array.from(map.values()).sort((a, b) => b.total_hours - a.total_hours)
}

export function groupFdpsByYear(records = []) {
  const map = new Map()
  for (const rec of records) {
    const key = Number(rec.year)
    if (!key) continue
    const current = map.get(key) || { year: key, fdp_count: 0, total_hours: 0 }
    current.fdp_count += 1
    current.total_hours = Number((current.total_hours + Number(rec.duration_hours || 0)).toFixed(2))
    map.set(key, current)
  }
  return Array.from(map.values()).sort((a, b) => a.year - b.year)
}

export function groupDurationBuckets(records = []) {
  const buckets = [
    { label: '< 8 hrs', min: 0, max: 8, count: 0, hours: 0 },
    { label: '8–20 hrs', min: 8, max: 20, count: 0, hours: 0 },
    { label: '21–40 hrs', min: 20, max: 40, count: 0, hours: 0 },
    { label: '> 40 hrs', min: 40, max: Infinity, count: 0, hours: 0 },
  ]

  for (const rec of records) {
    const hrs = Number(rec.duration_hours || 0)
    const bucket =
      hrs < 8
        ? buckets[0]
        : hrs <= 20
          ? buckets[1]
          : hrs <= 40
            ? buckets[2]
            : buckets[3]
    bucket.count += 1
    bucket.hours = Number((bucket.hours + hrs).toFixed(2))
  }

  return buckets
}

export function buildFacultyLeaderboard(facultyList = [], fdpRecords = []) {
  const statsByFaculty = new Map()
  for (const f of facultyList) {
    statsByFaculty.set(f.id, {
      ...f,
      fdp_count: 0,
      total_hours: 0,
    })
  }
  for (const rec of fdpRecords) {
    const entry = statsByFaculty.get(rec.faculty_id)
    if (entry) {
      entry.fdp_count += 1
      entry.total_hours = Number((entry.total_hours + Number(rec.duration_hours || 0)).toFixed(2))
    }
  }
  return Array.from(statsByFaculty.values()).sort((a, b) => b.total_hours - a.total_hours)
}

export function groupByDepartment(facultyList = [], fdpRecords = []) {
  const deptMap = new Map()
  const facultyDeptById = new Map()

  for (const f of facultyList) {
    const dept = f.department || 'Unassigned'
    facultyDeptById.set(f.id, dept)
    const entry = deptMap.get(dept) || {
      department: dept,
      faculty_count: 0,
      fdp_count: 0,
      total_hours: 0,
    }
    entry.faculty_count += 1
    deptMap.set(dept, entry)
  }

  for (const rec of fdpRecords) {
    const dept = facultyDeptById.get(rec.faculty_id)
    if (!dept) continue
    const entry = deptMap.get(dept)
    if (entry) {
      entry.fdp_count += 1
      entry.total_hours = Number((entry.total_hours + Number(rec.duration_hours || 0)).toFixed(2))
    }
  }

  return Array.from(deptMap.values()).sort((a, b) => b.total_hours - a.total_hours)
}
