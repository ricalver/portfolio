import { site } from '@/lib/site';

export default function HomePage() {
  return (
    <main className="placeholder">
      <h1>Portfolio</h1>
      <p>This site is under construction. The first version ships at milestone M1.</p>
      <p>
        <a href={site.repoUrl}>View the source on GitHub</a>
      </p>
    </main>
  );
}
