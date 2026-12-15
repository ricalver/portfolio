import type { Metadata } from 'next';
import { education, experience, formatYearMonth, skills, summary } from '@/lib/resume';

export const metadata: Metadata = {
  title: 'Experience',
  description: 'Fourteen years of QA automation across SIP, WebRTC, IVR and CDN platforms.',
};

export default function ExperiencePage() {
  return (
    <div className="shell page">
      <header className="page-header">
        <h1>Experience</h1>
        <p className="lede">{summary}</p>
      </header>

      <ol className="timeline" aria-label="Employers, most recent first">
        {experience.map((employer) => (
          <li key={employer.id} className="employer">
            <h2 id={employer.id}>
              {employer.company}
              {employer.note ? <span className="employer-note"> ({employer.note})</span> : null}
            </h2>
            <p className="employer-summary">{employer.summary}</p>
            {employer.roles.map((role) => (
              <article key={`${role.title}-${role.start}`} className="role">
                <h3>{role.title}</h3>
                <p className="role-dates">
                  <time dateTime={role.start}>{formatYearMonth(role.start)}</time>
                  {' to '}
                  <time dateTime={role.end}>{formatYearMonth(role.end)}</time>
                </p>
                <ul className="role-highlights">
                  {role.highlights.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </article>
            ))}
          </li>
        ))}
      </ol>

      <section className="band" aria-labelledby="skills-title">
        <h2 id="skills-title">Skills</h2>
        <dl className="skills">
          {skills.map((group) => (
            <div key={group.group} className="skill-group">
              <dt>{group.group}</dt>
              <dd>
                <ul className="tag-list">
                  {group.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="band" aria-labelledby="education-title">
        <h2 id="education-title">Education</h2>
        <p>
          {education.degree}, {education.school},{' '}
          <time dateTime={education.graduated}>{formatYearMonth(education.graduated)}</time>.
        </p>
      </section>
    </div>
  );
}
