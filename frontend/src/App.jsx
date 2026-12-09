import { Analytics } from '@vercel/analytics/react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { ProtectedRoute } from './components/auth/ProtectedRoute'
import { getHomeRouteForRole, useAuth } from './context/AuthContext'
import { LoginPage } from './pages/LoginPage'
import { LandingPage } from './pages/LandingPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { AdminDashboardPage } from './pages/AdminDashboardPage'
import { FacultyDashboardPage } from './pages/FacultyDashboardPage'
import { UserManagementPage } from './pages/UserManagementPage'
import { FacultyManagementPage } from './pages/FacultyManagementPage'
import { AddFacultyPage } from './pages/AddFacultyPage'
import { FacultyProfilePage } from './pages/FacultyProfilePage'
import { MyProfilePage } from './pages/MyProfilePage'
import { FdpRecordsPage } from './pages/FdpRecordsPage'
import { AddFdpPage } from './pages/AddFdpPage'
import { MyAchievementsPage } from './pages/MyAchievementsPage'
import { MyDocumentsPage } from './pages/MyDocumentsPage'
import { BulkUploadPage } from './pages/BulkUploadPage'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { AiSummaryPage } from './pages/AiSummaryPage'
import { ReportsPage } from './pages/ReportsPage'
import { PendingApprovalsPage } from './pages/PendingApprovalsPage'
import { IndividualReportsPage } from './pages/IndividualReportsPage'
import { BulkIndividualReportsPage } from './pages/BulkIndividualReportsPage'
import { DepartmentReportsPage } from './pages/DepartmentReportsPage'
import { CollegeReportsPage } from './pages/CollegeReportsPage'
import { GeneratedReportsHistoryPage } from './pages/GeneratedReportsHistoryPage'
import { ReportsAnalyticsPage } from './pages/ReportsAnalyticsPage'
import { SettingsPage } from './pages/SettingsPage'
import { CollegeRegistrationSettingsPage } from './pages/CollegeRegistrationSettingsPage'

function RoleIndexRedirect() {
  const { user } = useAuth()
  return <Navigate to={getHomeRouteForRole(user?.role)} replace />
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<LoginPage initialFacultyRegister />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />

        <Route
          element={
            <ProtectedRoute>
              <AppShell />
            </ProtectedRoute>
          }
        >
          <Route path="/dashboard" element={<RoleIndexRedirect />} />

          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-dashboard"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <FacultyDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-profile"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <MyProfilePage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/users"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <UserManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pending-approvals"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <PendingApprovalsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/college-registration-settings"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <CollegeRegistrationSettingsPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/faculty"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <FacultyManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/add"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AddFacultyPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/profile"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
                <FacultyProfilePage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/:id"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
                <FacultyProfilePage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/fdps"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
                <FdpRecordsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/fdps/add"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
                <AddFdpPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-achievements"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
                <MyAchievementsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/my-documents"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
                <MyDocumentsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bulk-upload"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <BulkUploadPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/analytics"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/ai-summary"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
                <AiSummaryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACULTY']}>
                <ReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports/analytics"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <ReportsAnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports/individual"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <IndividualReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports/bulk"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <BulkIndividualReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports/department"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <DepartmentReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports/college"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <CollegeReportsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reports/history"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <GeneratedReportsHistoryPage />
              </ProtectedRoute>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Analytics />
    </BrowserRouter>
  )
}


export default App
