# Architecture decisions

Why the system is built the way it is, grouped by topic. Every record here is accepted and describes the current decision only. Earlier versions, rejected options and dates are in the git history.

Code, docs and commits cite a decision by number, such as "ADR 0031". Find its file here:

| File                                     | Decisions                                                                                                                                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [hosting.md](hosting.md)                 | 0002 hosts, 0003 deploys, 0006 domain and DNS, 0013 CloudFormation, 0014 Cloudflare proxy, 0015 pinned files, 0034 origin pulls, 0039 HTTP/1.1, 0046 host updates |
| [website.md](website.md)                 | 0009 profile photo, 0010 color pickers and sharing, 0012 CI badge, 0021 shadcn/ui, 0033 security headers                                                          |
| [email.md](email.md)                     | 0011 contact endpoint, 0018 sending through SES, 0019 broken-link reports, 0032 per-visitor limit, 0045 mail-only role                                            |
| [voice-network.md](voice-network.md)     | 0004 DMZ, 0029 SIP bridge and call tokens, 0031 TURN relay, 0041 voice settings, 0042 bridge copy, 0043 app-leg summary, 0044 callback                            |
| [ivr-and-phone.md](ivr-and-phone.md)     | 0024 JsSIP, 0025 modular phone, 0026 Asterisk and Piper, 0028 test recordings, 0035 Vosk, 0037 call emails                                                        |
| [testing-and-ci.md](testing-and-ci.md)   | 0007 Playwright image, 0008 TSDoc, 0016 CI path filter, 0017 CI tiers, 0022 visitor test runs, 0040 tests folder, 0043 CodeQL, 0047 secrets and logs              |
| [telephony-tests.md](telephony-tests.md) | 0005 SIPp and pytest, 0027 uv workspace, 0030 DTMF and reference recordings, 0036 browser calls                                                                   |
| [agent-tooling.md](agent-tooling.md)     | 0020 BugHunter, 0023 context-mode, 0038 Playwright CLI                                                                                                            |

## 0001 Adding or changing a decision

A change to hosting, deploy, security boundaries or core tooling updates these records in the same pull request.

- **New decision:** add a section to the file that fits, headed `## NNNN Short name` with the next free number (0048), and list it above. Start a new file only for a new topic.
- **Changed decision:** edit its section so that it describes what is true now. Numbers are never reused.
- **Keep it short:** what was decided, why, and what would surprise someone changing it. List only the accepted option. Leave out steps, settings and file paths that the code or another doc already shows.
