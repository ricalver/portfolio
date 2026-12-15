/** Every public page, with the title and heading a visitor should see. */
export const sitePages = [
  {
    path: '/',
    name: 'home',
    title: /Richard Calvert, QA automation engineer/,
    heading: /I test the systems/,
  },
  {
    path: '/experience',
    name: 'experience',
    title: /^Experience \| Richard Calvert$/,
    heading: /^Experience$/,
  },
  {
    path: '/projects',
    name: 'projects',
    title: /^Projects \| Richard Calvert$/,
    heading: /^Projects$/,
  },
  {
    path: '/contact',
    name: 'contact',
    title: /^Contact \| Richard Calvert$/,
    heading: /^Send a message$/,
  },
] as const;

export type SitePage = (typeof sitePages)[number];

export const repoUrl = 'https://github.com/ricalver/portfolio';
export const githubUrl = 'https://github.com/ricalver';
export const linkedinUrl = 'https://www.linkedin.com/in/richard-calvert-qa/';
