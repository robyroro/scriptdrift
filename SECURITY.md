# Security policy

## Supported versions

Until the first stable release, only the newest published version receives security fixes.

## Reporting a vulnerability

Please do not open a public issue for a suspected vulnerability. Use [GitHub's private vulnerability reporting form](https://github.com/robyroro/scriptdrift/security/advisories/new).

`scriptdrift` treats Markdown and package manifests as untrusted input. Reports and reproductions must not include credentials, private registry tokens, or proprietary documentation.

The project deliberately parses commands without executing them. A change that introduces documentation command execution requires a separate security design and will not be accepted as an ordinary feature contribution.

## Automated protection

The repository uses GitHub secret scanning with push protection, CodeQL analysis for JavaScript/TypeScript and GitHub Actions, Dependabot vulnerability alerts and security updates, and weekly dependency-update checks. Changes to `main` must pass the required CI and security checks through a pull request.
