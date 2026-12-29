# SubScout — Instant Video Transcript Search & Notes

SubScout turns long YouTube lectures and local subtitle files (`.srt` / `.vtt`) into an instant, searchable study workbench. Load a video, search any keyword with zero server latency, spot dense topic clusters on a visual heatmap, and export timestamped Markdown notes for Notion or Obsidian.

**Live Demo:** https://subscout.vercel.app *(replace with your actual Vercel URL after deploying)*  
**Repository:** https://github.com/SARTHAKx07/subscout

---

## Screenshots

| Landing Page | Live Search & Density Heatmap |
| :---: | :---: |
| ![SubScout Landing Page](docs/landing.png) | ![SubScout Search Workbench](docs/search-workbench.png) |

| Dark Mode (Sample Lecture) | Built-in Help Modal |
| :---: | :---: |
| ![SubScout Dark Mode](docs/dark-mode.png) | ![SubScout Help Modal](docs/help-modal.png) |

---

## Key Features

- **Zero-latency client-side search:** Indexes every transcript line in the browser for instant filtering and highlighted keyword matches.
- **Topic density heatmap:** 50-bin timeline bar highlights where a keyword appears most heavily so you can jump straight to key explanations.
- **Auto-generated Top Topics:** Unicode-aware keyword extraction (supports English and Devanagari/Hindi) turns frequent terms into one-click filter chips.
- **Hindi / non-English transcript support:** Backend automatically prefers native English captions and falls back to YouTube's built-in translation (`translate("en")`) when available.
- **Offline `.srt` / `.vtt` support:** Drag-and-drop local subtitle files (up to 3 MB) with no API keys or sign-up required.
- **Markdown note export:** Pin any matching transcript line to the notes drawer and copy or download clean timestamped `.md` notes.
- **Built-in accessibility & shortcuts:** Light/dark theme (persisted), `A-`/`A+` transcript font sizing, one-click URL paste, Help modal, and keyboard navigation (`/`, `↑`/`↓`, `Enter`, `Esc`).

---

## Tech Stack

- **Backend:** Python, FastAPI, `youtube-transcript-api`
- **Frontend:** Vanilla JavaScript, HTML5, CSS3 (no heavy frameworks)
- **Deployment:** Vercel (serverless FastAPI + static frontend)

---

## Project Structure

```text
subscout/
├── api/
│   ├── index.py          # FastAPI routes (/api/fetch, /api/parse) & static mount
│   └── parser.py         # YouTube caption fetching, translation fallback & .srt/.vtt parser
├── public/
│   ├── index.html        # 3-column workbench UI & Help modal
│   ├── styles.css        # Warm paper/ink theme, dark mode & responsive grid
│   └── app.js            # Client-side indexing, heatmap, shortcuts & Markdown export
├── docs/                 # README screenshots
├── requirements.txt
└── vercel.json

## Local Setup

1. **Clone the repository**
   ```bash
   git clone [https://github.com/SARTHAKx07/subscout.git](https://github.com/SARTHAKx07/subscout.git)
   cd subscout

```

2. **Create and activate a virtual environment**
```bash
python -m venv .venv

```


* **Windows (PowerShell):**
```powershell
.\.venv\Scripts\Activate.ps1

```


* **macOS / Linux:**
```bash
source .venv/bin/activate

```




3. **Install dependencies**
```bash
pip install -r requirements.txt

```


4. **Run the development server**
```bash
uvicorn api.index:app --reload

```


5. **Open in browser**
Go to `http://127.0.0.1:8000`. Click **Try Sample Lecture (Instant Demo)** to verify everything works, or paste a YouTube URL / drop an `.srt` or `.vtt` file.

```

```