/**
 * Home page section `#experience`.
 *
 * @packageDocumentation
 */

import { education, experience, formatYearMonth, skills, summary } from '@/lib/resume';
import { Badge } from '@/components/ui/badge';

/**
 * The Experience section of the home page: summary, timeline, skills and education. Each
 * employer is a box on the timeline; the line and its circles sit outside the box.
 */
export function ExperienceSection() {
  return (
    <section id="experience" className="shell band section" aria-labelledby="experience-title">
      <header className="section-header" data-reveal>
        <h2 id="experience-title">Experience</h2>
        <p className="lede">{summary}</p>
      </header>

      <ol className="timeline" aria-label="Employers, most recent first">
        {experience.map((employer) => (
          <li key={employer.id} className="employer">
            {/* The box and its name rise over the same scroll as the first role, and all three
                are upright together. */}
            <div className="employer-card" data-reveal>
              <div className="employer-intro">
                <h3 id={employer.id} className="employer-name">
                  {employer.company}
                  {employer.note ? <span className="employer-note"> ({employer.note})</span> : null}
                </h3>
                <p className="employer-summary">{employer.summary}</p>
              </div>
              {employer.roles.map((role, index) => (
                <article
                  key={`${role.title}-${role.start}`}
                  className="role"
                  data-reveal
                  data-reveal-until={index === 0 ? '' : undefined}
                >
                  <h4>{role.title}</h4>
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
            </div>
          </li>
        ))}
      </ol>

      <div className="subsection">
        <h3 id="skills-title" data-reveal>
          Skills
        </h3>
        <dl className="skills" aria-labelledby="skills-title">
          {skills.map((group) => (
            <div key={group.group} className="skill-group" data-reveal>
              <dt>{group.group}</dt>
              <dd>
                <ul className="tag-list">
                  {group.items.map((item) => (
                    <li key={item}>
                      <Badge
                        variant="outline"
                        className="bg-background px-2.5 text-sm font-normal whitespace-normal"
                      >
                        {item}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="subsection" data-reveal>
        <h3 id="education-title">Education</h3>
        <p>
          {education.degree}, {education.school},{' '}
          <time dateTime={education.graduated}>{formatYearMonth(education.graduated)}</time>.
        </p>
      </div>
    </section>
  );
}
