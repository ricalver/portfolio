'use client';

/**
 * A test's own Playwright code, as shown when it is opened on `/tests`. Loaded on demand,
 * because the code of every test and the highlighter are too much to send up front.
 *
 * @packageDocumentation
 */

import { Highlight } from 'prism-react-renderer';
import type { TestCase } from '@/lib/test-runs/model';
import sources from '@/lib/test-runs/sample-sources.json';

const blockOf: Record<string, number | undefined> = sources.tests;

/** No colors of its own: globals.css colors the tokens, so they follow the site's theme. */
const theme = { plain: {}, styles: [] };

/** The test's code block from its spec file, doc comment included, with syntax colors. */
export default function TestCode({ test }: { test: TestCase }) {
  const code = sources.blocks[blockOf[test.id] ?? -1];
  if (!code) return <p>The code of this test is not available.</p>;
  return (
    <Highlight code={code} language="tsx" theme={theme}>
      {({ tokens, getLineProps, getTokenProps }) => (
        <pre className="test-code" tabIndex={0} role="region" aria-label={`Code of ${test.title}`}>
          <code translate="no">
            {tokens.map((line, row) => (
              <div key={row} {...getLineProps({ line })}>
                {line.map((token, index) => (
                  <span key={index} {...getTokenProps({ token })} />
                ))}
              </div>
            ))}
          </code>
        </pre>
      )}
    </Highlight>
  );
}
