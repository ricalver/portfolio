'use client';

/**
 * A test's own code, and the log of its call if it places one, as shown when it is opened on `/tests`. Loaded on demand,
 * because the code of every test and the highlighter are too much to send up front.
 *
 * @packageDocumentation
 */

import { Highlight } from 'prism-react-renderer';
import { useRunProgress } from '@/lib/test-runs/client';
import { isTelephony, type TestCase, type TestRun } from '@/lib/test-runs/model';

/** No colors of its own: globals.css colors the tokens, so they follow the site's theme. */
const theme = { plain: {}, styles: [] };

/**
 * The test's code at the commit the run tested, doc comment included, with syntax colors. Below it
 * for a test that calls the IVR, the SIP messages and the IVR's own log of that call.
 */
export default function TestCode({ test, run }: { test: TestCase; run: TestRun }) {
  const { data, error } = useRunProgress(run.id);
  const report = data?.run?.report;
  const code = report?.blocks[report.codeOf[test.id] ?? -1];
  if (!data && !error) return <p className="text-muted-foreground">Loading the code…</p>;
  if (!code) return <p>The code of this test is not available.</p>;
  const log = report?.logs?.[test.id];
  return (
    <>
      <Highlight code={code} language={isTelephony(test) ? 'python' : 'tsx'} theme={theme}>
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre
            className="test-code"
            tabIndex={0}
            role="region"
            aria-label={`Code of ${test.title}`}
          >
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
      {log ? (
        <>
          <h4 className="mt-4 mb-1.5">SIP and IVR log</h4>
          <pre className="test-code" tabIndex={0} role="region" aria-label={`Log of ${test.title}`}>
            <code translate="no">{log}</code>
          </pre>
        </>
      ) : null}
    </>
  );
}
