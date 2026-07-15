# Changelog

This project follows [Semantic Versioning](https://semver.org/).

## 0.1.1 - 2026-07-15

### Security

- Replaced untrusted glob regular-expression construction with a bounded deterministic matcher.
- Replaced shell command splitting and directory parsing expressions with linear parsers.
- Added adversarial-length regression coverage for glob and shell inputs.

### Changed

- Grouped routine dependency updates and reserved major upgrades for manual review.

## 0.1.0 - 2026-07-15

### Added

- Static Markdown scanning for npm, pnpm, Yarn, and Bun script commands.
- Sequential working-directory tracking within fenced shell blocks.
- Monorepo-aware nearest-manifest resolution.
- Package-manager detection from `packageManager` and lockfiles.
- Missing script, wrong manager, missing directory, and missing manifest findings.
- Text, JSON, and SARIF 2.1.0 reports with CI-friendly exit codes.
- JSON configuration with include, exclude, ignore, and failure controls.
