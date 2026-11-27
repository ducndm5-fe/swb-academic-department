import { useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  FolderOpen,
  IdCard,
  Presentation,
  Route,
  ShieldAlert,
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
                SWB Academic Apps
              </h1>
              <p className="mt-1 text-body text-ink-secondary">
                Internal web applications for Academic Staff · Swinburne Vietnam (Danang)
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full px-4 sm:px-6 lg:px-10 xl:px-12 py-8 sm:py-10 lg:py-12 space-y-10">
        <section aria-labelledby="section-weekly-briefing">
          <div className="bg-surface rounded-card border border-border-hairline p-5 xl:p-6 shadow-card transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand-red-border hover:shadow-card-hover focus-within:border-brand-red-border flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
                aria-label="Join Monday Academic Briefing with Mr. Ha on Google Meet in a new tab"
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-btn bg-brand-red text-white text-body font-medium whitespace-nowrap transition-[background-color,transform] duration-150 ease-out hover:bg-brand-red-hover active:scale-99 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
              >
                <span>Join Google Meet</span>
                <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </a>
            </div>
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
