# URage NOW releases

Download the appropriate asset from [GitHub Releases](https://github.com/sysoutch/URageNow/releases).
Each release includes a SHA256SUMS file. On Linux, run `sha256sum -c SHA256SUMS --ignore-missing`
in the download directory to verify the files you have.

| Platform | Asset |
| --- | --- |
| Windows x64 | NSIS setup executable |
| Linux x64 | DEB for Debian/Ubuntu or RPM for Fedora |
| macOS Apple Silicon | macos-arm64 ZIP containing the app |
| macOS Intel | macos-x64 ZIP containing the app |
| Web | URage-NOW-web.tar.gz with the dashboard and Node server |

Desktop builds include Node and the native application broker. The workflow
doesn't use publisher certificates or Apple notarization. Operating systems
may warn about or block these builds. The separate tools catalogue and Android
companion repositories aren't included.

## Run the web package

Install Node.js 22 with npm. Extract the archive into a new writable folder,
then run these commands inside that folder.

```sh
npm ci --omit=dev
npm run runtime:start
```

Open **http://127.0.0.1:4782**. Keep the process running while using the dashboard.
The server serves the UI and API together. Static hosting such as GitHub Pages
cannot run the API. Set `DASHBOARD_DATA_DIR` to a persistent directory outside
the installation before starting if you want to reuse data across upgrades.
Keep the local bind address unless you have configured authenticated access.

## Build and publish

1. In Actions, select **URage NOW releases** and choose **Run workflow** to
   build the selected branch without publishing. Download the artifacts from
   that run and test installation on the target systems. Manual builds use
   the version in `src-tauri/tauri.conf.json`.
2. On the reviewed commit, create and push a new stable version tag. For
   example, use `git tag -a v1.2.3 -m "URage NOW 1.2.3"` followed by
   `git push origin v1.2.3`. The tag supplies the desktop bundle version.
3. The workflow builds the dashboard, installs the extracted web package,
   and checks that it serves HTML. Each desktop job builds on its native
   platform and checks the staged server with its bundled Node executable.
   These checks don't launch the desktop window or install the packages.
4. After every build passes, the publication job verifies all six assets,
   generates checksums and creates a GitHub Release with generated notes.
   Only this job requests write access. No personal access token is needed.

To reproduce web packaging locally, run `npm ci`, `npm run build:dashboard`
and `node scripts/package-web.mjs` in a clean Git checkout. The archive uses
the working copies of tracked files, including freshly generated CSS.
