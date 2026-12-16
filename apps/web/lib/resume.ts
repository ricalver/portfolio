/**
 * Site copy drawn from Richard's resume: experience, skills and education.
 *
 * @packageDocumentation
 */

/**
 * An ISO 8601 year and month, such as `2022-07`. Kept as a string so it sorts correctly and
 * can go straight into a `<time dateTime>` attribute.
 */
export type YearMonth = `${number}-${number}`;

/** One job title held at an employer, with its dates and achievements. */
export interface Role {
  /** Job title as it appears on the resume. */
  title: string;
  /** First month in the role. */
  start: YearMonth;
  /** Last month in the role. */
  end: YearMonth;
  /** Achievements, one sentence each, most important first. */
  highlights: readonly string[];
}

/** A company on the timeline and the roles held there. */
export interface Employer {
  /** Unique slug, used as the employer heading's fragment id. */
  id: string;
  /** Company name. */
  company: string;
  /** Short aside shown after the name, such as an acquisition or closure. */
  note?: string;
  /** One line on what the company does. */
  summary: string;
  /** Roles held, most recent first. */
  roles: readonly Role[];
}

/** The professional summary shown at the top of the Experience section. */
export const summary =
  'QA automation engineer with 14 years of experience testing real-time communications and CDN platforms, from SIP and WebRTC telephony to HTTP/2 edge services. I build test frameworks from the ground up, chase defects down to the packet, and make pipelines faster.';

/**
 * Employers, most recent first. Tests check the order and that roles never overlap.
 *
 * @remarks
 * The career break and the trustee role are left off on purpose (owner's decision).
 */
export const experience: readonly Employer[] = [
  {
    id: 'stackpath',
    company: 'StackPath',
    note: 'dissolved June 2024',
    summary: 'CDN and edge services, including the Highwinds CDN and its APIs.',
    roles: [
      {
        title: 'Senior QA Automation Engineer',
        start: '2022-07',
        end: '2023-09',
        highlights: [
          'Led end-to-end, integration, unit and regression testing of the CDN, maintaining a suite of 10,000+ automated tests in Ruby/RSpec, Python and Bash.',
          'Built libraries that control HTTP client and origin behaviour down to the packet level, including encryption and authorization standards.',
          'Removed over 10,000 lines of technical debt and updated thousands of tests, making the suite faster and more reliable.',
          'Set code standards with custom RuboCop rules and shared IntelliJ settings, and standardised SimpleCov coverage across environments.',
          'Mentored junior engineers on onboarding, QA methodology and career growth, and took part in hiring.',
        ],
      },
      {
        title: 'QA Automation Engineer',
        start: '2019-12',
        end: '2022-07',
        highlights: [
          'Designed test frameworks and Linux and Proxmox lab environments for the CDN and its APIs.',
          'Automated hundreds of scenarios covering up to 64 permutations of environment, client, origin and CDN configuration.',
          'Kept testing running through the migration from the in-house HTTP/2 proxy to Envoy by adapting the harness to cover both.',
          'Built suites for origin health checks, failover, round-robin and IPv6 DNS, and routing changes.',
        ],
      },
    ],
  },
  {
    id: 'cisco',
    company: 'Cisco Systems',
    summary: 'Tools and testing for the Webex (formerly Spark) developer SDK and API.',
    roles: [
      {
        title: 'Software Engineer',
        start: '2017-03',
        end: '2018-07',
        highlights: [
          'Redesigned the CI/CD pipeline with parallel stages in Jenkins, Docker and Bash, cutting build times by over 50%.',
          'Built a Node.js chatbot joining JIRA and Webex on an AWS serverless architecture.',
          'Wrote a pipeline step that turned commit messages into release documentation.',
          'Wrote Selenium UI tests and Locust load tests, and tested chat, voice and video (SIP and WebRTC) in the Webex demo app.',
        ],
      },
    ],
  },
  {
    id: 'aspect',
    company: 'Aspect Software',
    note: 'acquired Voxeo',
    summary: 'Omnichannel contact centre platform built on the Voxeo Prophecy IVR.',
    roles: [
      {
        title: 'Senior QA Engineer',
        start: '2013-07',
        end: '2017-03',
        highlights: [
          'Designed an open-ended test automation framework for the Prophecy IVR platform that ran in the build pipeline as an early warning for broken builds.',
          'Led testing of integration services for IVR, Cisco UCM and Unified IP WFM.',
          'Led prototyping of a cloud platform on AWS combining IVR and SaaS: multi-VPC networking, SIP trunking, SBC, RDS, API Gateway and WAF.',
          'Recruited, mentored and led a team of 7.',
        ],
      },
    ],
  },
  {
    id: 'voxeo',
    company: 'Voxeo',
    summary: 'Hosted SIP IVR platform and developer tools.',
    roles: [
      {
        title: 'Senior QA Engineer',
        start: '2013-01',
        end: '2013-07',
        highlights: [
          'Rewrote the CI/CD smoke test suite, merging six microservices into one Python application for the SIP IVR platform.',
          'Ran performance testing against customers’ technical and business requirements, and trained customers on telephony integration.',
          'Built manual test applications for T.38 fax, SMS, WebRTC and SIPS/SRTP.',
        ],
      },
      {
        title: 'Quality Assurance Engineer',
        start: '2010-08',
        end: '2013-01',
        highlights: [
          'Designed and ran thousands of regression, API, security and performance tests, including for PCI-compliant solutions.',
          'Investigated defects across TCP/IP, UDP, HTTP, OpenSSL, DNS and several web and database servers with Wireshark.',
          'Checked CCXML, VXML, SRGS and SIP implementations against the W3C and RFC specifications.',
        ],
      },
    ],
  },
  {
    id: 'lbbe',
    company: 'Lindemann Bentzon Bojack Engineering',
    summary: 'Structural engineering, before software.',
    roles: [
      {
        title: 'Structural Project Engineer',
        start: '2006-03',
        end: '2010-08',
        highlights: [
          'Designed residential and commercial structures and built calculation and report generation tools.',
          'Won first-round Miami-Dade approval of a proprietary cladding system through empirical design and testing.',
        ],
      },
    ],
  },
];

/** Skills grouped by area, in display order. */
export const skills: readonly { group: string; items: readonly string[] }[] = [
  {
    group: 'Languages',
    items: ['Python', 'Ruby (RSpec)', 'Bash', 'JavaScript and Node.js', 'PHP', 'Perl', 'SQL'],
  },
  {
    group: 'Testing',
    items: [
      'End to end',
      'Integration',
      'Regression',
      'API',
      'Load and performance',
      'Selenium WebDriver',
      'Locust',
      'JMeter',
      'Postman',
    ],
  },
  {
    group: 'Protocols and networking',
    items: [
      'SIP and SIPS',
      'WebRTC',
      'SRTP',
      'T.38',
      'IVR (VoiceXML, CCXML)',
      'HTTP/2',
      'TCP/IP',
      'DNS and IPv6',
      'TLS and OpenSSL',
      'Wireshark',
    ],
  },
  {
    group: 'Infrastructure and CI/CD',
    items: [
      'Linux',
      'Docker',
      'Jenkins',
      'Git and GitHub',
      'AWS',
      'Proxmox',
      'Envoy',
      'Chef',
      'Ansible',
      'Grafana',
      'Splunk',
    ],
  },
];

/** Degree shown at the end of the Experience section. */
export const education = {
  school: 'University of Central Florida',
  degree: 'B.S. in Civil Engineering, minor in Mathematics',
  graduated: '2006-05' as YearMonth,
};

const monthYear = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * Formats an ISO year-month for display.
 *
 * @param value - A year-month such as `2022-07`.
 * @returns The short month and year, such as `Jul 2022`, always in UTC so the month never
 *   shifts with the visitor's time zone.
 * @throws Error if `value` is not a year-month.
 *
 * @example
 * ```ts
 * formatYearMonth('2019-12'); // 'Dec 2019'
 * ```
 */
export function formatYearMonth(value: YearMonth): string {
  const [year, month] = value.split('-').map(Number);
  if (!year || !month) throw new Error(`Invalid year-month: ${value}`);
  return monthYear.format(new Date(Date.UTC(year, month - 1, 1)));
}
