---
name: release-changelog
description: >-
  Mandatory release workflow for Staggi. Whenever the user asks to create,
  bump, or publish a release (e.g., "gerar release", "nova release", "bump
  version", "publish vX.Y.Z"), ALWAYS update CHANGELOG.md from git history before
  bumping version files, tagging, and pushing.
---

# Release & Changelog Workflow

Follow these steps **every time** a release is requested for `app_desktop` (or `mcp` / `landing_page`):

1. **Inspect Git History Since Last Tag**
   - Run `git log <last-tag>..HEAD --oneline` to collect all real changes since the previous release.
   - Never invent or copy stale changelog entries.

2. **Update `CHANGELOG.md` First**
   - Prepend a new version section at the top of `CHANGELOG.md` (following Keep a Changelog format: `## [X.Y.Z] - YYYY-MM-DD`) right below the header separator `---`.
   - Group changes into clear English sections (`### Added`, `### Changed & Improved`, `### Fixed`) matching only observed commits/features.

3. **Bump Version Consistently**
   - For `app_desktop`, update `"version"` / `version` in:
     - `package.json`
     - `src-tauri/tauri.conf.json`
     - `src-tauri/Cargo.toml`

4. **Commit, Tag, and Push**
   - Stage `CHANGELOG.md` and the version files together:
     `git commit -m "chore(release): bump version to X.Y.Z and update CHANGELOG.md"`
   - Create/update annotated tag `vX.Y.Z`:
     `git tag -fa vX.Y.Z -m "Release vX.Y.Z"`
   - Push the branch and tag to `origin`:
     `git push origin <branch> vX.Y.Z` (use `--force` on the tag only if replacing an existing tag).
