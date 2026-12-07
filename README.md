# CRC1459 — final presentation for GitHub Pages

Source: `CRC1459_PhotonSlides_V16(1).zip`, SHA-256 `99286be4ee6015f242f726ec1fc7eb681b4c9306b13f32f591c870d89fbfe3d6`.

This package contains all 18 slides and six interactive experiments from the final source. It includes a presentation viewer with navigation/full-screen and excludes the editor, project backups, unused files and presenter notes. The original five numerical solver modules are unchanged. The solver API is replaced by a Web Worker running Pyodide 0.27.7 (Python/NumPy/SciPy/Pillow compiled for WebAssembly). The CDN provides the runtime on first use; calculation and data stay in the browser. The browser still downloads the solver source and images, so the public repository exposes them. No Python server is needed.

## Publish

1. Extract the archive into a new folder. Keep `.github` and `.nojekyll` (hidden files).
2. Create an empty public GitHub repository called `CRC1459`: https://github.com/new . Leave Add README, .gitignore and license unchecked.
3. Upload the extracted contents to the repository root, not the ZIP or an extra folder. GitHub Desktop is convenient: add the extracted folder as a local repository, create the repository in that folder if asked, commit all files, and publish it as public. Alternatively, in Terminal in the extracted folder, run `git init -b main`, `git add .`, `git commit -m "Publish final CRC1459 presentation"`, `git remote add origin https://github.com/YOUR-USERNAME/CRC1459.git`, `git push -u origin main`. Authenticate via GitHub Desktop or GitHub CLI if required. If the repository already exists, use a fresh name or clone it and replace the old site files; do not force-push.
4. Open repository Settings → Pages → Build and deployment → Source → GitHub Actions.
5. Open Actions → Validate and publish presentation → Run workflow → main → Run workflow. The validation must pass before deploy. After both jobs are green, Settings → Pages displays the actual website URL (normally https://YOUR-USERNAME.github.io/CRC1459/).
6. If validation fails, click the failed step for its error. The workflow uploads browser-validation screenshots/results when generated. Check that the CDN is reachable and the exact ZIP contents were committed.

## Local preview (optional)

In the extracted folder, run `python3 -m http.server 8000` and open http://localhost:8000/ . Internet access to the Pyodide CDN is needed. This is a static file server for local preview; public visitors do not need Python.

## Validation

All 15 original-vs-packaged native Python cases were independently executed and returned identical complete JSON responses (including encoded fields). All referenced images and numerical modules are byte-identical to the final input. All slide objects match except removed presenter notes. `.github/validation/native-results.json` records the results. JS syntax checks passed. CDN access and Chromium navigation were blocked in the conversion environment; real WebAssembly execution and screenshot validation have not yet been executed. The included GitHub Actions workflow runs the numerical comparison with tolerances, tests navigation and experiment controls (including modulation, view selector and Excite), and blocks deployment if these tests fail. First-load runtime and high-resolution calculations can be slow; retain your original offline presentation for a time-critical live talk.
