/**
 * The SIP call ladder in the home page hero.
 *
 * @packageDocumentation
 */

/** One arrow on the ladder. */
export interface Message {
  /** Method or status line, such as `INVITE` or `180 Ringing`. */
  label: string;
  /** Which side sends it. */
  from: 'caller' | 'ivr';
  /** Requests and final responses are solid; provisional (1xx) responses are dashed. */
  kind: 'request' | 'provisional' | 'final';
}

/** The messages of one complete call, in order, from INVITE to the 200 OK for BYE. */
export const callMessages: readonly Message[] = [
  { label: 'INVITE', from: 'caller', kind: 'request' },
  { label: '100 Trying', from: 'ivr', kind: 'provisional' },
  { label: '180 Ringing', from: 'ivr', kind: 'provisional' },
  { label: '200 OK', from: 'ivr', kind: 'final' },
  { label: 'ACK', from: 'caller', kind: 'request' },
  { label: 'BYE', from: 'caller', kind: 'request' },
  { label: '200 OK', from: 'ivr', kind: 'final' },
];

const left = 64;
const right = 316;
const firstY = 92;
const step = 40;
const mediaAfter = 4; // RTP audio flows after ACK, before BYE

/** Vertical position of message `index`, leaving room for the audio band after ACK. */
function yFor(index: number) {
  return firstY + index * step + (index > mediaAfter ? 40 : 0);
}

/**
 * The hero picture: a SIP call ladder between a caller and an IVR, with a pass mark beside
 * each message. Screen readers get the whole call as one image description.
 */
export function CallFlow() {
  const bottom = yFor(callMessages.length - 1) + 36;
  return (
    <figure className="call-flow">
      <svg
        viewBox={`0 0 400 ${bottom + 8}`}
        role="img"
        aria-labelledby="call-flow-title call-flow-desc"
      >
        <title id="call-flow-title">A SIP call between a caller and an IVR</title>
        <desc id="call-flow-desc">
          The caller sends INVITE. The IVR answers 100 Trying, 180 Ringing, then 200 OK. The caller
          sends ACK, audio flows both ways, then the caller sends BYE and the IVR answers 200 OK.
          Every message is marked as checked.
        </desc>

        <g className="cf-party" aria-hidden="true">
          <text x={left} y="28" textAnchor="middle">
            Caller
          </text>
          <text x={right} y="28" textAnchor="middle">
            IVR
          </text>
          <line className="cf-lifeline" x1={left} y1="44" x2={left} y2={bottom} />
          <line className="cf-lifeline" x1={right} y1="44" x2={right} y2={bottom} />
        </g>

        <g className="cf-media" aria-hidden="true">
          <rect
            x={left + 8}
            y={yFor(mediaAfter) + 16}
            width={right - left - 16}
            height="28"
            rx="4"
          />
          <text x={(left + right) / 2} y={yFor(mediaAfter) + 34} textAnchor="middle">
            RTP audio, both ways
          </text>
        </g>

        {callMessages.map((message, index) => {
          const y = yFor(index);
          const x1 = message.from === 'caller' ? left : right;
          const x2 = message.from === 'caller' ? right : left;
          const head = message.from === 'caller' ? -1 : 1;
          return (
            <g
              key={`${message.label}-${index}`}
              className={`cf-msg cf-${message.kind}`}
              style={{ ['--i' as string]: index }}
              aria-hidden="true"
            >
              <text className="cf-label" x={(left + right) / 2} y={y - 8} textAnchor="middle">
                {message.label}
              </text>
              <line x1={x1} y1={y} x2={x2 + head * 2} y2={y} />
              <path className="cf-head" d={`M${x2} ${y} l${head * 9} -5 v10 z`} />
              <path className="cf-pass" d={`M${right + 30} ${y - 1} l4 4 l8 -9`} />
            </g>
          );
        })}
      </svg>
      <figcaption>
        Every interaction gets a test. Each checkmark is one, from SIP call control to internal CDN
        services and APIs.
      </figcaption>
    </figure>
  );
}
