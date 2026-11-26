import { useState } from 'react';

interface AcademicApp {
  id: string;
  title: string;
  description: string;
  href: string;
  iconClass: string;
}

const APPS: AcademicApp[] = [
  {
    id: 'lecturer-report',
    title: 'SWB Lecturer Report',
    description:
      'Import the teaching timetable from Excel, enter teaching records and generate lecturer teaching-hour reports.',
    href: 'https://swb-lecturer-report.vercel.app/',
    iconClass: 'fa-solid fa-chalkboard-user',
  },
  {
    id: 'academic-pathway',
    title: 'SWB Academic Pathway',
    description:
      'Look up student records, view the 9-term degree pathway matrix, review transcripts and check prerequisite eligibility for units.',
    href: 'https://swb-academic-pathway.vercel.app/',
    iconClass: 'fa-solid fa-route',
  },
  {
    id: 'exam-document',
    title: 'SWB Exam Document',
    description:
      'Generate and print the standard invigilation document set for exam administrators.',
    href: 'https://swb-exam-document.vercel.app/',
    iconClass: 'fa-solid fa-clipboard-list',
  },
  {
    id: 'rescheduler',
    title: 'SWB Rescheduler',
    description:
      'Suggest and validate class reschedules with an intelligent timetable clash check for students.',
    href: 'https://swb-rescheduler.vercel.app/',
    iconClass: 'fa-solid fa-calendar-days',
  },
];

const LOGO_URL = 'https://i.postimg.cc/xdxm4WMd/Logo-SUT.png';

export default function App() {
  const [logoError, setLogoError] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#1E293B]">
      <header className="bg-white border-b border-[#DCE3EC]">
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-6 sm:py-8">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-7">
            <div className="shrink-0">
              {logoError ? (
                <span className="inline-block text-[20px] sm:text-[22px] font-bold tracking-wider text-[#0B2545] uppercase">
                  SWINBURNE VIETNAM
                </span>
              ) : (
                <img
                  src={LOGO_URL}
                  alt="Swinburne Vietnam"
                  className="h-[48px] sm:h-[56px] md:h-[64px] w-auto object-contain block"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                />
              )}
            </div>

            <div
              className="hidden sm:block w-px self-stretch bg-[#DCE3EC]"
              aria-hidden="true"
            />

            <div>
              <h1 className="text-[28px] sm:text-[32px] md:text-[38px] font-bold leading-tight tracking-[-0.015em] text-[#0B2545] [text-wrap:balance]">
                SWB Academic Apps
              </h1>
              <p className="mt-1.5 text-[16px] leading-relaxed text-[#334155]">
                Internal web applications for academic staff · Swinburne Vietnam (Da Nang)
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-8 sm:py-12">
        <p className="text-[17px] sm:text-[18px] leading-[1.6] text-[#334155] mb-6 sm:mb-8">
          Select an application below. Each one opens in a new tab.
        </p>

        <section aria-label="Academic applications">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 xl:gap-6">
            {APPS.map((app) => (
              <article
                key={app.id}
                className="group flex flex-col justify-between bg-white rounded-[12px] border border-[#DCE3EC] p-5 xl:p-7 shadow-[0_1px_3px_rgba(11,37,69,0.05)] transition-[transform,border-color,box-shadow] duration-200 ease-out hover:-translate-y-[2px] hover:border-[#1F4E9A] hover:shadow-[0_6px_16px_rgba(11,37,69,0.08)]"
              >
                <div>
                  <div
                    className="w-12 h-12 rounded-full bg-[#EDF2FA] text-[#1F4E9A] flex items-center justify-center mb-5"
                    aria-hidden="true"
                  >
                    <i className={`${app.iconClass} text-[20px]`} />
                  </div>

                  <h2 className="text-[22px] xl:text-[23px] font-semibold leading-snug text-[#0B2545] [text-wrap:balance]">
                    {app.title}
                  </h2>

                  <p className="mt-3 text-[16px] leading-[1.6] text-[#334155]">
                    {app.description}
                  </p>
                </div>

                <div className="mt-7 pt-1">
                  <a
                    href={app.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${app.title} in a new tab`}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 xl:px-5 py-2.5 rounded-[8px] bg-[#1F4E9A] text-white text-[16px] font-medium whitespace-nowrap transition-colors duration-150 ease-out hover:bg-[#163B75] active:bg-[#112F5E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1F4E9A]"
                  >
                    <span>Open application</span>
                    <i
                      className="fa-solid fa-arrow-up-right-from-square text-[14px]"
                      aria-hidden="true"
                    />
                  </a>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#DCE3EC] bg-white">
        <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 py-7 sm:py-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6 text-center md:text-left text-[16px] text-[#334155]">
            <div className="flex items-center justify-center md:justify-start gap-2.5">
              <i
                className="fa-solid fa-user-tie text-[#1F4E9A] shrink-0"
                aria-hidden="true"
              />
              <span>Developed by: Nguyen Dang Minh Duc</span>
            </div>

            <div className="flex items-center justify-center md:justify-center gap-2.5">
              <i
                className="fa-solid fa-id-badge text-[#1F4E9A] shrink-0"
                aria-hidden="true"
              />
              <span>Academic Staff</span>
            </div>

            <div className="flex items-center justify-center md:justify-end gap-2.5">
              <i
                className="fa-solid fa-building-columns text-[#1F4E9A] shrink-0"
                aria-hidden="true"
              />
              <span>Swinburne Vietnam (Da Nang)</span>
            </div>
          </div>

          <p className="mt-5 pt-5 border-t border-[#EDF1F5] text-center text-[14px] text-[#475569]">
            © 2026 Swinburne Vietnam · Internal use only
          </p>
        </div>
      </footer>
    </div>
  );
}
