import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Layers,
  Lock,
  Mail,
  MapPin,
  Menu,
  Phone,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import { settingsService } from '../services/settingsService'
import { BrandLogo } from '../components/layout/BrandLogo'

const FEATURES = [
  {
    title: 'Faculty Profile Management',
    description:
      'Maintain structured faculty profiles linked by Employee ID, department, designation, and qualifications.',
    icon: Users,
    accent: 'bg-sky-50 text-sky-700 ring-sky-200',
  },
  {
    title: 'FDP Records Management',
    description:
      'Log Faculty Development Programs with durations, organizers, dates, and approval workflows.',
    icon: BookOpen,
    accent: 'bg-teal-50 text-teal-700 ring-teal-200',
  },
  {
    title: 'Workshops and Certifications',
    description:
      'Organize technical workshops, seminars, webinars, conferences, and professional certifications.',
    icon: Award,
    accent: 'bg-cyan-50 text-cyan-700 ring-cyan-200',
  },
  {
    title: 'Faculty Achievement Tracking',
    description:
      'Track scholarly publications, recognitions, and supporting PDF/JPG/PNG certificates securely.',
    icon: Layers,
    accent: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  },
  {
    title: 'AI-Powered Performance Summaries',
    description:
      'Generate structured appraisal briefs and Groq AI summaries strictly from verified records.',
    icon: Sparkles,
    accent: 'bg-teal-50 text-teal-700 ring-teal-200',
  },
  {
    title: 'Individual Faculty Reports',
    description:
      'Preview and export comprehensive individual faculty portfolios — single or bulk ZIP batches.',
    icon: FileText,
    accent: 'bg-sky-50 text-sky-700 ring-sky-200',
  },
  {
    title: 'Department-wise Analytics',
    description:
      'Explore dynamic college-wide and department participation charts, averages, and trends.',
    icon: BarChart3,
    accent: 'bg-cyan-50 text-cyan-700 ring-cyan-200',
  },
  {
    title: 'PDF and Excel Report Generation',
    description:
      'Export formatted printable A4 PDFs and multi-sheet OpenPyXL Excel workbooks with one click.',
    icon: FileSpreadsheet,
    accent: 'bg-teal-50 text-teal-700 ring-teal-200',
  },
  {
    title: 'Secure Role-Based Access',
    description:
      'JWT authentication and strict Admin & Faculty isolation enforce data privacy end to end.',
    icon: Lock,
    accent: 'bg-sky-50 text-sky-700 ring-sky-200',
  },
]

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Admin Provisioning & Governance',
    detail: 'Admin creates and manages faculty accounts.',
  },
  {
    step: '02',
    title: 'Secure Role-Based Access',
    detail: 'Faculty registers or logs in using individual credentials.',
  },
  {
    step: '03',
    title: 'Continuous Record Logging',
    detail: 'Faculty adds FDP records, certificates and achievements.',
  },
  {
    step: '04',
    title: 'Institutional Monitoring',
    detail: 'Admin monitors faculty development activities.',
  },
  {
    step: '05',
    title: 'Appraisal & Export',
    detail: 'Admin generates individual and department-wise performance reports.',
  },
]

const NAV_LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'About', href: '#about' },
  { label: 'Features', href: '#features' },
  { label: 'Contact', href: '#contact' },
]

export function LandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [publicInfo, setPublicInfo] = useState(null)

  useEffect(() => {
    let active = true
    settingsService
      .getPublicInstitution()
      .then((info) => {
        if (active) setPublicInfo(info)
      })
      .catch(() => {
        if (active) setPublicInfo(null)
      })
    return () => {
      active = false
    }
  }, [])

  const configuredName =
    publicInfo?.institution_name && publicInfo.institution_name !== 'FacultyFolio Institution'
      ? publicInfo.institution_name
      : null

  return (
    <div id="home" className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6 lg:px-8">
          <a href="#home" className="flex items-center gap-3">
            <BrandLogo hasCustomLogo={Boolean(publicInfo?.has_logo)} className="h-10 w-10 shrink-0" />
            <div>
              <span className="block text-sm font-bold tracking-wider text-slate-900">
                FACULTYFOLIO
              </span>
              <span className="block text-[11px] font-medium text-teal-700">
                Individual Faculty Development Summary
              </span>
            </div>
          </a>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-7 md:flex">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-sm font-medium text-slate-600 transition-colors hover:text-sky-700"
              >
                {item.label}
              </a>
            ))}
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:from-sky-700 hover:to-teal-700"
            >
              Enter
              <ArrowRight className="h-4 w-4" />
            </Link>
          </nav>

          {/* Mobile Hamburger Button */}
          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 md:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Mobile Menu */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
            <div className="flex flex-col space-y-2.5">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  {item.label}
                </a>
              ))}
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white"
              >
                Enter
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-white via-sky-50/60 to-teal-50/70">
        {/* Subtle Academic Grid Background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-35"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(2, 132, 199, 0.16) 1px, transparent 0)',
            backgroundSize: '28px 28px',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full bg-teal-200/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-96 w-96 rounded-full bg-sky-200/35 blur-3xl"
        />

        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white/90 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-sky-800 shadow-2xs">
                <GraduationCap className="h-4 w-4 text-teal-600" />
                FACULTYFOLIO · Individual Faculty Development Summary
              </div>

              <div className="space-y-2">
                <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
                  Welcome to{' '}
                  <span className="bg-gradient-to-r from-sky-700 to-teal-600 bg-clip-text text-transparent">
                    FacultyFolio
                  </span>
                </h1>
                <p className="text-lg font-semibold text-teal-700 sm:text-xl">
                  Your Professional Development Journey Starts Here
                </p>
              </div>

              <p className="max-w-2xl text-base leading-relaxed text-slate-600">
                FacultyFolio is a centralized platform designed to record, manage, monitor and
                analyze faculty development activities, training programs, workshops, certifications
                and professional achievements.
              </p>

              <p className="border-l-4 border-teal-500 pl-4 text-sm font-medium italic text-slate-700">
                &ldquo;Empowering Faculty Growth Through Continuous Learning and Professional
                Development&rdquo;
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/login?role=ADMIN"
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-600 to-teal-600 px-5 py-3 text-sm font-bold tracking-wide text-white shadow-sm transition hover:from-sky-700 hover:to-teal-700"
                >
                  ADMIN LOGIN
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login?role=FACULTY"
                  className="inline-flex items-center gap-2 rounded-xl border border-teal-300 bg-white px-5 py-3 text-sm font-bold tracking-wide text-teal-800 shadow-xs transition hover:border-teal-400 hover:bg-teal-50"
                >
                  FACULTY LOGIN
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                  Individual &amp; Bulk Reports (PDF / Excel / ZIP)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-sky-600" />
                  AI Appraisal Briefs
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                  Verified Role-Based Access
                </span>
              </div>
            </div>

            {/* Subtle Academic Illustration Card (No private faculty data exposed) */}
            <div className="lg:col-span-5">
              <div className="animate-float-slow rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-sky-900/5">
                <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-xs font-bold tracking-wide text-slate-900 uppercase">
                        FACULTYFOLIO
                      </p>
                      <p className="text-[11px] text-slate-500">Academic Development Suite</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-700 ring-1 ring-teal-200">
                    Institution Portal
                  </span>
                </div>

                {/* Stylized Vector Illustration Modules */}
                <div className="space-y-3.5">
                  <div className="flex items-center gap-3 rounded-xl border border-sky-100 bg-sky-50/50 p-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
                      <BookOpen className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900">
                        FDP &amp; Certificate Portfolio
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Structured log for FDPs, workshops, seminars &amp; publications
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-teal-100 bg-teal-50/50 p-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-teal-600 text-white">
                      <BarChart3 className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900">
                        Department &amp; College Analytics
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Dynamic year-wise, category-wise, and training hour insights
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-white">
                      <FileSpreadsheet className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900">
                        Appraisal Exports &amp; AI Briefs
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Individual PDFs, multi-sheet Excel workbooks &amp; bulk ZIP bundles
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="border-t border-slate-200/80 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 text-center sm:px-6 lg:px-8">
          <p className="text-xs font-bold uppercase tracking-widest text-teal-700">
            Academic Governance
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            About FacultyFolio
          </h2>
          <p className="mx-auto mt-4 max-w-3xl text-base leading-relaxed text-slate-600">
            FacultyFolio helps educational institutions maintain comprehensive records of faculty
            development activities and professional achievements. It provides individual faculty
            dashboards, centralized administration, performance analytics and report generation.
          </p>

          <div className="mt-10 grid grid-cols-1 gap-5 text-left sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
              <p className="text-sm font-bold text-slate-900">For Faculty Members</p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Maintain your personal portfolio, upload certificates, track training hours, and
                download appraisal summaries anytime.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
              <p className="text-sm font-bold text-slate-900">For Administrators</p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Approve faculty registrations, audit submissions, analyze department trends, and
                export single, bulk ZIP, or consolidated reports.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5">
              <p className="text-sm font-bold text-slate-900">Accreditation Ready</p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Keep verifiable, non-duplicated documentation organized by academic year, calendar
                year, or custom reporting dates.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Key Features Section */}
      <section id="features" className="border-t border-slate-200/80 bg-slate-50 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-sky-700">
              Platform Capabilities
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Key Features
            </h2>
            <p className="mt-3 text-sm text-slate-600">
              Built to unify faculty development tracking, institutional oversight, and rapid report
              generation.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feat) => {
              const Icon = feat.icon
              return (
                <div
                  key={feat.title}
                  className="group rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition duration-200 hover:-translate-y-0.5 hover:border-sky-200 hover:shadow-md"
                >
                  <div
                    className={`inline-flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${feat.accent}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">{feat.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                    {feat.description}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section className="border-t border-slate-200/80 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-teal-700">
              Simple End-to-End Flow
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              How It Works
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.step}
                className="relative flex flex-col justify-between rounded-2xl border border-slate-200 bg-gradient-to-b from-white to-slate-50/70 p-5 shadow-xs"
              >
                <div>
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-600 to-teal-600 text-xs font-bold text-white">
                    {item.step}
                  </span>
                  <h3 className="mt-4 text-sm font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer & Configurable Contact Section */}
      <footer id="contact" className="border-t border-slate-200 bg-slate-900 text-slate-300">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
            <div>
              <div className="flex items-center gap-2.5">
                <BrandLogo hasCustomLogo={Boolean(publicInfo?.has_logo)} className="h-9 w-9 shrink-0" rounded="rounded-lg" />
                <div>
                  <p className="text-sm font-bold tracking-wider text-white">FACULTYFOLIO</p>
                  <p className="text-xs text-teal-300">Individual Faculty Development Summary</p>
                </div>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                {configuredName
                  ? `Configured for ${configuredName}.`
                  : 'Institution name and branding can be configured by the Administrator under Settings.'}
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                About the Application
              </h3>
              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                FacultyFolio centralizes faculty profiles, approved FDP records, academic
                achievements, certificates, analytics, and multi-format institutional appraisal
                reporting.
              </p>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-white">
                Contact Information
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-slate-400">
                <li className="flex items-start gap-2">
                  <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                  <span>
                    {configuredName || 'Institution name configurable in Admin Settings'}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <span>
                    {publicInfo?.contact_email || 'Contact email configurable in Admin Settings'}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
                  <span>
                    {publicInfo?.contact_phone || 'Contact phone configurable in Admin Settings'}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                  <span>
                    {publicInfo?.institution_address || 'Campus address configurable in Admin Settings'}
                  </span>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-slate-800 pt-6 text-xs text-slate-500 sm:flex-row">
            <p>
              &copy; {new Date().getFullYear()} {configuredName || 'FacultyFolio'}. All rights
              reserved.
            </p>
            <p>Individual Faculty Development Summary</p>
          </div>
        </div>
      </footer>
    </div>
  )
}
