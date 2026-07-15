# Contributing

Thanks for helping improve `scriptdrift`.

## Before opening a change

For scanner bugs, include the smallest Markdown block and package layout needed to reproduce the behavior. For new package-manager syntax, open an issue first so false-positive risks and working-directory semantics can be agreed on.

Never use documentation examples from an untrusted repository as executable test commands. Tests should write fixtures to temporary directories and invoke only `scriptdrift` itself.

## Local workflow

```sh
npm install
npm test
npm run check
npm run scriptdrift
```

A change is ready when TypeScript builds cleanly, all tests pass on supported Node.js versions, the project self-scan is clean, and user-visible behavior is documented.

## Pull requests

- Keep each pull request focused on one behavior.
- Add a regression test for bug fixes.
- Do not add runtime dependencies without explaining the security and maintenance tradeoff.
- Update `CHANGELOG.md` for user-visible changes.
- Do not make the scanner execute Markdown commands.
