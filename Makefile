# Convenience wrapper for macOS, Linux and CI. On Windows, use the pnpm scripts directly.
.PHONY: install dev lint typecheck test build check py-lint py-test

install:
	pnpm install

dev:
	pnpm dev

lint:
	pnpm lint

typecheck:
	pnpm typecheck

test:
	pnpm test

build:
	pnpm build

py-lint:
	pnpm py:lint

py-test:
	uv run pytest

check: lint typecheck test build py-lint py-test
