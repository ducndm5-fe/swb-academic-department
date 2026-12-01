import { useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Handshake,
  IdCard,
  Presentation,
  Route,
  ShieldAlert,
  ShieldCheck,
  Table2,
  UserCheck,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';

interface AcademicApp {
  id: string;
  category: string;
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
}

interface ActionLink {
  label: string;
  href: string;
  ariaLabel: string;
  variant: 'primary' | 'secondary';
}

interface OperationalItem {
  id: string;
  category: string;
  title: string;
  icon: LucideIcon;
  links: ActionLink[];
}

interface QeaItem {
  id: string;
  code: string;
  discipline: string;
  href: string;
}

interface RepositoryItem {
  id: string;
  category: string;
  title: string;
  description: string;
  buttonLabel: string;
  href: string;
  icon: LucideIcon;
}

interface HandbookDocument {
  id: string;
  category: string;
  title: string;
  description: string;
  href: string;
  downloadName: string;
  meta: string;
  icon: LucideIcon;
}

interface KeyDateRow {
  milestone: string;
  semJan: string;
  semMay: string;
  semSep: string;
}

type DutyOfficer = 'Duc' | 'Ha';

interface DutyDayCell {
  date?: string;
  officer?: DutyOfficer;
  isSunday?: boolean;
}

interface DutyRegulation {
  id: number;
  title: string;
  description: string;
}

const APPS: AcademicApp[] = [
  {
    id: 'lecturer-report',
    category: 'Teaching',
    title: 'SWB Lecturer Report',
    description:
      'Sync Supabase schedules, log teaching hours, and generate COD reports.',
    href: 'https://swb-lecturer-report.vercel.app/',
    icon: Presentation,
  },
  {
    id: 'academic-pathway',
    category: 'Students',
    title: 'SWB Academic Pathway',
    description:
      'View 9-term pathways, student transcripts, and prerequisite eligibility.',
    href: 'https://swb-academic-pathway.vercel.app/',
    icon: Route,
  },
  {
    id: 'exam-document',
    category: 'Examinations',
    title: 'SWB Exam Document',
    description:
      'Generate and print official invigilation and exam document sets.',
    href: 'https://swb-exam-document.vercel.app/',
    icon: ClipboardList,
  },
  {
    id: 'rescheduler',
    category: 'Scheduling',
    title: 'SWB Rescheduler',
    description:
      'Suggest and validate class reschedules with clash detection.',
    href: 'https://swb-rescheduler.vercel.app/',
    icon: CalendarDays,
  },
];

const SVAP_OPERATIONS: OperationalItem[] = [
  {
    id: 'enrolment-amendment-2026',
    category: 'Enrolment · 2026',
    title: 'SVAP Danang Enrolment Amendment Form - 2026',
    icon: ClipboardCheck,
    links: [
      {
        label: 'Open Form',
        href: 'https://app.smartsheet.com/b/form/019a6c2d554b7e0e906310bea21b34dd',
        ariaLabel: 'Open SVAP Danang Enrolment Amendment Form 2026 in a new tab',
        variant: 'primary',
      },
      {
        label: 'Open Smartsheet',
        href: 'https://app.smartsheet.com/sheets/RGQ3PrMVCm48WxH68Hp35RpC8vw3FRxJ8p5rX241?view=grid',
        ariaLabel: 'Open SVAP Danang Enrolment Amendment 2026 Smartsheet in a new tab',
        variant: 'secondary',
      },
    ],
  },
  {
    id: 'enrolment-amendment-2027',
    category: 'Enrolment · 2027',
    title: 'SVAP Danang Enrolment Amendment Form - 2027',
    icon: ClipboardCheck,
    links: [
      {
        label: 'Open Form',
        href: 'https://app.smartsheet.com/b/form/01a1e6f766a27e9ba0955bc2aa855133',
        ariaLabel: 'Open SVAP Danang Enrolment Amendment Form 2027 in a new tab',
        variant: 'primary',
      },
      {
        label: 'Open Smartsheet',
        href: 'https://app.smartsheet.com/sheets/rMm8qcgrM4QqPJQrGF7hpFpF3whqHV3X9FvcJpR1',
        ariaLabel: 'Open SVAP Danang Enrolment Amendment 2027 Smartsheet in a new tab',
        variant: 'secondary',
      },
    ],
  },
  {
    id: 'unit-delivery-teaching-staff',
    category: 'Staffing · 2026–2027',
    title: '2026-2027 SVAP Unit Delivery and Teaching Staff',
    icon: Users,
    links: [
      {
        label: 'Open Smartsheet',
        href: 'https://app.smartsheet.com/sheets/6VVW83j639HpGr94Q9xPV8XFc6WMmghx3CH7CGc1?view=grid',
        ariaLabel: 'Open 2026-2027 SVAP Unit Delivery and Teaching Staff Smartsheet in a new tab',
        variant: 'primary',
      },
    ],
  },
  {
    id: 'academic-integrity-tracker',
    category: 'Compliance',
    title: 'SVAP Academic Integrity Tracker',
    icon: ShieldAlert,
    links: [
      {
        label: 'Open Smartsheet',
        href: 'https://app.smartsheet.com/sheets/FrVfR2WgR44R6GHjR5m9C7wC7HmjVVcGP682XMq1?view=grid&newview=true',
        ariaLabel: 'Open SVAP Academic Integrity Tracker Smartsheet in a new tab',
        variant: 'primary',
      },
    ],
  },
];

const QEA_SHEETS: QeaItem[] = [
  {
    id: 'qea-mcmn',
    code: 'QEA-MCMN',
    discipline: 'Media & Communication',
    href: 'https://app.smartsheet.com/sheets/h8q5P4v36W6863vQmQXCxhjCQ73MCjvx42c8xJ21',
  },
  {
    id: 'qea-cs',
    code: 'QEA-CS',
    discipline: 'Computer Science',
    href: 'https://app.smartsheet.com/sheets/m64WhjhX67M8WV8XfvMvpwjwxvVWj56r68VhR941',
  },
  {
    id: 'qea-bus',
    code: 'QEA-BUS',
    discipline: 'Business',
    href: 'https://app.smartsheet.com/sheets/XhVRvMmQg3hhV2rc4wM7j9w5QFxg26XVX5r2hrj1',
  },
  {
    id: 'qea-des',
    code: 'QEA-DES',
    discipline: 'Design',
    href: 'https://app.smartsheet.com/sheets/7p6437m2qmC8H5VqRwXFjg2MQpMF8xvWvgXHrhV1',
  },
];

const ANALYTICS_AND_RESOURCES: RepositoryItem[] = [
  {
    id: 'tne-pbi-report',
    category: 'Analytics · Power BI',
    title: 'TNE Offshore PBi Report',
    description:
      'Power BI dashboard for TNE offshore academic and operational reporting.',
    buttonLabel: 'Open Power BI Report',
    href: 'https://app.powerbi.com/groups/me/apps/9a3d6bbb-fe93-421c-931a-4f617933fe85/reports/6075d49c-1eb6-4ff2-a3ba-6f24d9b0846c/d6ea3e265a7198521b5e?ctid=df7f7579-3e9c-4a7e-b844-420280f53859&experience=power-bi',
    icon: BarChart3,
  },
  {
    id: 'internal-sharepoint',
    category: 'Repository · SharePoint',
    title: 'Swinburne Vietnam Danang SharePoint',
    description:
      'Internal SharePoint document library and shared workspace for Swinburne Vietnam Danang.',
    buttonLabel: 'Open SharePoint',
    href: 'https://liveswinburneeduau.sharepoint.com/sites/grp-swinburnevietnam/Swinburne%20Vietnam%20Danang/Forms/AllItems.aspx',
    icon: FolderOpen,
  },
];

const WEEKLY_BRIEFING = {
  category: 'Weekly Briefing · Monday Morning | 10:00 AM',
  title: 'Progress Meeting with Dr. David Hoang',
  schedule: 'Every Monday morning · Google Meet',
  roomCode: 'knk-tnou-aba',
  href: 'https://meet.google.com/meet/knk-tnou-aba',
};

const STUDENT_QUANTITY_REPORT = {
  category: 'Monthly Report · Google Sheets',
  title: 'Student Quantity Monthly Report',
  description: 'Monthly student headcount and enrolment quantity tracking sheet.',
  href: 'https://docs.google.com/spreadsheets/d/106OcTQTqNmME46f9SblZuFIAHYn74xjpib8K5u31Kn8/edit?gid=1317422955#gid=1317422955',
};

const HANDBOOKS: HandbookDocument[] = [
  {
    id: 'qea-handbook-2026',
    category: 'Quality Assurance',
    title: 'QEA Handbook 2026',
    description:
      'TNE Partnerships QEA levels, Smartsheet workflows, timelines, and capstone rules.',
    href: '/assets/aistudio/QEA_Handbook_2026_8279d2bc.pdf',
    downloadName: 'QEA_Handbook_2026.pdf',
    meta: 'PDF · 26 pages',
    icon: BookOpen,
  },
  {
    id: 'academic-integrity-handbook-2026',
    category: 'Integrity & Misconduct',
    title: 'Academic Integrity Handbook 2026',
    description:
      'Misconduct tiers, intervention matrix, Smartsheet tracker, and outcome procedures.',
    href: '/assets/aistudio/Academic_Integrity_Handbook_2026_d5a0ed22.pdf',
    downloadName: 'Academic_Integrity_Handbook_2026.pdf',
    meta: 'PDF · 33 pages',
    icon: ShieldAlert,
  },
  {
    id: 'svap-student-handbook-2026',
    category: 'Student Regulations',
    title: 'SVAP Student Handbook 2026',
    description:
      'Course plans, academic policies, key contacts, and the 2026 calendar across locations.',
    href: '/assets/aistudio/SVAP_Student_Handbook_Jan_2026_-_Final_All_Locations_13bd319c.pdf',
    downloadName: 'SVAP_Student_Handbook_Jan_2026.pdf',
    meta: 'PDF · 64 pages',
    icon: FileText,
  },
  {
    id: 'academic-manual-ver2',
    category: 'Academic Operations · 07-QT/FIA',
    title: 'Academic Operations Manual (Ver 2)',
    description:
      'Quality guidelines (07-QT/FIA/HDCV/FE) for semester planning, scheduling, student services, and KPIs.',
    href: '/assets/aistudio/Ver2_Academic_Manual_462435c4.pdf',
    downloadName: 'Ver2_Academic_Manual.pdf',
    meta: 'PDF · 27 pages',
    icon: ClipboardCheck,
  },
  {
    id: 'partner-relations-quality-process',
    category: 'Partner Relations · 10-QT/DH',
    title: 'Partner Relations Quality Process',
    description:
      'Quality procedure (10-QT/ĐH/HDCV/FE) for corporate partnerships (iCASE), OJT internships, and alumni.',
    href: '/assets/aistudio/Quy_tr_nh_ch_t_l__ng_Ho_t___ng_quan_h__c_c___i_t_c_783d5dc6.pdf',
    downloadName: 'Partner_Relations_Quality_Process_10-QT.pdf',
    meta: 'PDF · 11 pages',
    icon: Handshake,
  },
];

const ACADEMIC_CALENDAR_2027 = {
  title: 'Higher Education Academic Calendar 2027',
  imageSrc: '/assets/aistudio/image_c41055ca.png',
  downloadName: 'Swinburne_Academic_Calendar_2027.png',
  alt: 'Swinburne Vietnam Higher Education Academic Calendar 2027',
};

const KEY_DATES_2027: KeyDateRow[] = [
  {
    milestone: 'Orientation',
    semJan: '15 - 16 Jan 2027',
    semMay: '20 - 21 May 2027',
    semSep: '16 - 17 Sep 2027',
  },
  {
    milestone: 'Study period start',
    semJan: '18-Jan-2027',
    semMay: '24-May-2027',
    semSep: '20-Sep-2027',
  },
  {
    milestone: 'Last day to enrol',
    semJan: '29-Jan-2027',
    semMay: '04-Jun-2027',
    semSep: '01-Oct-2027',
  },
  {
    milestone: 'Census date',
    semJan: '23-Feb-2027',
    semMay: '22-Jun-2027',
    semSep: '19-Oct-2027',
  },
  {
    milestone: 'Last withdrawal without fail',
    semJan: '09-Mar-2027',
    semMay: '13-Jul-2027',
    semSep: '02-Nov-2027',
  },
  {
    milestone: 'Study period end',
    semJan: '25-Apr-2027',
    semMay: '22-Aug-2027',
    semSep: '12-Dec-2027',
  },
  {
    milestone: 'Final assessment start',
    semJan: '26-Apr-2027',
    semMay: '23-Aug-2027',
    semSep: '13-Dec-2027',
  },
  {
    milestone: 'Final assessment end',
    semJan: '28-Apr-2027',
    semMay: '25-Aug-2027',
    semSep: '15-Dec-2027',
  },
  {
    milestone: 'Publication of results',
    semJan: '18-May-2027',
    semMay: '14-Sep-2027',
    semSep: '18-Jan-2028',
  },
  {
    milestone: 'Special final assessment start',
    semJan: '20-May-2027',
    semMay: '16-Sep-2027',
    semSep: '20-Jan-2028',
  },
  {
    milestone: 'Special final assessment end',
    semJan: '21-May-2027',
    semMay: '17-Sep-2027',
    semSep: '21-Jan-2028',
  },
];

const HQ_DUTY_DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

const HQ_DUTY_WEEKS: DutyDayCell[][] = [
  [
    {},
    { date: '01-Dec' },
    { date: '02-Dec', officer: 'Duc' },
    { date: '03-Dec' },
    { date: '04-Dec', officer: 'Duc' },
    { date: '05-Dec' },
    { date: '06-Dec', isSunday: true },
  ],
  [
    { date: '07-Dec' },
    { date: '08-Dec', officer: 'Duc' },
    { date: '09-Dec' },
    { date: '10-Dec', officer: 'Duc' },
    { date: '11-Dec' },
    { date: '12-Dec' },
    { date: '13-Dec', isSunday: true },
  ],
  [
    { date: '14-Dec', officer: 'Duc' },
    { date: '15-Dec' },
    { date: '16-Dec', officer: 'Duc' },
    { date: '17-Dec', officer: 'Ha' },
    { date: '18-Dec', officer: 'Duc' },
    { date: '19-Dec', officer: 'Ha' },
    { date: '20-Dec', isSunday: true },
  ],
  [
    { date: '21-Dec', officer: 'Ha' },
    { date: '22-Dec', officer: 'Duc' },
    { date: '23-Dec', officer: 'Ha' },
    { date: '24-Dec', officer: 'Duc' },
    { date: '25-Dec', officer: 'Ha' },
    { date: '26-Dec', officer: 'Duc' },
    { date: '27-Dec', isSunday: true },
  ],
  [
    { date: '28-Dec', officer: 'Duc' },
    { date: '29-Dec', officer: 'Ha' },
    { date: '30-Dec', officer: 'Duc' },
    { date: '31-Dec', officer: 'Ha' },
    {},
    {},
    { isSunday: true },
  ],
];

const DUTY_REGULATIONS: DutyRegulation[] = [
  {
    id: 1,
    title: 'Duty Schedule Rotation',
    description:
      'Academic Officers shall rotate duty schedules between Monday–Wednesday–Friday (Mon/Wed/Fri) and Tuesday–Thursday–Saturday (Tue/Thu/Sat), alternating between the two schedules each week.',
  },
  {
    id: 2,
    title: 'Duty Attendance Time',
    description:
      'The Academic Officer assigned to the duty shift at the Headquarters (HQ) office must be present by 8:00 AM and 2:00 PM.',
  },
  {
    id: 3,
    title: 'Classroom Monitoring and Attendance Follow-up',
    description:
      'During the assigned duty shift, Academic Officers are required to visit classrooms at the beginning of each class session to monitor and record the attendance and punctuality of lecturers and students, and follow up on any cases of absence or lateness.',
  },
  {
    id: 4,
    title: 'Approval for Absence, Lateness, and Campus Departure',
    description:
      'All requests for absence, late arrival, or leaving campus during working hours must receive prior approval from the Head of Academic department before being carried out.',
  },
];

const STAFF_WORKLOAD_CALENDAR = {
  label: 'Academic Staff Workload (Minh Duc)',
  href: 'https://calendar.google.com/calendar/u/0?cid=ZHVjbmRtNUBmcHQuZWR1LnZu',
};

const LOGO_SRC = '/logo-sut.png';

export default function App() {
  const [logoError, setLogoError] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink-primary">
      <header className="bg-surface border-b border-border-hairline md:sticky md:top-0 md:z-20">
        <div className="border-b border-border-hairline bg-canvas/70">
          <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-2 flex flex-wrap items-center justify-between gap-2 text-caption text-ink-secondary">
            <span>Swinburne Vietnam · Danang Location</span>
            <span>Internal use only</span>
          </div>
        </div>

        <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-4 sm:py-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 sm:gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-7">
              <div className="shrink-0">
                {logoError ? (
                  <span className="inline-block text-card-title font-bold tracking-wider text-brand-navy uppercase">
                    SWINBURNE VIETNAM
                  </span>
                ) : (
                  <img
                    src={LOGO_SRC}
                    alt="Swinburne Vietnam"
                    className="h-16 sm:h-20 md:h-24 w-auto object-contain block"
                    onError={() => setLogoError(true)}
                  />
                )}
              </div>

              <div
                className="hidden sm:block w-px self-stretch bg-border-hairline"
                aria-hidden="true"
              />

              <div>
                <h1 className="text-page-title lg:text-4xl font-bold tracking-tight text-brand-navy [text-wrap:balance]">
                  Academic Department
                </h1>
                <p className="mt-1 text-body text-ink-secondary">
                  Internal web applications for Academic Staff · Swinburne Vietnam (Danang)
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <a
                href={STAFF_WORKLOAD_CALENDAR.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Academic Staff Workload (Minh Duc) Google Calendar in a new tab"
                className="inline-flex items-center justify-center gap-2.5 min-h-11 px-4 py-2.5 rounded-btn bg-brand-red text-white text-body font-medium whitespace-nowrap transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{STAFF_WORKLOAD_CALENDAR.label}</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-8 sm:py-10 lg:py-12 space-y-10">
        <section aria-label="Quick access briefing and monthly report">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 xl:gap-6">
            <article className="bg-surface rounded-card border border-border-hairline p-5 xl:p-6 shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-red-border hover:shadow-card-hover focus-within:border-brand-red-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-4">
                <div
                  className="w-11 h-11 rounded-icon bg-brand-red-soft text-brand-red flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <Video className="w-5 h-5" strokeWidth={2} />
                </div>

                <div>
                  <p className="text-caption font-semibold uppercase tracking-wider text-ink-secondary">
                    {WEEKLY_BRIEFING.category}
                  </p>
                  <h2
                    id="section-weekly-briefing"
                    className="mt-0.5 text-card-title font-semibold text-brand-navy [text-wrap:balance]"
                  >
                    {WEEKLY_BRIEFING.title}
                  </h2>
                  <p className="mt-1 text-body text-ink-secondary">
                    {WEEKLY_BRIEFING.schedule}{' '}
                    <span aria-hidden="true">·</span>{' '}
                    <span className="font-mono text-ink-primary">
                      {WEEKLY_BRIEFING.roomCode}
                    </span>
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                <a
                  href={WEEKLY_BRIEFING.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Join Progress Meeting with Dr. David Hoang on Google Meet in a new tab"
                  className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-btn bg-brand-red text-white text-body font-medium whitespace-nowrap transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
                >
                  <span>Join Google Meet</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>
              </div>
            </article>

            <article className="bg-surface rounded-card border border-border-hairline p-5 xl:p-6 shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-red-border hover:shadow-card-hover focus-within:border-brand-red-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-4">
                <div
                  className="w-11 h-11 rounded-icon bg-brand-red-soft text-brand-red flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <FileSpreadsheet className="w-5 h-5" strokeWidth={2} />
                </div>

                <div>
                  <p className="text-caption font-semibold uppercase tracking-wider text-ink-secondary">
                    {STUDENT_QUANTITY_REPORT.category}
                  </p>
                  <h2
                    id="section-student-quantity-report"
                    className="mt-0.5 text-card-title font-semibold text-brand-navy [text-wrap:balance]"
                  >
                    {STUDENT_QUANTITY_REPORT.title}
                  </h2>
                  <p className="mt-1 text-body text-ink-secondary">
                    {STUDENT_QUANTITY_REPORT.description}
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                <a
                  href={STUDENT_QUANTITY_REPORT.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open Student Quantity Monthly Report Google Sheet in a new tab"
                  className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-btn bg-brand-red text-white text-body font-medium whitespace-nowrap transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
                >
                  <span>Open Google Sheet</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>
              </div>
            </article>
          </div>
        </section>

        <section aria-labelledby="section-internal-apps">
          <div className="pb-4 mb-6 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
            <div>
              <h2
                id="section-internal-apps"
                className="text-section-title font-bold text-brand-navy"
              >
                In-House Academic Applications
              </h2>
              <p className="mt-1 text-body text-ink-secondary">
                Custom-built internal web applications. Each one opens in a new tab.
              </p>
            </div>
            <span className="text-caption font-mono text-ink-secondary">
              04 tools
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 xl:gap-6">
            {APPS.map((app) => {
              const IconComponent = app.icon;
              return (
                <article
                  key={app.id}
                  className="group flex flex-col justify-between bg-surface rounded-card border border-border-hairline p-5 xl:p-6 shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-red-border hover:shadow-card-hover focus-within:border-brand-red-border focus-within:shadow-card-hover"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-5">
                      <div
                        className="w-11 h-11 rounded-icon bg-brand-red-soft text-brand-red flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <IconComponent className="w-5 h-5" strokeWidth={2} />
                      </div>

                      <span className="text-caption font-semibold uppercase tracking-wider text-ink-secondary">
                        {app.category}
                      </span>
                    </div>

                    <h3 className="text-card-title font-semibold text-brand-navy [text-wrap:balance]">
                      {app.title}
                    </h3>

                    <p className="mt-2.5 text-body text-ink-secondary">
                      {app.description}
                    </p>
                  </div>

                  <div className="mt-7 pt-2">
                    <a
                      href={app.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${app.title} in a new tab`}
                      className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-btn bg-brand-red text-white text-body font-medium whitespace-nowrap transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
                    >
                      <span>Open application</span>
                      <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="section-svap-smartsheet">
          <div className="pb-4 mb-6 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
            <div>
              <h2
                id="section-svap-smartsheet"
                className="text-section-title font-bold text-brand-navy"
              >
                SVAP Forms & Operational Trackers
              </h2>
              <p className="mt-1 text-body text-ink-secondary">
                Enrolment amendment forms, unit delivery staffing, and academic integrity tracking on Smartsheet.
              </p>
            </div>
            <span className="text-caption font-mono text-ink-secondary">
              Smartsheet
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 xl:gap-6">
            {SVAP_OPERATIONS.map((item) => {
              const IconComponent = item.icon;
              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between bg-surface rounded-card border border-border-hairline p-5 xl:p-6 shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-red-border hover:shadow-card-hover focus-within:border-brand-red-border"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-4">
                      <div
                        className="w-11 h-11 rounded-icon bg-brand-red-soft text-brand-red flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <IconComponent className="w-5 h-5" strokeWidth={2} />
                      </div>

                      <span className="text-caption font-semibold uppercase tracking-wider text-ink-secondary">
                        {item.category}
                      </span>
                    </div>

                    <h3 className="text-card-title font-semibold text-brand-navy [text-wrap:balance]">
                      {item.title}
                    </h3>
                  </div>

                  <div className="mt-6 pt-2 flex flex-wrap gap-2.5">
                    {item.links.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={link.ariaLabel}
                        className={
                          link.variant === 'primary'
                            ? 'inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-btn bg-brand-red text-white text-body font-medium whitespace-nowrap transition-colors duration-150 ease-out hover:bg-brand-red-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red'
                            : 'inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-btn bg-surface border border-brand-red-border text-brand-red-hover text-body font-medium whitespace-nowrap transition-colors duration-150 ease-out hover:bg-brand-red-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red'
                        }
                      >
                        <span>{link.label}</span>
                        <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="section-qea-sheets">
          <div className="pb-4 mb-6 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
            <div>
              <h2
                id="section-qea-sheets"
                className="text-section-title font-bold text-brand-navy"
              >
                QEA Discipline Sheets
              </h2>
              <p className="mt-1 text-body text-ink-secondary">
                Direct links to discipline Smartsheet workbooks.
              </p>
            </div>
            <span className="text-caption font-mono text-ink-secondary">
              04 disciplines
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 xl:gap-6">
            {QEA_SHEETS.map((sheet) => (
              <a
                key={sheet.id}
                href={sheet.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${sheet.code} Smartsheet in a new tab`}
                className="group flex items-center justify-between gap-4 min-h-11 bg-surface rounded-card border border-border-hairline p-5 shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-red-border hover:shadow-card-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className="w-10 h-10 rounded-icon bg-brand-red-soft text-brand-red flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <Table2 className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-card-title font-semibold text-brand-navy font-mono">
                      {sheet.code}
                    </h3>
                    <p className="text-caption text-ink-secondary truncate">
                      {sheet.discipline} · Smartsheet
                    </p>
                  </div>
                </div>

                <ArrowUpRight
                  className="w-5 h-5 text-brand-red shrink-0 transition-transform duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden="true"
                />
              </a>
            ))}
          </div>
        </section>

        <section aria-labelledby="section-reporting-repository">
          <div className="pb-4 mb-6 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
            <div>
              <h2
                id="section-reporting-repository"
                className="text-section-title font-bold text-brand-navy"
              >
                Reporting & Internal Repository
              </h2>
              <p className="mt-1 text-body text-ink-secondary">
                Power BI analytics and internal SharePoint document storage.
              </p>
            </div>
            <span className="text-caption font-mono text-ink-secondary">
              Microsoft 365
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 xl:gap-6">
            {ANALYTICS_AND_RESOURCES.map((resource) => {
              const IconComponent = resource.icon;
              return (
                <article
                  key={resource.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 bg-surface rounded-card border border-border-hairline p-5 xl:p-6 shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-red-border hover:shadow-card-hover focus-within:border-brand-red-border"
                >
                  <div className="flex items-start gap-4">
                    <div
                      className="w-11 h-11 rounded-icon bg-brand-red-soft text-brand-red flex items-center justify-center shrink-0 mt-0.5"
                      aria-hidden="true"
                    >
                      <IconComponent className="w-5 h-5" strokeWidth={2} />
                    </div>
                    <div>
                      <span className="text-caption font-semibold uppercase tracking-wider text-ink-secondary">
                        {resource.category}
                      </span>
                      <h3 className="mt-1 text-card-title font-semibold text-brand-navy">
                        {resource.title}
                      </h3>
                      <p className="mt-1 text-body text-ink-secondary">
                        {resource.description}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0">
                    <a
                      href={resource.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${resource.title} in a new tab`}
                      className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-btn bg-brand-red text-white text-body font-medium whitespace-nowrap transition-colors duration-150 ease-out hover:bg-brand-red-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
                    >
                      <span>{resource.buttonLabel}</span>
                      <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="section-handbooks">
          <div className="pb-4 mb-6 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
            <div>
              <h2
                id="section-handbooks"
                className="text-section-title font-bold text-brand-navy"
              >
                Handbooks & Guidelines
              </h2>
              <p className="mt-1 text-body text-ink-secondary">
                Official academic handbooks, operational manuals, and quality assurance guidelines.
              </p>
            </div>
            <span className="text-caption font-mono text-ink-secondary">
              05 PDF documents
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 xl:gap-6">
            {HANDBOOKS.map((doc) => {
              const IconComponent = doc.icon;
              return (
                <article
                  key={doc.id}
                  className="flex flex-col justify-between bg-surface rounded-card border border-border-hairline p-5 xl:p-6 shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-red-border hover:shadow-card-hover focus-within:border-brand-red-border focus-within:shadow-card-hover"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-5">
                      <div
                        className="w-11 h-11 rounded-icon bg-brand-red-soft text-brand-red flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <IconComponent className="w-5 h-5" strokeWidth={2} />
                      </div>

                      <div className="text-right">
                        <span className="block text-caption font-semibold uppercase tracking-wider text-ink-secondary">
                          {doc.category}
                        </span>
                        <span className="block text-caption font-mono text-ink-muted">
                          {doc.meta}
                        </span>
                      </div>
                    </div>

                    <h3 className="text-card-title font-semibold text-brand-navy [text-wrap:balance]">
                      {doc.title}
                    </h3>

                    <p className="mt-2.5 text-body text-ink-secondary">
                      {doc.description}
                    </p>
                  </div>

                  <div className="mt-7 pt-2 flex flex-wrap gap-2.5">
                    <a
                      href={doc.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${doc.title} PDF in a new tab`}
                      className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-btn bg-brand-red text-white text-body font-medium whitespace-nowrap transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
                    >
                      <span>Open PDF</span>
                      <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </a>

                    <a
                      href={doc.href}
                      download={doc.downloadName}
                      aria-label={`Download ${doc.title} PDF`}
                      className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-btn bg-surface border border-brand-red-border text-brand-red-hover text-body font-medium whitespace-nowrap transition-colors duration-150 ease-out hover:bg-brand-red-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
                    >
                      <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Download</span>
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="section-academic-calendar">
          <div className="pb-4 mb-6 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2
                id="section-academic-calendar"
                className="text-section-title font-bold text-brand-navy"
              >
                Academic Calendar 2027
              </h2>
              <p className="mt-1 text-body text-ink-secondary">
                Swinburne Vietnam Higher Education Academic Calendar and key semester dates for 2027.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href={ACADEMIC_CALENDAR_2027.imageSrc}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open full 2027 Academic Calendar image in a new tab"
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-btn bg-brand-red text-white text-body font-medium whitespace-nowrap transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <span>Open full image</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>

              <a
                href={ACADEMIC_CALENDAR_2027.imageSrc}
                download={ACADEMIC_CALENDAR_2027.downloadName}
                aria-label="Download 2027 Academic Calendar image"
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2 rounded-btn bg-surface border border-brand-red-border text-brand-red-hover text-body font-medium whitespace-nowrap transition-colors duration-150 ease-out hover:bg-brand-red-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Download</span>
              </a>
            </div>
          </div>

          <div className="bg-surface rounded-card border border-border-hairline p-5 xl:p-6 shadow-card">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 xl:gap-8 items-start">
              <div className="xl:col-span-5">
                <a
                  href={ACADEMIC_CALENDAR_2027.imageSrc}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="View Swinburne Vietnam Higher Education Academic Calendar 2027 at full resolution in a new tab"
                  className="group block rounded-btn border border-border-hairline bg-canvas/40 overflow-hidden transition-colors duration-150 ease-out hover:border-brand-red-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
                >
                  <img
                    src={ACADEMIC_CALENDAR_2027.imageSrc}
                    alt={ACADEMIC_CALENDAR_2027.alt}
                    loading="lazy"
                    className="w-full h-auto block"
                  />
                </a>
                <p className="mt-2.5 text-caption text-ink-muted">
                  Click the calendar image to open full resolution in a new tab.
                </p>
              </div>

              <div className="xl:col-span-7">
                <div className="flex items-center gap-3 mb-4">
                  <div
                    className="w-10 h-10 rounded-icon bg-brand-red-soft text-brand-red flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <Calendar className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div>
                    <h3 className="text-card-title font-semibold text-brand-navy">
                      Key Dates 2027
                    </h3>
                    <p className="text-caption text-ink-secondary">
                      Semester January, Semester May, and Semester September milestones
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-btn border border-border-hairline">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-canvas border-b border-border-hairline">
                        <th
                          scope="col"
                          className="py-3 px-4 text-caption font-semibold uppercase tracking-wider text-brand-navy"
                        >
                          Key Date
                        </th>
                        <th
                          scope="col"
                          className="py-3 px-4 text-caption font-semibold uppercase tracking-wider text-brand-navy whitespace-nowrap"
                        >
                          Semester January
                        </th>
                        <th
                          scope="col"
                          className="py-3 px-4 text-caption font-semibold uppercase tracking-wider text-brand-navy whitespace-nowrap"
                        >
                          Semester May
                        </th>
                        <th
                          scope="col"
                          className="py-3 px-4 text-caption font-semibold uppercase tracking-wider text-brand-navy whitespace-nowrap"
                        >
                          Semester September
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline text-body">
                      {KEY_DATES_2027.map((row) => (
                        <tr
                          key={row.milestone}
                          className="transition-colors duration-150 hover:bg-canvas/60"
                        >
                          <th
                            scope="row"
                            className="py-2.5 px-4 font-medium text-ink-primary whitespace-nowrap"
                          >
                            {row.milestone}
                          </th>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                            {row.semJan}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                            {row.semMay}
                          </td>
                          <td className="py-2.5 px-4 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                            {row.semSep}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="section-hq-duty-schedule">
          <div className="pb-4 mb-6 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
            <div>
              <h2
                id="section-hq-duty-schedule"
                className="text-section-title font-bold text-brand-navy"
              >
                HQ Duty Schedule · December
              </h2>
              <p className="mt-1 text-body text-ink-secondary">
                Headquarters duty roster and operational regulations for Academic Officers.
              </p>
            </div>
            <span className="text-caption font-mono text-ink-secondary">
              Dec 01 – 31
            </span>
          </div>

          <div className="bg-surface rounded-card border border-border-hairline p-5 xl:p-6 shadow-card">
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 xl:gap-8 items-start">
              <div className="xl:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-icon bg-brand-red-soft text-brand-red flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <Clock className="w-5 h-5" strokeWidth={2} />
                    </div>
                    <div>
                      <h3 className="text-card-title font-semibold text-brand-navy">
                        December 2026 Duty Roster
                      </h3>
                      <p className="text-caption text-ink-secondary">
                        HQ shift coverage by date (check-in at 8:00 AM and 2:00 PM)
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-caption text-ink-secondary">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-3 h-3 rounded-sm bg-brand-navy-soft border border-border-strong inline-block"
                        aria-hidden="true"
                      />
                      <span className="font-medium text-brand-navy">Duty shift (Duc / Ha)</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="w-3 h-3 rounded-sm bg-slate-200 border border-border-strong inline-block"
                        aria-hidden="true"
                      />
                      <span>Sunday (Off)</span>
                    </span>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-btn border border-border-hairline">
                  <table className="w-full min-w-xl table-fixed text-left border-collapse">
                    <thead>
                      <tr className="border-b border-border-hairline">
                        {HQ_DUTY_DAYS.map((day) => (
                          <th
                            key={day}
                            scope="col"
                            className={
                              day === 'Sunday'
                                ? 'py-3 px-2.5 text-caption font-semibold uppercase tracking-wider text-ink-secondary bg-slate-200/80 border-l border-border-hairline text-center'
                                : 'py-3 px-2.5 text-caption font-semibold uppercase tracking-wider text-brand-navy bg-canvas border-l first:border-l-0 border-border-hairline text-center'
                            }
                          >
                            {day}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-hairline">
                      {HQ_DUTY_WEEKS.map((week, weekIndex) => (
                        <tr key={weekIndex}>
                          {week.map((cell, dayIndex) => {
                            const isEmptyOutsideMonth = !cell.date;
                            const cellBgClass = cell.isSunday
                              ? 'bg-slate-200/75'
                              : isEmptyOutsideMonth
                                ? 'bg-canvas/60'
                                : 'bg-surface';

                            return (
                              <td
                                key={`${weekIndex}-${dayIndex}`}
                                className={`align-top h-20 p-2 border-l first:border-l-0 border-border-hairline ${cellBgClass}`}
                              >
                                {cell.date ? (
                                  <div className="h-full flex flex-col justify-between gap-1.5">
                                    <span
                                      className={
                                        cell.isSunday
                                          ? 'text-caption font-mono tabular-nums text-ink-secondary'
                                          : 'text-caption font-mono tabular-nums font-medium text-ink-muted'
                                      }
                                    >
                                      {cell.date}
                                    </span>

                                    {cell.officer ? (
                                      <div className="rounded-md bg-brand-navy-soft border border-border-strong/70 px-2 py-1 text-center text-body font-semibold text-brand-navy">
                                        {cell.officer}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : null}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="xl:col-span-5">
                <div className="flex items-center gap-3 mb-4">
                  <div
                    className="w-10 h-10 rounded-icon bg-brand-red-soft text-brand-red flex items-center justify-center shrink-0"
                    aria-hidden="true"
                  >
                    <ShieldCheck className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div>
                    <h3 className="text-card-title font-semibold text-brand-navy">
                      Duty Regulations
                    </h3>
                    <p className="text-caption text-ink-secondary">
                      Standard guidelines for HQ duty shifts
                    </p>
                  </div>
                </div>

                <ol className="space-y-3">
                  {DUTY_REGULATIONS.map((reg) => (
                    <li
                      key={reg.id}
                      className="rounded-btn border border-border-hairline bg-canvas/50 p-4 flex items-start gap-3"
                    >
                      <span className="font-mono tabular-nums text-caption font-semibold text-brand-red-hover bg-brand-red-soft border border-brand-red-border/60 rounded-md w-6 h-6 flex items-center justify-center shrink-0 mt-0.5">
                        {reg.id}
                      </span>
                      <p className="text-body text-ink-secondary">
                        <strong className="font-semibold text-brand-navy">
                          {reg.title}:
                        </strong>{' '}
                        {reg.description}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border-hairline bg-surface">
        <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-7 sm:py-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6 text-center md:text-left text-body text-ink-secondary">
            <div className="flex items-center justify-center md:justify-start gap-2.5">
              <UserCheck
                className="w-4 h-4 text-brand-red shrink-0"
                aria-hidden="true"
              />
              <span>Developed by: Nguyễn Đăng Minh Đức</span>
            </div>

            <div className="flex items-center justify-center md:justify-center gap-2.5">
              <IdCard
                className="w-4 h-4 text-brand-red shrink-0"
                aria-hidden="true"
              />
              <span>Academic Staff</span>
            </div>

            <div className="flex items-center justify-center md:justify-end gap-2.5">
              <Building2
                className="w-4 h-4 text-brand-red shrink-0"
                aria-hidden="true"
              />
              <span>Swinburne Vietnam (Danang)</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
