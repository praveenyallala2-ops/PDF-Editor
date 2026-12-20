# PDF Studio

A browser-based PDF editor built with Node.js, Express, PDF.js, and pdf-lib. It supports page previews, text annotations and replacement, moving text, drawing, highlighting, whiteout, images and signatures, page rotation/insertion/deletion, undo/redo, and PDF export.

**Live demo:** [Open PDF Studio](https://pdf-studio-i0ng.onrender.com/)

## Screenshots

The workspace screenshot uses a generated sample PDF.

![PDF Studio home screen](docs/screenshots/editor-home.png)

![PDF Studio editing a sample PDF](docs/screenshots/editor-workspace.png)

## Requirements

- Node.js 18 or newer
- npm
- Internet access when opening the editor, because PDF.js and pdf-lib are currently loaded from public CDNs

## Install and run

In PowerShell, from the project directory:

```powershell
npm install
npm run dev
```

Open **http://localhost:3000** on the computer running the server. For a regular start without nodemon:

```powershell
npm start
```

## Open PDF Studio on a phone

The phone and computer must be connected to the same local network. The network does not need an internet connection to route between devices, but **this version still needs internet access to download its PDF.js and pdf-lib scripts**.

1. Start PDF Studio on the computer with `npm start`.
2. Find the computer's local IPv4 address by running `ipconfig` in PowerShell and checking the active Wi-Fi adapter's **IPv4 Address**.
3. On the phone, open `http://<computer-ip>:3000`, replacing `<computer-ip>` with that address (for example, `http://192.168.1.5:3000`).
4. If the page does not load, allow Node.js or TCP port 3000 through Windows Firewall on the private network, and verify that the Wi-Fi network does not block connections between devices.

`localhost` on the phone refers to the phone itself, not the computer. Do not expose this development server directly to the public internet.

## Fully offline use

Fully offline operation is **not supported yet**. The browser scripts are fetched from CDNs, so the editor cannot load those dependencies without internet. Bundling PDF.js and pdf-lib with the application is required before the editor can be used without internet. Access from a phone also requires a local network or hotspot to connect the phone to the computer.

## Deploy on Render

The repository includes a Render Blueprint in `render.yaml`.
The live app is available at [pdf-studio-i0ng.onrender.com](https://pdf-studio-i0ng.onrender.com/).

1. Sign in to [Render](https://render.com/) and connect your GitHub account if prompted.
2. Choose **New + → Blueprint**, select `praveenyallala2-ops/PDF-Editor`, and deploy the `main` branch.
3. Render reads `render.yaml`, installs dependencies, starts the Express server, and checks `/health`. After deployment, open the service URL shown in the Render dashboard.

The Blueprint uses Render's free web-service plan. Its filesystem is temporary: uploaded originals may be removed when the service restarts or redeploys. The app does not currently use persistent object storage, so do not treat it as permanent or private document storage.

## Folder structure
```text
pdf-studio/
├── public/
│   ├── index.html
│   ├── css/editor.css
│   └── js/
├── src/
│   ├── config/multer.js
│   ├── controllers/pdfController.js
│   ├── middleware/errorHandler.js
│   ├── routes/pdfRoutes.js
│   ├── services/pdfService.js
│   ├── utils/fileValidator.js
│   └── server.js
├── uploads/
├── downloads/
├── tests/server.test.js
├── package.json
└── README.md
```

## API endpoints
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Server health check |
| POST | `/api/pdf/upload` | Upload and validate a PDF (`pdf` form field) |
| GET | `/api/pdf/:id/info` | Get page count and title |
| GET | `/api/pdf/:id/download` | Download uploaded original |
| POST | `/api/pdf/export` | Validate and download edited PDF (`pdf` and optional `filename` fields) |

## DSA concepts used
- **Stack:** annotation undo/redo history.
- **Hash map:** page number to annotation list mapping (`Map`).
- **Queue:** reusable FIFO job queue for future asynchronous operations.
- **Binary search:** lookup in a sorted page index.
- **Merge sort:** reusable sorting implementation for search results or page metadata.

These are selected because they fit the editor. A production PDF editor should not force unrelated algorithms into its core workflow.

## Editing limitations

PDF.js renders pages and extracts selectable text metadata; pdf-lib copies pages and draws annotations and replacements over the original content. Replacing text covers the original visually rather than editing its embedded text stream. Font matching uses available standard fonts, so arbitrary embedded fonts may not match exactly. Whiteout is not secure redaction and must not be used to remove confidential information. A drawn signature is an image, not a certificate-backed digital signature. Page operations cannot be undone.

## Security notes before deployment
- This demo has a 25 MB upload limit and checks the PDF file signature.
- Add authentication, per-user ownership checks, malware scanning, CSRF protection where applicable, storage quotas, and scheduled cleanup before public deployment.
- Keep `uploads/` and `downloads/` outside public static hosting.
- Use HTTPS and restrict CORS to your actual frontend origin.
- Do not treat a drawn signature as a legally verified digital signature.

## Tests
```bash
npm test
```
