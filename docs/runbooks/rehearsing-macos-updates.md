# Rehearsing macOS updates

Before publishing a macOS release, test in-place update from an older build to
the exact candidate from the protected release workflow. Run once on Apple
silicon and once on Intel with native Node 22, Xcode Command Line Tools, and a
disposable macOS user or VM. Quit other copies of Threat Forge first. The
rehearsal uses the same app identifier as production, so don't use a profile
with real workspace data.

## Prepare the baseline

Choose a genuinely lower version with the updater UI and the **same public
key** as the candidate. For the first release with updates, build v0.3.0 from
source with the production public key; the published v0.3.0 binary lacks that
key. For subsequent candidates use the previous version's source. Copy the
rehearsal overlay from the candidate branch into the older checkout and
confirm its base `src-tauri/tauri.conf.json` has the production public key
and `requireSignedVersion: true`.

```bash
npm ci
npm run tauri -- build --config src-tauri/tauri.updater-rehearsal.conf.json --bundles app -- --frozen
```

The baseline is a local test build, not a distribution artifact. It needs no
Production signing secrets. The overlay switches only this build to the
script's loopback HTTP feed; never use it for a release. Use the native
`src-tauri/target/release/bundle/macos/Threat Forge.app` from this build.

## Run the rehearsal

Download `latest.json` and the original signed `.app.tar.gz` for the Mac's
architecture. For a nonpublishing CI rehearsal, use the `macos-updater-feed`
and `release-<target>` Actions artifacts. For an ordinary release, download
the draft's assets with authorized GitHub access. Keep the original archive
and manifest unchanged. The manifest contains the signature; no `.sig` file,
private updater key, Apple credential, or Azure credential is needed on the
test machine. GitHub access is only needed to retrieve unpublished artifacts.

```bash
node scripts/rehearse-macos-updater.mjs /path/to/old/Threat\ Forge.app \
  /path/to/latest.json /path/to/archives
```

The script copies the baseline to a disposable install directory and serves a
loopback manifest whose archive URL points to the local file without changing
its signature. Use the app's **Settings → Check Now** and **Install Now** when
prompted. On the first pass the server appends a byte, keeping the original
signature: the UI must report signature verification failure, not a network
or filesystem error. The script checks a download completed and the installed
version did not change. On retry it serves the original bytes, checks the
installed version, verifies the updated app's code signature and stapled
ticket, then relaunches it. Confirm the displayed version and open a saved
test `.thf` as prompted. Keep the transcript and the candidate workflow URL.

After owner validation, publish the draft as the latest release and verify
the repository's `releases/latest/download/latest.json` and its two download
URLs. The loopback test does not validate public hosting.
