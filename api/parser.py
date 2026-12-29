import re
from typing import List, Dict, Any
from youtube_transcript_api import YouTubeTranscriptApi
from youtube_transcript_api._errors import (
    TranscriptsDisabled,
    NoTranscriptFound,
    VideoUnavailable,
)

YOUTUBE_ID_PATTERNS = [
    r"(?:v=|\/v\/|youtu\.be\/|\/embed\/|\/shorts\/)([A-Za-z0-9_-]{11})",
    r"^([A-Za-z0-9_-]{11})$",
]

TIMESTAMP_LINE_RE = re.compile(
    r"(\d{1,2}:)?(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}:)?(\d{2}):(\d{2})[,.](\d{3})"
)


def extract_video_id(url_or_id: str) -> str:
    raw = url_or_id.strip()
    for pattern in YOUTUBE_ID_PATTERNS:
        match = re.search(pattern, raw)
        if match:
            return match.group(1)
    raise ValueError("Invalid YouTube URL or 11-character video ID.")


def _to_seconds(hours: str | None, minutes: str, seconds: str, ms: str) -> float:
    h = int(hours.rstrip(":")) if hours else 0
    return round(h * 3600 + int(minutes) * 60 + int(seconds) + int(ms) / 1000.0, 2)


def parse_subtitles(content: str) -> List[Dict[str, Any]]:
    """Parse .srt or .vtt content into uniform transcript segments."""
    text = content.replace("\r\n", "\n").replace("\r", "\n").lstrip("\ufeff")
    blocks = re.split(r"\n{2,}", text.strip())
    segments: List[Dict[str, Any]] = []

    for block in blocks:
        lines = [ln.strip() for ln in block.split("\n") if ln.strip()]
        if not lines:
            continue
        if lines[0].upper().startswith("WEBVTT") or lines[0].startswith("NOTE"):
            continue

        ts_index = -1
        ts_match = None
        for idx, line in enumerate(lines):
            m = TIMESTAMP_LINE_RE.search(line)
            if m:
                ts_index = idx
                ts_match = m
                break

        if ts_index == -1 or ts_match is None:
            continue

        start = _to_seconds(ts_match.group(1), ts_match.group(2), ts_match.group(3), ts_match.group(4))
        end = _to_seconds(ts_match.group(5), ts_match.group(6), ts_match.group(7), ts_match.group(8))
        duration = max(0.0, round(end - start, 2))

        spoken = " ".join(lines[ts_index + 1 :])
        spoken = re.sub(r"<[^>]+>", "", spoken).strip()
        if spoken:
            segments.append({"start": start, "duration": duration, "text": spoken})

    if not segments:
        raise ValueError("No valid subtitle timestamps found in the uploaded file.")
    return segments


def fetch_youtube_transcript(url_or_id: str, lang: str = "en") -> Dict[str, Any]:
    """Fetch YouTube captions using youtube-transcript-api 1.2.x, translating non-English tracks to English when possible."""
    video_id = extract_video_id(url_or_id)
    api = YouTubeTranscriptApi()

    try:
        transcript_list = api.list(video_id)
        try:
            # 1. Prefer native English captions
            track = transcript_list.find_transcript([lang, "en", "en-US", "en-GB"])
        except NoTranscriptFound:
            # 2. Fall back to Hindi or the first available track, and translate to English
            try:
                base = transcript_list.find_transcript(["hi"])
            except NoTranscriptFound:
                base = next(iter(transcript_list))
            track = base.translate("en") if getattr(base, "is_translatable", False) else base

        fetched = track.fetch()
    except (TranscriptsDisabled, VideoUnavailable) as exc:
        raise RuntimeError(f"Captions are unavailable for this video: {exc}") from exc
    except StopIteration as exc:
        raise RuntimeError(
            "No captions found for this video. Try uploading an .srt or .vtt file instead."
        ) from exc
    except Exception as exc:
        raise RuntimeError(
            "YouTube blocked or timed out the caption request. Try again locally or upload an .srt/.vtt file instead."
        ) from exc

    segments: List[Dict[str, Any]] = []
    for item in fetched:
        text = getattr(item, "text", None) or (item.get("text") if isinstance(item, dict) else "")
        start = getattr(item, "start", None) if hasattr(item, "start") else item.get("start", 0.0)
        duration = getattr(item, "duration", None) if hasattr(item, "duration") else item.get("duration", 0.0)
        clean = re.sub(r"\s+", " ", str(text)).strip()
        if clean:
            segments.append({
                "start": round(float(start), 2),
                "duration": round(float(duration), 2),
                "text": clean,
            })

    total_duration = round(segments[-1]["start"] + segments[-1]["duration"], 2) if segments else 0.0
    return {
        "source": "youtube",
        "video_id": video_id,
        "title": f"YouTube Video ({video_id})",
        "duration": total_duration,
        "word_count": sum(len(s["text"].split()) for s in segments),
        "segments": segments,
    }