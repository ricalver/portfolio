/**
 * The local IVR stack, as the browser call tests see it: Asterisk's log of what the IVR did, and
 * Piper's voice for the caller. Both go through `docker compose exec`, so nothing on the stack's
 * private networks has to be opened to the tests.
 *
 * @packageDocumentation
 */

import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const repo = fileURLToPath(new URL('../../..', import.meta.url));

/** Where Asterisk writes the IVR's notices (`IVR_NOTICE_LOG` in `compose.test.yaml`). */
const noticeLog = '/var/log/ivr/notices.log';

/**
 * Says its argument with the IVR's own Piper and writes the WAV file to stdout. Piper normally
 * varies its voice at random, and now and then a word is too unclear for Vosk, so both sources of
 * variation are off, as in `say()` in `tests/telephony/telephony_harness/speech.py`.
 */
const sayScript = `
import json, sys, urllib.request
from ivr_agi import tts
body = {"text": sys.argv[1], "noise_scale": 0, "noise_w_scale": 0}
request = urllib.request.Request(
    f"{tts.PIPER_URL}/synthesize",
    data=json.dumps(body).encode(),
    headers={"Content-Type": "application/json"},
)
with urllib.request.urlopen(request, timeout=15) as response:
    sys.stdout.buffer.write(response.read())
`;

/** Runs a command in the running Asterisk container and returns its output. */
async function inAsterisk(...command: string[]): Promise<Buffer> {
  const files = ['-f', 'compose.yaml', '-f', 'compose.test.yaml'];
  // The scripts' folder, where Python finds the ivr_agi package.
  const folder = ['--workdir', '/usr/share/asterisk/agi-bin'];
  const { stdout } = await run(
    'docker',
    ['compose', ...files, 'exec', '--no-tty', ...folder, 'asterisk', ...command],
    { cwd: repo, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 },
  );
  return stdout;
}

/**
 * Speaks a phrase with Piper, the voice the IVR itself uses, so no recorded voice is needed. The
 * same text always gives the same audio.
 *
 * @param text - What the caller says.
 * @returns A WAV file.
 */
export function speak(text: string): Promise<Buffer> {
  return inAsterisk('python3', '-c', sayScript, text);
}

/** One thing the IVR did on a call, such as `event=choice digit=3 by=speech heard=echo_test`. */
export type IvrNotice = Readonly<Record<string, string>>;

/**
 * Reads the IVR's notices from Asterisk's log.
 *
 * @param log - The log's text.
 * @returns One record per `IVR ...` line, in order.
 */
export function parseNotices(log: string): IvrNotice[] {
  return [...log.matchAll(/: IVR (call=.*)$/gm)].map(([, fields = '']) =>
    Object.fromEntries(
      [...fields.matchAll(/(\w+)=(\S*)/g)].map(([, name = '', value = '']) => [name, value]),
    ),
  );
}

/**
 * The IVR's log of the test's own call. The browser can't tag its call (the SIP bridge refuses
 * headers it doesn't know), so it is the first call answered after the log started; the call
 * tests run one at a time.
 */
export class IvrLog {
  private constructor(private readonly alreadyLogged: number) {}

  /** Starts a log at the current moment. */
  static async start(): Promise<IvrLog> {
    return new IvrLog((await IvrLog.readAll()).length);
  }

  private static async readAll(): Promise<IvrNotice[]> {
    return parseNotices((await inAsterisk('cat', noticeLog)).toString('utf8'));
  }

  /** Lists every call answered since the log started. */
  async answers(): Promise<IvrNotice[]> {
    const since = (await IvrLog.readAll()).slice(this.alreadyLogged);
    return since.filter((notice) => notice.event === 'answer');
  }

  /**
   * Lists what the IVR did on the test's call.
   *
   * @param event - Only notices of this event, such as `menu`.
   */
  async notices(event: string): Promise<IvrNotice[]> {
    const [mine] = await this.answers();
    if (mine === undefined) return [];
    return (await IvrLog.readAll()).filter(
      (notice) => notice.call === mine.call && notice.event === event,
    );
  }
}
