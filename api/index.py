from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from api.parser import fetch_youtube_transcript, parse_subtitles

MAX_UPLOAD_BYTES = 3 * 1024 * 1024  # 3 MB cap (Vercel Hobby limit is 4.5 MB)
ALLOWED_EXTENSIONS = (".srt", ".vtt", ".txt")

app = FastAPI(title="SubScout API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)


class YouTubeRequest(BaseModel):
    url: str
    lang: str = "en"


@app.get("/api/health")
def health():
    return {"status": "ok", "service": "SubScout"}


@app.post("/api/fetch")
def fetch_transcript(payload: YouTubeRequest):
    if not payload.url or not payload.url.strip():
        raise HTTPException(status_code=400, detail="Please paste a valid YouTube URL or video ID.")
    try:
        return fetch_youtube_transcript(payload.url, lang=payload.lang)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/parse")
async def parse_uploaded_file(file: UploadFile = File(...)):
    filename = (file.filename or "subtitle.srt").lower()
    if not filename.endswith(ALLOWED_EXTENSIONS):
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Upload a .srt or .vtt subtitle file.",
        )

    raw = await file.read()
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail="File exceeds the 3 MB upload limit. Please use a smaller subtitle file.",
        )

    try:
        decoded = raw.decode("utf-8", errors="replace")
        segments = parse_subtitles(decoded)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    total_duration = round(segments[-1]["start"] + segments[-1]["duration"], 2) if segments else 0.0
    return {
        "source": "file",
        "video_id": None,
        "title": file.filename or "Uploaded Subtitles",
        "duration": total_duration,
        "word_count": sum(len(s["text"].split()) for s in segments),
        "segments": segments,
    }
from fastapi.staticfiles import StaticFiles
from pathlib import Path

public_dir = Path(__file__).resolve().parent.parent / "public"
if public_dir.exists():
    app.mount("/", StaticFiles(directory=str(public_dir), html=True), name="static")
