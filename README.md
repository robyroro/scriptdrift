# scriptdrift

`scriptdrift` detects stale package-manager commands in Markdown before readers discover them the hard way.

It compares commands such as `npm run build` with the applicable `package.json`, follows literal directory changes through monorepos, and checks whether documentation uses the project's detected package manager. It never executes documentation commands and has no runtime dependencies.

```text
$ scriptdrift
scriptdrift: documentation drift detected
Expected package manager: npm
Scanned: 3 documents, 5 shell blocks, 8 commands

Missing package scripts:
  docs/setup.md:24:9  Script dev is not defined in packages/api/package.json.

Package-manager mismatches:
  README.md:41:10  Documented command uses yarn; this project uses npm.

2 findings found. Failing on: missing-script, wrong-manager.
```

## Install

The package is not published yet. To try it from a local checkout:

```sh
npm install
npm run build
npm link
scriptdrift
```

After the first npm release:

```sh
npm install --save-dev scriptdrift
npx scriptdrift
```

Node.js 20 or newer is required.

## What it checks

`scriptdrift` scans fenced `sh`, `bash`, `shell`, `zsh`, `console`, `shell-session`, PowerShell, and CMD blocks in Markdown.

Recognized commands include:

```text
npm run build
npm test
pnpm run test
pnpm lint
yarn run typecheck
yarn dev
bun run start
```

Package-manager built-ins such as `npm install`, `pnpm add`, and `yarn set` are ignored because they are not `package.json` scripts.

Within each shell block, literal directory changes affect subsequent commands:

```text
cd packages/api && npm run dev
cd ../web
npm run build
```

The scanner looks for the nearest `package.json` from the documented working directory up to the project root. A missing directory, missing manifest, missing script, or package-manager mismatch produces a source-located finding.

## Package-manager detection

Detection uses `packageManager` in the root `package.json` first. Without that field, exactly one recognized lockfile family must exist: `package-lock.json`/`npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock`, or `bun.lock`/`bun.lockb`.

If multiple lockfile families exist, manager-mismatch checks are disabled. You can provide an explicit value with `--package-manager` or configuration.

## Usage

```sh
npm run scriptdrift
scriptdrift --format json
scriptdrift --format sarif > scriptdrift.sarif
scriptdrift --include "docs/**/*.md" --exclude "docs/archive/**"
scriptdrift --ignore-script "example:*"
scriptdrift --package-manager pnpm
```

Exit code `0` means no configured failures, `1` means drift was found, and `2` means the command or configuration could not be read.

## Configuration

Create `.scriptdrift.json` in the project root:

```json
{
  "include": ["README.md", "docs/**/*.md"],
  "exclude": ["docs/archive/**", "**/generated/**"],
  "ignoreScripts": ["example:*"],
  "packageManager": "pnpm",
  "failOn": ["missing-script", "wrong-manager"],
  "shellLanguages": ["sh", "bash", "console", "powershell"]
}
```

`failOn` controls the exit code, not which findings are displayed. Accepted values are `missing-script`, `wrong-manager`, `missing-directory`, and `missing-manifest`.

Common dependency, build, and generated directories are skipped automatically.

## CI

```yaml
- name: Check documented commands
  run: npx scriptdrift
```

SARIF output can be uploaded to GitHub code scanning or consumed by another SARIF 2.1.0-compatible service.

## Limits

- Commands are parsed statically and are never executed.
- Dynamic directories such as `$WORKSPACE`, `%TEMP%`, and `~` are skipped.
- Workspace-selection flags such as `npm --workspace` and `pnpm --filter` are not interpreted yet.
- Only fenced blocks with configured shell-language tags are scanned; inline code is ignored.
- The scanner validates script names, not the shell command stored in each script.

## Development

```sh
npm install
npm test
npm run check
npm run scriptdrift
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the project workflow and safe extension points.

## License

MIT
