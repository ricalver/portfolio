/**
 * Test data: the site's pages, sections and public links, kept apart from the specs.
 *
 * @packageDocumentation
 */

/** Every public page, with the title and heading a visitor should see. Specs loop over it. */
export const sitePages = [
  {
    path: '/',
    name: 'home',
    title: /Richard Calvert, Senior QA Automation Engineer/,
    heading: /^Senior QA Automation Engineer \| and SDET$/,
  },
  {
    path: '/tests',
    name: 'tests',
    title: /^Test runs \| Richard Calvert$/,
    heading: /^Test runs$/,
  },
  {
    path: '/contact',
    name: 'contact',
    title: /^Contact \| Richard Calvert$/,
    heading: /^Let’s talk$/,
  },
  {
    path: '/terms',
    name: 'terms',
    title: /^Terms of use \| Richard Calvert$/,
    heading: /^Terms of use$/,
  },
  {
    path: '/privacy',
    name: 'privacy',
    title: /^Privacy notice \| Richard Calvert$/,
    heading: /^Privacy notice$/,
  },
] as const;

/** Home page sections the header links to. */
export const homeSections = [
  { id: 'experience', link: 'Experience', heading: 'Experience' },
  { id: 'projects', link: 'Projects', heading: 'Projects' },
] as const;

/** One entry of {@link sitePages}. */
export type SitePage = (typeof sitePages)[number];

/** The source repository; every page links it in the header and footer. */
export const repoUrl = 'https://github.com/ricalver/portfolio';
/** The owner's GitHub profile, linked in the hero and on the contact page. */
export const githubUrl = 'https://github.com/ricalver';
/** The owner's LinkedIn profile, linked in the hero and on the contact page. */
export const linkedinUrl = 'https://www.linkedin.com/in/richard-calvert-qa/';
