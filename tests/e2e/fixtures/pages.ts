/** Every public page, with the title and heading a visitor should see. */
export const sitePages = [
  {
    path: '/',
    name: 'home',
    title: /Richard Calvert, QA automation engineer/,
    heading: /I test the systems/,
  },
  {
    path: '/contact',
    name: 'contact',
    title: /^Contact \| Richard Calvert$/,
    heading: /^Send a message$/,
  },
] as const;

/** Home page sections the header links to. */
export const homeSections = [
  { id: 'experience', link: 'Experience', heading: 'Experience' },
  { id: 'projects', link: 'Projects', heading: 'Projects' },
] as const;

export type SitePage = (typeof sitePages)[number];

export const repoUrl = 'https://github.com/ricalver/portfolio';
export const githubUrl = 'https://github.com/ricalver';
export const linkedinUrl = 'https://www.linkedin.com/in/richard-calvert-qa/';
