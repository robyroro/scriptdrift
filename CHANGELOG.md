# Changelog

This project follows [Semantic Versioning](https://semver.org/).

## 0.1.0 - 2026-07-15

### Added

- Static Markdown scanning for npm, pnpm, Yarn, and Bun script commands.
- Sequential working-directory tracking within fenced shell blocks.
- Monorepo-aware nearest-manifest resolution.
- Package-manager detection from `packageManager` and lockfiles.
- Missing script, wrong manager, missing directory, and missing manifest findings.
- Text, JSON, and SARIF 2.1.0 reports with CI-friendly exit codes.
- JSON configuration with include, exclude, ignore, and failure controls.
