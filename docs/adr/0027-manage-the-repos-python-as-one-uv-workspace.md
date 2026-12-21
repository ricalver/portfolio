# 0027. Manage the repo's Python as one uv workspace

- Status: accepted
- Date: 2026-12-21

## Context

The repo has Python in two places: the SIP test harness in `tests/sip` and the IVR's AGI steps in `apps/ivr`. Imports must work the same way in pytest, CI and the editor, and be obvious to someone who comes back to the code months later.

## Decision

- The root `pyproject.toml` is a **uv workspace** with `apps/ivr` and `tests/sip` as members. `uv sync` at the root creates one `.venv` and installs both members into it, editable, with the dev tools (pytest, Ruff, pdoc) from one `uv.lock`.
- Each member is a normal package with `__init__.py`, built with hatchling: `ivr_agi` (`apps/ivr/ivr_agi/`) and `sip_harness` (`tests/sip/sip_harness/`). Tests live in a `tests/` package beside the code and import absolutely, such as `from sip_harness.ivr_stack import sipp_run`.
- pytest and Ruff are configured once, in the root `pyproject.toml`. pytest uses `--import-mode=importlib`, pytest's recommendation for new projects. Nothing edits `sys.path`.
- `ivr_agi/tts.py` stays standard library only, so Asterisk can still run it as a standalone AGI script.

## Consequences

- One interpreter for the editor: `.venv` at the repo root.
- `pnpm py:lint`, `pnpm ivr:test` and CI run plain `uv run` commands from the root.
- A new Python app joins by adding its folder to `members`.
- Release version bumps cover both members' `pyproject.toml` and their entries in `uv.lock`.
