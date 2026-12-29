import React, { useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Calendar,
  ClipboardCheck,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Handshake,
  ListChecks,
  ShieldAlert,
  ShieldCheck,
  Table2,
  Users,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { HqDutyRosterSection } from './HqDutyRosterSection';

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

interface DutyRegulation {
  id: number;
  title: string;
  description: string;
}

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
  {
    id: 'svap-sharepoint',
    category: 'Repository · SharePoint',
    title: 'SVAP Sharepoint',
    description:
      'Shared SVAP SharePoint document repository across Swinburne Vietnam.',
    buttonLabel: 'Open SharePoint',
    href: 'https://liveswinburneeduau.sharepoint.com/sites/grp-swinburnevietnam/Shared%20Documents/Forms/AllItems.aspx',
    icon: FolderOpen,
  },
];

const WEEKLY_BRIEFING = {
  category: 'Weekly Briefing · Monday Morning · 10:00 AM',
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

const GUIDELINES: HandbookDocument[] = [
  {
    id: 'supplementary-assessment-dec-2026',
    category: 'Assessment Policy',
    title: 'Supplementary Assessment (Dec 2026)',
    description:
      'Updated Dec 2026 SA policy: 45–49 eligibility, Canvas RMT #nosupp tags, TNE/SVAP workflow, and 50 SP / SN / N grades.',
    href: '/assets/aistudio/Supplementary_Assessment_Dec_2026_Updated_dc91a887.pdf',
    downloadName: 'Supplementary_Assessment_Dec_2026_Updated.pdf',
    meta: 'PDF · 15 pages',
    icon: FileCheck2,
  },
  {
    id: 'partner-result-moderation-2026',
    category: 'Result Moderation · HX09',
    title: 'Partner Result Moderation Workshop 2026',
    description:
      'End-of-semester timelines, Canvas RMT guidelines, R1/R3 forms, RRC preparation, and QEA workflow for SVAP.',
    href: '/assets/aistudio/Partner_Result_Moderation_2026_HX09_SVAP_60a94829.pdf',
    downloadName: 'Partner_Result_Moderation_2026_HX09_SVAP.pdf',
    meta: 'PDF · 38 pages',
    icon: ListChecks,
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

const HANDBOOKS: HandbookDocument[] = [
  {
    id: 'svap-student-handbook-jan-2027',
    category: 'Student Regulations · Jan-27',
    title: 'SVAP Student Handbook 2027 (Jan-27)',
    description:
      'Official handbook for Semester January 2027: courses, majors & minors, academic policies, key dates, and student support.',
    href: '/assets/aistudio/3411_SUT_Vietnam_SVAP_Handbook_Jan_2027_c56148b7.pdf',
    downloadName: 'SVAP_Student_Handbook_Jan_2027.pdf',
    meta: 'PDF · 56 pages',
    icon: FileText,
  },
  {
    id: 'svap-student-handbook-2026',
    category: 'Student Regulations · Sep-26',
    title: 'SVAP Student Handbook 2026 (Sep-26)',
    description:
      'Course plans, academic policies, key contacts, and the 2026 calendar across locations.',
    href: '/assets/aistudio/SVAP_Student_Handbook_Jan_2026_-_Final_All_Locations_13bd319c.pdf',
    downloadName: 'SVAP_Student_Handbook_Sep_2026.pdf',
    meta: 'PDF · 64 pages',
    icon: FileText,
  },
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

const DocumentCard: React.FC<{ doc: HandbookDocument }> = ({ doc }) => {
  const IconComponent = doc.icon;
  return (
    <article className="flex flex-col justify-between bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-brand-red/35 hover:shadow-(--shadow-elevated)">
      <div>
        <div className="flex items-center justify-between gap-3 mb-4">
          <div
            className="w-11 h-11 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <IconComponent className="w-5 h-5" strokeWidth={2} />
          </div>

          <div className="text-right text-xs text-ink-muted">
            <span className="block font-medium text-ink-secondary">
              {doc.category}
            </span>
            <span className="block font-mono tabular-nums">
              {doc.meta}
            </span>
          </div>
        </div>

        <h3 className="text-base sm:text-lg font-semibold text-brand-navy [text-wrap:balance]">
          {doc.title}
        </h3>

        <p className="mt-2 text-sm text-ink-secondary">
          {doc.description}
        </p>
      </div>

      <div className="mt-6 pt-2 flex flex-wrap gap-2.5">
        <a
          href={doc.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${doc.title} PDF in a new tab`}
          className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-[var(--radius-md)] bg-brand-red text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
        >
          <span>Open PDF</span>
          <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </a>

        <a
          href={doc.href}
          download={doc.downloadName}
          aria-label={`Download ${doc.title} PDF`}
          className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-[var(--radius-md)] bg-surface border border-brand-red/35 text-brand-red-hover text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ease-out hover:bg-brand-red-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
        >
          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Download</span>
        </a>
      </div>
    </article>
  );
};

export const LandingView: React.FC = () => {
  const [logoError, setLogoError] = useState(false);
  const [calendarImgError, setCalendarImgError] = useState(false);

  return (
    <div className="space-y-8">
      {/* Department Landing Header Banner */}
      <section
        aria-label="Academic Department Overview"
        className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 sm:p-6 shadow-(--shadow-card)"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 sm:gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
            <div className="shrink-0">
              {logoError ? (
                <span className="inline-block text-lg font-bold tracking-wider text-brand-navy">
                  Swinburne Vietnam
                </span>
              ) : (
                <img
                  src={LOGO_SRC}
                  alt="Swinburne Vietnam"
                  referrerPolicy="no-referrer"
                  className="h-14 sm:h-16 md:h-20 w-auto object-contain block"
                  onError={() => setLogoError(true)}
                />
              )}
            </div>

            <div
              className="hidden sm:block w-px self-stretch bg-border-hairline"
              aria-hidden="true"
            />

            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-brand-navy [text-wrap:balance]">
                Academic Department
              </h1>
              <p className="mt-1 text-sm text-ink-secondary">
                Operational hub, Smartsheet trackers, handbooks &amp; schedules · Swinburne Vietnam (Danang)
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <a
              href={STAFF_WORKLOAD_CALENDAR.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open Academic Staff Workload (Minh Duc) Google Calendar in a new tab"
              className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-[var(--radius-md)] bg-brand-red text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
            >
              <Calendar className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{STAFF_WORKLOAD_CALENDAR.label}</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* Quick Access: Weekly Briefing & Monthly Report */}
      <section aria-label="Quick access briefing and monthly report">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <article className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-brand-red/35 hover:shadow-(--shadow-elevated) flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div
                className="w-11 h-11 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <Video className="w-5 h-5" strokeWidth={2} />
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium text-ink-muted">
                  {WEEKLY_BRIEFING.category}
                </p>
                <h2 className="mt-0.5 text-base sm:text-lg font-semibold text-brand-navy [text-wrap:balance]">
                  {WEEKLY_BRIEFING.title}
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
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
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-[var(--radius-md)] bg-brand-red text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <span>Join Google Meet</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </article>

          <article className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-brand-red/35 hover:shadow-(--shadow-elevated) flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div
                className="w-11 h-11 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <FileSpreadsheet className="w-5 h-5" strokeWidth={2} />
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium text-ink-muted">
                  {STUDENT_QUANTITY_REPORT.category}
                </p>
                <h2 className="mt-0.5 text-base sm:text-lg font-semibold text-brand-navy [text-wrap:balance]">
                  {STUDENT_QUANTITY_REPORT.title}
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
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
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-[var(--radius-md)] bg-brand-red text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <span>Open Google Sheet</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </article>
        </div>
      </section>

      {/* SVAP Forms & Operational Trackers */}
      <section aria-labelledby="section-svap-smartsheet">
        <div className="pb-3 mb-5 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
          <div>
            <h2
              id="section-svap-smartsheet"
              className="text-lg sm:text-xl font-bold text-brand-navy"
            >
              SVAP Forms &amp; Operational Trackers
            </h2>
            <p className="mt-0.5 text-sm text-ink-secondary">
              Enrolment amendment forms, unit delivery staffing, and academic integrity tracking on Smartsheet.
            </p>
          </div>
          <span className="text-xs font-mono text-ink-muted">
            Smartsheet
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SVAP_OPERATIONS.map((item) => {
            const IconComponent = item.icon;
            return (
              <article
                key={item.id}
                className="flex flex-col justify-between bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-brand-red/35 hover:shadow-(--shadow-elevated)"
              >
                <div>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div
                      className="w-11 h-11 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <IconComponent className="w-5 h-5" strokeWidth={2} />
                    </div>

                    <span className="text-xs font-medium text-ink-muted">
                      {item.category}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-brand-navy [text-wrap:balance]">
                    {item.title}
                  </h3>
                </div>

                <div className="mt-5 pt-2 flex flex-wrap gap-2.5">
                  {item.links.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={link.ariaLabel}
                      className={
                        link.variant === 'primary'
                          ? 'inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-2 rounded-[var(--radius-md)] bg-brand-red text-white text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ease-out hover:bg-brand-red-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red'
                          : 'inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-2 rounded-[var(--radius-md)] bg-surface border border-brand-red/35 text-brand-red-hover text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ease-out hover:bg-brand-red-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red'
                      }
                    >
                      <span>{link.label}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* QEA Discipline Sheets */}
      <section aria-labelledby="section-qea-sheets">
        <div className="pb-3 mb-5 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
          <div>
            <h2
              id="section-qea-sheets"
              className="text-lg sm:text-xl font-bold text-brand-navy"
            >
              QEA Discipline Sheets
            </h2>
            <p className="mt-0.5 text-sm text-ink-secondary">
              Direct links to discipline Smartsheet workbooks.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-ink-muted">
            04 disciplines
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {QEA_SHEETS.map((sheet) => (
            <a
              key={sheet.id}
              href={sheet.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${sheet.code} Smartsheet in a new tab`}
              className="group flex items-center justify-between gap-4 min-h-11 bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-brand-red/35 hover:shadow-(--shadow-elevated) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className="w-10 h-10 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <Table2 className="w-5 h-5" strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-brand-navy font-mono">
                    {sheet.code}
                  </h3>
                  <p className="text-xs text-ink-secondary truncate">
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

      {/* Reporting & Internal Repository */}
      <section aria-labelledby="section-reporting-repository">
        <div className="pb-3 mb-5 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
          <div>
            <h2
              id="section-reporting-repository"
              className="text-lg sm:text-xl font-bold text-brand-navy"
            >
              Reporting &amp; Internal Repository
            </h2>
            <p className="mt-0.5 text-sm text-ink-secondary">
              Power BI analytics and internal SharePoint document storage.
            </p>
          </div>
          <span className="text-xs font-mono text-ink-muted">
            Microsoft 365
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {ANALYTICS_AND_RESOURCES.map((resource) => {
            const IconComponent = resource.icon;
            return (
              <article
                key={resource.id}
                className="flex flex-col justify-between bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-brand-red/35 hover:shadow-(--shadow-elevated)"
              >
                <div>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <div
                      className="w-11 h-11 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <IconComponent className="w-5 h-5" strokeWidth={2} />
                    </div>

                    <span className="text-right text-xs font-medium text-ink-secondary">
                      {resource.category}
                    </span>
                  </div>

                  <h3 className="text-base sm:text-lg font-semibold text-brand-navy [text-wrap:balance]">
                    {resource.title}
                  </h3>

                  <p className="mt-2 text-sm text-ink-secondary">
                    {resource.description}
                  </p>
                </div>

                <div className="mt-6 pt-2">
                  <a
                    href={resource.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${resource.title} in a new tab`}
                    className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-[var(--radius-md)] bg-brand-red text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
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

      {/* Guidelines & Handbooks (Split side-by-side) */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 items-stretch">
        {/* Guidelines */}
        <section aria-labelledby="section-guidelines" className="flex flex-col">
          <div className="pb-3 mb-5 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
            <div>
              <h2
                id="section-guidelines"
                className="text-lg sm:text-xl font-bold text-brand-navy"
              >
                Guidelines
              </h2>
              <p className="mt-0.5 text-sm text-ink-secondary">
                Operational manuals, assessment policies, and quality guidelines.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-ink-muted shrink-0">
              {String(GUIDELINES.length).padStart(2, '0')} PDF documents
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 flex-1">
            {GUIDELINES.map((doc) => (
              <DocumentCard key={doc.id} doc={doc} />
            ))}
          </div>
        </section>

        {/* Handbooks */}
        <section aria-labelledby="section-handbooks" className="flex flex-col">
          <div className="pb-3 mb-5 border-b border-border-hairline flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
            <div>
              <h2
                id="section-handbooks"
                className="text-lg sm:text-xl font-bold text-brand-navy"
              >
                Handbooks
              </h2>
              <p className="mt-0.5 text-sm text-ink-secondary">
                Official academic and student handbooks across semesters.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-ink-muted shrink-0">
              {String(HANDBOOKS.length).padStart(2, '0')} PDF documents
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 flex-1">
            {HANDBOOKS.map((doc) => (
              <DocumentCard key={doc.id} doc={doc} />
            ))}
          </div>
        </section>
      </div>

      {/* Academic Calendar 2027 */}
      <section aria-labelledby="section-academic-calendar">
        <div className="pb-3 mb-5 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2
              id="section-academic-calendar"
              className="text-lg sm:text-xl font-bold text-brand-navy"
            >
              Academic Calendar 2027
            </h2>
            <p className="mt-0.5 text-sm text-ink-secondary">
              Swinburne Vietnam Higher Education Academic Calendar and key semester dates for 2027.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <a
              href={ACADEMIC_CALENDAR_2027.imageSrc}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open full 2027 Academic Calendar image in a new tab"
              className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-[var(--radius-md)] bg-brand-red text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
            >
              <span>Open full image</span>
              <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </a>

            <a
              href={ACADEMIC_CALENDAR_2027.imageSrc}
              download={ACADEMIC_CALENDAR_2027.downloadName}
              aria-label="Download 2027 Academic Calendar image"
              className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-[var(--radius-md)] bg-surface border border-brand-red/35 text-brand-red-hover text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ease-out hover:bg-brand-red-light focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
            >
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Download</span>
            </a>
          </div>
        </div>

        <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline p-5 shadow-(--shadow-card)">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-5">
              <a
                href={ACADEMIC_CALENDAR_2027.imageSrc}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View Swinburne Vietnam Higher Education Academic Calendar 2027 at full resolution in a new tab"
                className="group block rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/50 overflow-hidden transition-colors duration-150 ease-out hover:border-brand-red/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                {calendarImgError ? (
                  <div className="p-8 text-center space-y-2 text-ink-secondary">
                    <Calendar className="w-8 h-8 mx-auto text-brand-red" />
                    <div className="text-sm font-semibold text-brand-navy">
                      {ACADEMIC_CALENDAR_2027.title}
                    </div>
                    <p className="text-xs">Click to open calendar resource</p>
                  </div>
                ) : (
                  <img
                    src={ACADEMIC_CALENDAR_2027.imageSrc}
                    alt={ACADEMIC_CALENDAR_2027.alt}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onError={() => setCalendarImgError(true)}
                    className="w-full h-auto block"
                  />
                )}
              </a>
              <p className="mt-2 text-xs text-ink-muted">
                Click the calendar image to open full resolution in a new tab.
              </p>
            </div>

            <div className="xl:col-span-7">
              <div className="flex items-center gap-3 mb-4">
                <div
                  className="w-10 h-10 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <Calendar className="w-5 h-5" strokeWidth={2} />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-semibold text-brand-navy">
                    Key Dates 2027
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    Semester January, Semester May, and Semester September milestones
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-[var(--radius-md)] border border-border-hairline">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface-subtle border-b border-border-hairline">
                      <th
                        scope="col"
                        className="py-3 px-4 text-xs font-semibold text-brand-navy"
                      >
                        Key Date
                      </th>
                      <th
                        scope="col"
                        className="py-3 px-4 text-xs font-semibold text-brand-navy whitespace-nowrap"
                      >
                        Semester January
                      </th>
                      <th
                        scope="col"
                        className="py-3 px-4 text-xs font-semibold text-brand-navy whitespace-nowrap"
                      >
                        Semester May
                      </th>
                      <th
                        scope="col"
                        className="py-3 px-4 text-xs font-semibold text-brand-navy whitespace-nowrap"
                      >
                        Semester September
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline text-sm">
                    {KEY_DATES_2027.map((row) => (
                      <tr
                        key={row.milestone}
                        className="transition-colors duration-150 hover:bg-surface-subtle/60"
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

      {/* HQ Duty Schedule & Regulations */}
      <HqDutyRosterSection
        regulationsSlot={
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div
                className="w-10 h-10 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <ShieldCheck className="w-5 h-5" strokeWidth={2} />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-semibold text-brand-navy">
                  Duty Regulations
                </h3>
                <p className="text-xs text-ink-secondary">
                  Standard guidelines for HQ duty shifts
                </p>
              </div>
            </div>

            <ol className="space-y-3">
              {DUTY_REGULATIONS.map((reg) => (
                <li
                  key={reg.id}
                  className="rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/40 p-4 flex items-start gap-3"
                >
                  <span className="font-mono tabular-nums text-xs font-semibold text-brand-red-hover bg-brand-red-light border border-brand-red/25 rounded-[var(--radius-sm)] w-6 h-6 flex items-center justify-center shrink-0 mt-0.5">
                    {reg.id}
                  </span>
                  <p className="text-sm text-ink-secondary">
                    <strong className="font-semibold text-brand-navy">
                      {reg.title}:
                    </strong>{' '}
                    {reg.description}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        }
      />
    </div>
  );
};
