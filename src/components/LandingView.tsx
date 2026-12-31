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
  Flower2,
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
import tetHeroBannerImg from '../assets/images/tet_2027_hero_banner_1798682713276.jpg';
import tetBlossomStripImg from '../assets/images/tet_2027_blossom_strip_1798682712922.jpg';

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

const LOGO_SRC = '/logo-sut.png';
const TET_HERO_BANNER_SRC = tetHeroBannerImg;
const TET_BLOSSOM_STRIP_SRC = tetBlossomStripImg;

const TET_2027_DATE = new Date(2027, 1, 6); // Mùng 1 Tết Đinh Mùi: 06/02/2027

function getTet2027GreetingMessage(): { headline: string; detail: string } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((TET_2027_DATE.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays > 0) {
    return {
      headline: `Còn ${diffDays} ngày đến Tết Đinh Mùi`,
      detail: 'Mùng 1 Tết: 06/02/2027',
    };
  }
  if (diffDays >= -4) {
    return {
      headline: 'Chúc Mừng Năm Mới · Xuân Đinh Mùi 2027',
      detail: 'Vạn sự như ý · An khang thịnh vượng',
    };
  }
  return {
    headline: 'Chào Xuân 2027 · Năm Học Mới Rực Rỡ',
    detail: 'Chúc Thầy Cô & Cán bộ Học vụ một năm thành công',
  };
}

interface PetalSpec {
  id: number;
  kind: 'mai' | 'dao';
  left: string;
  size: number;
  duration: string;
  delay: string;
  opacity: number;
  drift: string;
  endDrift: string;
}

const TET_PETALS: PetalSpec[] = [
  { id: 1, kind: 'mai', left: '3%', size: 17, duration: '14s', delay: '-2s', opacity: 0.84, drift: '36px', endDrift: '-14px' },
  { id: 2, kind: 'dao', left: '9%', size: 15, duration: '17s', delay: '-9s', opacity: 0.8, drift: '-28px', endDrift: '20px' },
  { id: 3, kind: 'mai', left: '15%', size: 13, duration: '13s', delay: '-5s', opacity: 0.76, drift: '24px', endDrift: '-22px' },
  { id: 4, kind: 'dao', left: '22%', size: 18, duration: '19s', delay: '-14s', opacity: 0.82, drift: '-34px', endDrift: '16px' },
  { id: 5, kind: 'mai', left: '29%', size: 16, duration: '15s', delay: '-3s', opacity: 0.78, drift: '30px', endDrift: '-18px' },
  { id: 6, kind: 'dao', left: '36%', size: 14, duration: '18s', delay: '-11s', opacity: 0.74, drift: '-24px', endDrift: '26px' },
  { id: 7, kind: 'mai', left: '43%', size: 19, duration: '14s', delay: '-7s', opacity: 0.84, drift: '38px', endDrift: '-12px' },
  { id: 8, kind: 'dao', left: '50%', size: 15, duration: '16s', delay: '-1s', opacity: 0.78, drift: '-32px', endDrift: '18px' },
  { id: 9, kind: 'mai', left: '57%', size: 14, duration: '20s', delay: '-15s', opacity: 0.76, drift: '26px', endDrift: '-24px' },
  { id: 10, kind: 'dao', left: '64%', size: 17, duration: '15s', delay: '-6s', opacity: 0.82, drift: '-30px', endDrift: '22px' },
  { id: 11, kind: 'mai', left: '71%', size: 16, duration: '18s', delay: '-12s', opacity: 0.8, drift: '32px', endDrift: '-20px' },
  { id: 12, kind: 'dao', left: '78%', size: 14, duration: '14s', delay: '-4s', opacity: 0.78, drift: '-22px', endDrift: '14px' },
  { id: 13, kind: 'mai', left: '85%', size: 18, duration: '16s', delay: '-10s', opacity: 0.8, drift: '-38px', endDrift: '-8px' },
  { id: 14, kind: 'dao', left: '91%', size: 15, duration: '19s', delay: '-16s', opacity: 0.76, drift: '28px', endDrift: '-16px' },
  { id: 15, kind: 'mai', left: '96%', size: 14, duration: '17s', delay: '-13s', opacity: 0.74, drift: '-26px', endDrift: '16px' },
  { id: 16, kind: 'dao', left: '12%', size: 12, duration: '21s', delay: '-8s', opacity: 0.68, drift: '22px', endDrift: '-18px' },
  { id: 17, kind: 'mai', left: '39%', size: 13, duration: '16s', delay: '-11s', opacity: 0.72, drift: '-26px', endDrift: '22px' },
  { id: 18, kind: 'dao', left: '60%', size: 13, duration: '19s', delay: '-4s', opacity: 0.72, drift: '30px', endDrift: '-14px' },
  { id: 19, kind: 'mai', left: '75%', size: 12, duration: '15s', delay: '-14s', opacity: 0.7, drift: '-20px', endDrift: '18px' },
  { id: 20, kind: 'dao', left: '88%', size: 12, duration: '18s', delay: '-7s', opacity: 0.68, drift: '-24px', endDrift: '14px' },
  { id: 21, kind: 'mai', left: '25%', size: 12, duration: '20s', delay: '-17s', opacity: 0.66, drift: '18px', endDrift: '-20px' },
  { id: 22, kind: 'dao', left: '47%', size: 12, duration: '17s', delay: '-12s', opacity: 0.68, drift: '20px', endDrift: '-16px' },
];

const TetBlossomSvg: React.FC<{ kind: 'mai' | 'dao'; size: number }> = ({ kind, size }) => {
  const petalFill = kind === 'mai' ? '#FACC15' : '#F9A8D4';
  const petalStroke = kind === 'mai' ? '#D97706' : '#DB2777';
  const centerFill = kind === 'mai' ? '#B45309' : '#BE185D';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      {[0, 72, 144, 216, 288].map((deg) => (
        <ellipse
          key={deg}
          cx="12"
          cy="6.6"
          rx="3.7"
          ry="5"
          fill={petalFill}
          stroke={petalStroke}
          strokeWidth="0.6"
          transform={`rotate(${deg} 12 12)`}
        />
      ))}
      <circle cx="12" cy="12" r="2.1" fill={centerFill} />
    </svg>
  );
};

const TetLanternSvg: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    width="40"
    height="86"
    viewBox="0 0 40 86"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    {/* Hanging cord */}
    <line x1="20" y1="0" x2="20" y2="18" stroke="#FDE68A" strokeWidth="1.6" />
    {/* Top cap */}
    <rect x="12" y="18" width="16" height="4" rx="1.5" fill="#F59E0B" />
    {/* Lantern body */}
    <ellipse cx="20" cy="40" rx="16" ry="19" fill="#B91C1C" stroke="#FBBF24" strokeWidth="1.2" />
    <ellipse cx="20" cy="40" rx="10" ry="18.5" stroke="#FCD34D" strokeOpacity="0.65" strokeWidth="0.9" />
    <ellipse cx="20" cy="40" rx="4.5" ry="18.5" stroke="#FCD34D" strokeOpacity="0.55" strokeWidth="0.8" />
    {/* Inner warm glow */}
    <ellipse cx="20" cy="39" rx="7" ry="10" fill="#FDE047" fillOpacity="0.28" />
    {/* Bottom cap */}
    <rect x="12" y="57" width="16" height="4" rx="1.5" fill="#F59E0B" />
    {/* Gold ring & red tassel */}
    <circle cx="20" cy="64" r="2.2" fill="#FACC15" />
    <line x1="20" y1="66" x2="20" y2="83" stroke="#FBBF24" strokeWidth="1.8" strokeLinecap="round" />
    <line x1="17" y1="68" x2="15" y2="80" stroke="#EF4444" strokeWidth="1.4" strokeLinecap="round" />
    <line x1="23" y1="68" x2="25" y2="80" stroke="#EF4444" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

const SPRING_2027_MILESTONES = [
  { label: 'Semester Jan-27', date: '18 Jan 2027', note: 'Khai giảng kỳ Jan-27' },
  { label: 'Tết Đinh Mùi 2027', date: '06 Feb 2027', note: 'Mùng 1 Tết Nguyên Đán' },
  { label: 'Semester May-27', date: '24 May 2027', note: 'Khai giảng kỳ May-27' },
  { label: 'Semester Sep-27', date: '20 Sep 2027', note: 'Khai giảng kỳ Sep-27' },
];

const TetCornerSprig: React.FC<{ variant?: 'mai' | 'dao'; className?: string }> = ({
  variant = 'mai',
  className = '',
}) => (
  <div
    aria-hidden="true"
    className={`pointer-events-none select-none flex items-start gap-0.5 opacity-60 ${className}`}
  >
    <TetBlossomSvg kind={variant} size={18} />
    <span className="-ml-1 mt-2.5">
      <TetBlossomSvg kind={variant === 'mai' ? 'dao' : 'mai'} size={12} />
    </span>
  </div>
);

const TetSectionHeading: React.FC<{
  id: string;
  title: string;
  description: string;
  meta: string;
  blossom?: 'mai' | 'dao';
  actions?: React.ReactNode;
}> = ({ id, title, description, meta, blossom = 'mai', actions }) => (
  <div className="relative pb-3.5 mb-5 border-b border-amber-300/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
    <div className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0" aria-hidden="true">
        <TetBlossomSvg kind={blossom} size={22} />
      </span>
      <div>
        <h2
          id={id}
          className="text-lg sm:text-xl font-bold text-[#8B1118] tracking-tight"
        >
          {title}
        </h2>
        <p className="mt-0.5 text-sm text-ink-secondary">{description}</p>
      </div>
    </div>
    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
      {actions ?? (
        <span className="text-xs font-mono tabular-nums text-amber-800/80">
          {meta}
        </span>
      )}
    </div>
  </div>
);

const DocumentCard: React.FC<{ doc: HandbookDocument; blossom?: 'mai' | 'dao' }> = ({
  doc,
  blossom = 'mai',
}) => {
  const IconComponent = doc.icon;
  return (
    <article className="relative overflow-hidden flex flex-col justify-between bg-gradient-to-br from-white via-[#FFFDFA] to-[#FFF5F0] rounded-[var(--radius-lg)] border border-amber-200/80 p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-(--shadow-elevated)">
      <TetCornerSprig variant={blossom} className="absolute -top-1 -right-1 opacity-45" />
      <div className="relative z-10">
        <div className="flex items-center justify-between gap-3 mb-4 pr-6">
          <div
            className="w-11 h-11 rounded-[var(--radius-md)] bg-gradient-to-br from-[#FDF1F2] to-[#FEF3C7] border border-amber-200/80 text-[#B41B1F] flex items-center justify-center shrink-0"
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

        <h3 className="text-base sm:text-lg font-semibold text-[#6F1016] [text-wrap:balance]">
          {doc.title}
        </h3>

        <p className="mt-2 text-sm text-ink-secondary">
          {doc.description}
        </p>
      </div>

      <div className="relative z-10 mt-6 pt-2 flex flex-wrap gap-2.5">
        <a
          href={doc.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Open ${doc.title} PDF in a new tab`}
          className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-[var(--radius-md)] bg-gradient-to-r from-[#B91C1C] to-[#DC241F] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[filter,transform] duration-150 ease-out hover:brightness-95 active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
        >
          <span>Open PDF</span>
          <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </a>

        <a
          href={doc.href}
          download={doc.downloadName}
          aria-label={`Download ${doc.title} PDF`}
          className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-[var(--radius-md)] bg-white/90 border border-amber-300/90 text-[#8B1118] text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ease-out hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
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
  const [heroImgError, setHeroImgError] = useState(false);
  const [stripImgError, setStripImgError] = useState(false);
  const [calendarImgError, setCalendarImgError] = useState(false);

  const tetGreeting = getTet2027GreetingMessage();

  return (
    <div className="relative space-y-8 rounded-[var(--radius-xl)] bg-gradient-to-b from-[#FFF8F2] via-[#FFFCF7] to-[#FFF4F2] p-3 sm:p-5 lg:p-6 border border-amber-200/70 shadow-(--shadow-card) overflow-hidden">
      {/* Subtle warm spring bokeh washes visible throughout the entire scroll */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[28%] -left-24 w-96 h-96 rounded-full bg-rose-200/25 blur-3xl select-none"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[55%] -right-24 w-96 h-96 rounded-full bg-amber-200/30 blur-3xl select-none"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-[12%] -left-20 w-80 h-80 rounded-full bg-amber-200/25 blur-3xl select-none"
      />

      {/* Continuous falling hoa mai & hoa dao petals scoped to Academic Portal */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none no-print"
      >
        {TET_PETALS.map((petal) => (
          <span
            key={petal.id}
            className="absolute -top-6 animate-tet-petal"
            style={
              {
                left: petal.left,
                animationDuration: petal.duration,
                animationDelay: petal.delay,
                ['--petal-opacity' as string]: petal.opacity,
                ['--petal-drift' as string]: petal.drift,
                ['--petal-end-drift' as string]: petal.endDrift,
              } as React.CSSProperties
            }
          >
            <TetBlossomSvg kind={petal.kind} size={petal.size} />
          </span>
        ))}
      </div>

      {/* Festive Tet 2027 Landing Hero Banner */}
      <section
        aria-label="Academic Department Tet 2027 Overview"
        className="relative overflow-hidden rounded-[var(--radius-xl)] border border-amber-300/60 bg-gradient-to-br from-[#8B1118] via-[#B41B1F] to-[#7A0F14] p-6 sm:p-8 lg:p-10 shadow-(--shadow-elevated)"
      >
        {/* Generated fine-art hoa mai & hoa dao hero artwork */}
        {!heroImgError && (
          <img
            src={TET_HERO_BANNER_SRC}
            alt="Hoa mai vàng và hoa đào hồng chào mừng năm mới 2027"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgError(true)}
            className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
          />
        )}

        {/* Measured contrast scrim so white & gold typography stays crisp */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#52080C]/88 via-[#730F15]/70 to-[#4B090C]/20 pointer-events-none"
        />

        {/* Delicate swaying red-and-gold lanterns */}
        <div
          aria-hidden="true"
          className="hidden md:flex items-start gap-5 absolute top-0 right-8 lg:right-14 pointer-events-none select-none z-10"
        >
          <TetLanternSvg className="animate-tet-lantern" />
          <TetLanternSvg className="animate-tet-lantern-delayed -mt-2 scale-90" />
        </div>

        {/* Hero Foreground Content */}
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
          <div className="space-y-4 max-w-2xl">
            <div className="flex flex-wrap items-center gap-4">
              <div className="inline-flex items-center justify-center rounded-[var(--radius-md)] bg-white/95 px-3.5 py-2 shadow-sm shrink-0">
                {logoError ? (
                  <span className="inline-block text-sm font-bold tracking-wider text-brand-navy">
                    Swinburne Vietnam
                  </span>
                ) : (
                  <img
                    src={LOGO_SRC}
                    alt="Swinburne Vietnam"
                    referrerPolicy="no-referrer"
                    className="h-10 sm:h-12 w-auto object-contain block"
                    onError={() => setLogoError(true)}
                  />
                )}
              </div>

              <div className="text-xs sm:text-sm font-medium text-amber-200 tracking-wide">
                <span>Chào Xuân Đinh Mùi 2027</span>
                <span aria-hidden="true" className="mx-2 text-amber-300/70">·</span>
                <span>An Khang Thịnh Vượng</span>
              </div>
            </div>

            <div>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-white [text-wrap:balance] drop-shadow-sm">
                Academic Department
              </h1>
              <p className="mt-2 text-sm sm:text-base text-amber-50/95 max-w-xl leading-relaxed">
                Operational hub, Smartsheet trackers, handbooks &amp; schedules · Swinburne Vietnam (Danang)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-amber-100/95 pt-1">
              <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200">
                <Flower2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="tabular-nums">{tetGreeting.headline}</span>
              </span>
              <span aria-hidden="true" className="text-amber-300/70">·</span>
              <span className="font-mono tabular-nums text-amber-50/90">{tetGreeting.detail}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Watercolor Hoa Dao & Hoa Mai Spring 2027 Key Milestones Strip */}
      <section
        aria-label="Key milestones for 2027"
        className="relative overflow-hidden rounded-[var(--radius-lg)] border border-amber-200/80 bg-[#FCFBF7] shadow-(--shadow-card)"
      >
        {!stripImgError && (
          <img
            src={TET_BLOSSOM_STRIP_SRC}
            alt="Cành hoa đào và hoa mai vẽ màu nước chào năm học 2027"
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setStripImgError(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-85 pointer-events-none select-none"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#FCFBF7]/25 via-[#FCFBF7]/92 to-[#FCFBF7]/25 pointer-events-none"
        />

        <div className="relative z-10 px-6 sm:px-10 lg:px-16 py-6">
          <div className="text-center mb-4">
            <h2 className="text-lg sm:text-xl font-bold text-[#8B1118] tracking-tight [text-wrap:balance]">
              Chào mừng năm 2027
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-ink-secondary">
              Khởi đầu năm học mới thật rạng rỡ, suôn sẻ và trọn vẹn cùng tập thể Academic Department
            </p>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 max-w-4xl mx-auto">
            {SPRING_2027_MILESTONES.map((item) => {
              const isTet = item.label.includes('Tết');
              return (
                <div
                  key={item.label}
                  className={`text-center px-3 py-3 rounded-[var(--radius-md)] border ${
                    isTet
                      ? 'bg-[#FDF1F2]/90 border-brand-red/30'
                      : 'bg-white/85 border-border-hairline/90'
                  }`}
                >
                  <div
                    className={`text-xs font-medium ${
                      isTet ? 'text-brand-red' : 'text-ink-muted'
                    }`}
                  >
                    {item.label}
                  </div>
                  <div
                    className={`mt-1 font-mono tabular-nums text-sm sm:text-base font-bold ${
                      isTet ? 'text-[#8B1118]' : 'text-brand-navy'
                    }`}
                  >
                    {item.date}
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-secondary">
                    {item.note}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Quick Access: Weekly Briefing & Monthly Report */}
      <section aria-label="Quick access briefing and monthly report" className="relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <article className="relative overflow-hidden bg-gradient-to-br from-white via-[#FFFDFA] to-[#FFF5F0] rounded-[var(--radius-lg)] border border-amber-200/80 p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-(--shadow-elevated) flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <TetCornerSprig variant="dao" className="absolute -top-1 -right-1 opacity-50" />
            <div className="relative z-10 flex items-start sm:items-center gap-4 min-w-0">
              <div
                className="w-11 h-11 rounded-[var(--radius-md)] bg-gradient-to-br from-[#FDF1F2] to-[#FEF3C7] border border-amber-200/80 text-[#B41B1F] flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <Video className="w-5 h-5" strokeWidth={2} />
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium text-amber-800/85">
                  {WEEKLY_BRIEFING.category}
                </p>
                <h2 className="mt-0.5 text-base sm:text-lg font-semibold text-[#6F1016] [text-wrap:balance]">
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

            <div className="relative z-10 shrink-0">
              <a
                href={WEEKLY_BRIEFING.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Join Progress Meeting with Dr. David Hoang on Google Meet in a new tab"
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-[var(--radius-md)] bg-gradient-to-r from-[#B91C1C] to-[#DC241F] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[filter,transform] duration-150 ease-out hover:brightness-95 active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <span>Join Google Meet</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </article>

          <article className="relative overflow-hidden bg-gradient-to-br from-white via-[#FFFDFA] to-[#FFF9EE] rounded-[var(--radius-lg)] border border-amber-200/80 p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-(--shadow-elevated) flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <TetCornerSprig variant="mai" className="absolute -top-1 -right-1 opacity-55" />
            <div className="relative z-10 flex items-start sm:items-center gap-4 min-w-0">
              <div
                className="w-11 h-11 rounded-[var(--radius-md)] bg-gradient-to-br from-[#FEF3C7] to-[#FDF1F2] border border-amber-200/80 text-[#B41B1F] flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <FileSpreadsheet className="w-5 h-5" strokeWidth={2} />
              </div>

              <div className="min-w-0">
                <p className="text-xs font-medium text-amber-800/85">
                  {STUDENT_QUANTITY_REPORT.category}
                </p>
                <h2 className="mt-0.5 text-base sm:text-lg font-semibold text-[#6F1016] [text-wrap:balance]">
                  {STUDENT_QUANTITY_REPORT.title}
                </h2>
                <p className="mt-1 text-sm text-ink-secondary">
                  {STUDENT_QUANTITY_REPORT.description}
                </p>
              </div>
            </div>

            <div className="relative z-10 shrink-0">
              <a
                href={STUDENT_QUANTITY_REPORT.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Student Quantity Monthly Report Google Sheet in a new tab"
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-[var(--radius-md)] bg-gradient-to-r from-[#B91C1C] to-[#DC241F] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[filter,transform] duration-150 ease-out hover:brightness-95 active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <span>Open Google Sheet</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
          </article>
        </div>
      </section>

      {/* SVAP Forms & Operational Trackers */}
      <section aria-labelledby="section-svap-smartsheet" className="relative z-10">
        <TetSectionHeading
          id="section-svap-smartsheet"
          title="SVAP Forms & Operational Trackers"
          description="Enrolment amendment forms, unit delivery staffing, and academic integrity tracking on Smartsheet."
          meta="Smartsheet"
          blossom="mai"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {SVAP_OPERATIONS.map((item, idx) => {
            const IconComponent = item.icon;
            return (
              <article
                key={item.id}
                className="relative overflow-hidden flex flex-col justify-between bg-gradient-to-br from-white via-[#FFFDFA] to-[#FFF6F2] rounded-[var(--radius-lg)] border border-amber-200/80 p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-(--shadow-elevated)"
              >
                <TetCornerSprig
                  variant={idx % 2 === 0 ? 'mai' : 'dao'}
                  className="absolute -top-1 -right-1 opacity-45"
                />
                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-3 mb-4 pr-5">
                    <div
                      className="w-11 h-11 rounded-[var(--radius-md)] bg-gradient-to-br from-[#FDF1F2] to-[#FEF3C7] border border-amber-200/80 text-[#B41B1F] flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <IconComponent className="w-5 h-5" strokeWidth={2} />
                    </div>

                    <span className="text-xs font-medium text-amber-800/80">
                      {item.category}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-[#6F1016] [text-wrap:balance]">
                    {item.title}
                  </h3>
                </div>

                <div className="relative z-10 mt-5 pt-2 flex flex-wrap gap-2.5">
                  {item.links.map((link) => (
                    <a
                      key={link.href}
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={link.ariaLabel}
                      className={
                        link.variant === 'primary'
                          ? 'inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-2 rounded-[var(--radius-md)] bg-gradient-to-r from-[#B91C1C] to-[#DC241F] text-white text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-[filter] duration-150 ease-out hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red'
                          : 'inline-flex items-center justify-center gap-1.5 min-h-10 px-3.5 py-2 rounded-[var(--radius-md)] bg-white/90 border border-amber-300/90 text-[#8B1118] text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ease-out hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500'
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
      <section aria-labelledby="section-qea-sheets" className="relative z-10">
        <TetSectionHeading
          id="section-qea-sheets"
          title="QEA Discipline Sheets"
          description="Direct links to discipline Smartsheet workbooks."
          meta="04 disciplines"
          blossom="dao"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {QEA_SHEETS.map((sheet, idx) => (
            <a
              key={sheet.id}
              href={sheet.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${sheet.code} Smartsheet in a new tab`}
              className="relative overflow-hidden group flex items-center justify-between gap-4 min-h-11 bg-gradient-to-br from-white via-[#FFFDFA] to-[#FFF7F3] rounded-[var(--radius-lg)] border border-amber-200/80 p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-(--shadow-elevated) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
            >
              <TetCornerSprig
                variant={idx % 2 === 0 ? 'dao' : 'mai'}
                className="absolute -bottom-1 right-1 opacity-40"
              />
              <div className="relative z-10 flex items-center gap-3.5 min-w-0">
                <div
                  className="w-10 h-10 rounded-[var(--radius-md)] bg-gradient-to-br from-[#FDF1F2] to-[#FEF3C7] border border-amber-200/80 text-[#B41B1F] flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <Table2 className="w-5 h-5" strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-semibold text-[#6F1016] font-mono">
                    {sheet.code}
                  </h3>
                  <p className="text-xs text-ink-secondary truncate">
                    {sheet.discipline} · Smartsheet
                  </p>
                </div>
              </div>

              <ArrowUpRight
                className="relative z-10 w-5 h-5 text-[#B41B1F] shrink-0 transition-transform duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                aria-hidden="true"
              />
            </a>
          ))}
        </div>
      </section>

      {/* Reporting & Internal Repository */}
      <section aria-labelledby="section-reporting-repository" className="relative z-10">
        <TetSectionHeading
          id="section-reporting-repository"
          title="Reporting & Internal Repository"
          description="Power BI analytics and internal SharePoint document storage."
          meta="Microsoft 365"
          blossom="mai"
        />

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {ANALYTICS_AND_RESOURCES.map((resource, idx) => {
            const IconComponent = resource.icon;
            return (
              <article
                key={resource.id}
                className="relative overflow-hidden flex flex-col justify-between bg-gradient-to-br from-white via-[#FFFDFA] to-[#FFF6F0] rounded-[var(--radius-lg)] border border-amber-200/80 p-5 shadow-(--shadow-card) transition-[transform,box-shadow,border-color] duration-150 ease-out hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-(--shadow-elevated)"
              >
                <TetCornerSprig
                  variant={idx === 1 ? 'dao' : 'mai'}
                  className="absolute -top-1 -right-1 opacity-45"
                />
                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-3 mb-4 pr-6">
                    <div
                      className="w-11 h-11 rounded-[var(--radius-md)] bg-gradient-to-br from-[#FDF1F2] to-[#FEF3C7] border border-amber-200/80 text-[#B41B1F] flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <IconComponent className="w-5 h-5" strokeWidth={2} />
                    </div>

                    <span className="text-right text-xs font-medium text-amber-800/80">
                      {resource.category}
                    </span>
                  </div>

                  <h3 className="text-base sm:text-lg font-semibold text-[#6F1016] [text-wrap:balance]">
                    {resource.title}
                  </h3>

                  <p className="mt-2 text-sm text-ink-secondary">
                    {resource.description}
                  </p>
                </div>

                <div className="relative z-10 mt-6 pt-2">
                  <a
                    href={resource.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${resource.title} in a new tab`}
                    className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-[var(--radius-md)] bg-gradient-to-r from-[#B91C1C] to-[#DC241F] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[filter,transform] duration-150 ease-out hover:brightness-95 active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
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
      <div className="relative z-10 grid grid-cols-1 xl:grid-cols-2 gap-8 items-stretch">
        {/* Guidelines */}
        <section aria-labelledby="section-guidelines" className="flex flex-col">
          <TetSectionHeading
            id="section-guidelines"
            title="Guidelines"
            description="Operational manuals, assessment policies, and quality guidelines."
            meta={`${String(GUIDELINES.length).padStart(2, '0')} PDF documents`}
            blossom="dao"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 flex-1">
            {GUIDELINES.map((doc, idx) => (
              <DocumentCard key={doc.id} doc={doc} blossom={idx % 2 === 0 ? 'dao' : 'mai'} />
            ))}
          </div>
        </section>

        {/* Handbooks */}
        <section aria-labelledby="section-handbooks" className="flex flex-col">
          <TetSectionHeading
            id="section-handbooks"
            title="Handbooks"
            description="Official academic and student handbooks across semesters."
            meta={`${String(HANDBOOKS.length).padStart(2, '0')} PDF documents`}
            blossom="mai"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 flex-1">
            {HANDBOOKS.map((doc, idx) => (
              <DocumentCard key={doc.id} doc={doc} blossom={idx % 2 === 0 ? 'mai' : 'dao'} />
            ))}
          </div>
        </section>
      </div>

      {/* Academic Calendar 2027 */}
      <section aria-labelledby="section-academic-calendar" className="relative z-10">
        <TetSectionHeading
          id="section-academic-calendar"
          title="Academic Calendar 2027"
          description="Swinburne Vietnam Higher Education Academic Calendar and key semester dates for 2027."
          meta="2027"
          blossom="mai"
          actions={
            <>
              <a
                href={ACADEMIC_CALENDAR_2027.imageSrc}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open full 2027 Academic Calendar image in a new tab"
                className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-[var(--radius-md)] bg-gradient-to-r from-[#B91C1C] to-[#DC241F] text-white text-sm font-medium whitespace-nowrap shrink-0 transition-[filter,transform] duration-150 ease-out hover:brightness-95 active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <span>Open full image</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>

              <a
                href={ACADEMIC_CALENDAR_2027.imageSrc}
                download={ACADEMIC_CALENDAR_2027.downloadName}
                aria-label="Download 2027 Academic Calendar image"
                className="inline-flex items-center justify-center gap-2 min-h-10 px-4 py-2 rounded-[var(--radius-md)] bg-white/90 border border-amber-300/90 text-[#8B1118] text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-150 ease-out hover:bg-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Download</span>
              </a>
            </>
          }
        />

        <div className="relative overflow-hidden bg-gradient-to-br from-white via-[#FFFDFA] to-[#FFF7F0] rounded-[var(--radius-lg)] border border-amber-200/80 p-5 shadow-(--shadow-card)">
          <TetCornerSprig variant="dao" className="absolute top-2 right-2 opacity-55" />
          <div className="relative z-10 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-5">
              <a
                href={ACADEMIC_CALENDAR_2027.imageSrc}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View Swinburne Vietnam Higher Education Academic Calendar 2027 at full resolution in a new tab"
                className="group block rounded-[var(--radius-md)] border border-amber-200/80 bg-white/80 overflow-hidden transition-colors duration-150 ease-out hover:border-amber-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                {calendarImgError ? (
                  <div className="p-8 text-center space-y-2 text-ink-secondary">
                    <Calendar className="w-8 h-8 mx-auto text-[#B41B1F]" />
                    <div className="text-sm font-semibold text-[#6F1016]">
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
                  className="w-10 h-10 rounded-[var(--radius-md)] bg-gradient-to-br from-[#FDF1F2] to-[#FEF3C7] border border-amber-200/80 text-[#B41B1F] flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <Calendar className="w-5 h-5" strokeWidth={2} />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-semibold text-[#6F1016]">
                    Key Dates 2027
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    Semester January, Semester May, and Semester September milestones
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto rounded-[var(--radius-md)] border border-amber-200/80 bg-white/90">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gradient-to-r from-[#FEF3C7]/70 via-[#FDF1F2]/80 to-[#FEF3C7]/70 border-b border-amber-200/80">
                      <th
                        scope="col"
                        className="py-3 px-4 text-xs font-semibold text-[#8B1118]"
                      >
                        Key Date
                      </th>
                      <th
                        scope="col"
                        className="py-3 px-4 text-xs font-semibold text-[#8B1118] whitespace-nowrap"
                      >
                        Semester January
                      </th>
                      <th
                        scope="col"
                        className="py-3 px-4 text-xs font-semibold text-[#8B1118] whitespace-nowrap"
                      >
                        Semester May
                      </th>
                      <th
                        scope="col"
                        className="py-3 px-4 text-xs font-semibold text-[#8B1118] whitespace-nowrap"
                      >
                        Semester September
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-amber-100 text-sm">
                    {KEY_DATES_2027.map((row) => (
                      <tr
                        key={row.milestone}
                        className="transition-colors duration-150 hover:bg-amber-50/55"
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
      <div className="relative z-10">
        <HqDutyRosterSection
          regulationsSlot={
            <div>
              <div className="flex items-center gap-3 mb-4">
                <div
                  className="w-10 h-10 rounded-[var(--radius-md)] bg-gradient-to-br from-[#FDF1F2] to-[#FEF3C7] border border-amber-200/80 text-[#B41B1F] flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <ShieldCheck className="w-5 h-5" strokeWidth={2} />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-semibold text-[#6F1016]">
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
                    className="rounded-[var(--radius-md)] border border-amber-200/80 bg-gradient-to-br from-white to-[#FFF7F2] p-4 flex items-start gap-3"
                  >
                    <span className="font-mono tabular-nums text-xs font-semibold text-[#8B1118] bg-gradient-to-br from-[#FEF3C7] to-[#FDF1F2] border border-amber-300/80 rounded-[var(--radius-sm)] w-6 h-6 flex items-center justify-center shrink-0 mt-0.5">
                      {reg.id}
                    </span>
                    <p className="text-sm text-ink-secondary">
                      <strong className="font-semibold text-[#6F1016]">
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

      {/* Festive Tet 2027 Closing Blossom Footer Banner */}
      <section
        aria-label="New Year 2027 greeting"
        className="relative z-10 overflow-hidden rounded-[var(--radius-lg)] border border-amber-200/90 bg-[#FCFBF7] shadow-(--shadow-card)"
      >
        {!stripImgError && (
          <img
            src={TET_BLOSSOM_STRIP_SRC}
            alt="Hoa đào và hoa mai chúc mừng năm mới 2027"
            referrerPolicy="no-referrer"
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover object-bottom opacity-80 pointer-events-none select-none"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#FCFBF7]/20 via-[#FCFBF7]/90 to-[#FCFBF7]/20 pointer-events-none"
        />
        <div className="relative z-10 px-6 py-7 text-center space-y-1.5">
          <div className="inline-flex items-center justify-center gap-2.5">
            <TetBlossomSvg kind="dao" size={20} />
            <h2 className="text-lg sm:text-xl font-bold text-[#8B1118] tracking-tight">
              Chúc Mừng Năm Mới · Xuân Đinh Mùi 2027
            </h2>
            <TetBlossomSvg kind="mai" size={20} />
          </div>
          <p className="text-xs sm:text-sm text-ink-secondary">
            Kính chúc toàn thể Thầy Cô &amp; Cán bộ Học vụ Swinburne Vietnam (Danang) một năm mới dồi dào sức khỏe, vạn sự như ý và thật nhiều thành công!
          </p>
        </div>
      </section>
    </div>
  );
};
