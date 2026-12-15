# 0001. Record architecture decisions

- Status: accepted
- Date: 2026-12-15

## Context

This repo is a portfolio piece read by hiring managers and reviewers. The reasons behind the design matter as much as the code, and decisions made early (hosting, deploy, the DMZ) shape everything after.

## Decision

Keep short Architecture Decision Records in `docs/adr/`, numbered in order, using `0000-template.md`. Any change to hosting, deploy, security boundaries or core tooling adds or supersedes an ADR in the same pull request.

## Consequences

- Reviewers can follow the reasoning without reading the history.
- Superseded ADRs stay in place and link forward, so the history is not lost.
