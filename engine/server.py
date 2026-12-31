"""Localhost FastAPI server for KomuzLab (powered by HandSplit Studio 6-Model Arena)."""
from __future__ import annotations

import json
import re
import tempfile
import traceback
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from engine.pipeline import (
    ARENA_MODELS,
    _handsplit_root,
    fetch_audio_from_url,
    normalize_to_wav,
    score_data_json_to_komuz_bundle,
    transcribe_song,
)
from engine.url_guard import ALLOWED_AUDIO_EXTS, MAX_UPLOAD_BYTES, validate_media_url

_UUID_RE = re.compile(r"^[0-9a-f]{32}$")
ENGINE_VERSION = "2.1.0"

app = FastAPI(title="KomuzLab Transcription Engine (HandSplit Studio)", version=ENGINE_VERSION)

_ALLOWED_ORIGINS = [
    "null",
    "http://127.0.0.1:5173",
    "http://localhost:5173",
    "https://biimurzaev.github.io",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_ALLOWED_ORIGINS,
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
    allow_private_network=True,
)


@app.middleware("http")
async def private_network_access_header(request: Request, call_next):
    response = await call_next(request)
    origin = request.headers.get("origin", "")
    wants_pna = request.headers.get("access-control-request-private-network", "").lower() == "true"
    if wants_pna or origin == "https://biimurzaev.github.io":
        response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response


class UrlRequest(BaseModel):
    url: str
    model: str = "nocturne"
    max_sec: int | None = 35
    split_layout: str = "3_way"
    lh_style: str = "balanced"
    custom_lyrics: str = ""


@app.get("/")
def root() -> dict:
    return {"ok": True, "service": "KomuzLab Transcription Engine", "version": ENGINE_VERSION}


@app.get("/health")
def health() -> dict:
    return {"ok": True, "version": ENGINE_VERSION, "models": list(ARENA_MODELS)}


@app.get("/library/handsplit")
def list_handsplit_library() -> list[dict]:
    """List completed HandSplit Studio jobs available for instant 1-click import."""
    jobs_dir = _handsplit_root() / "jobs"
    if not jobs_dir.exists():
        return []
    items: list[dict] = []
    for meta_path in jobs_dir.glob("*/meta.json"):
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
        except Exception:
            continue
        jid = str(meta.get("job_id", ""))
        if not _UUID_RE.match(jid) or meta.get("status") != "done":
            continue
        if not (meta_path.parent / "score_data.json").exists():
            continue
        items.append(
            {
                "job_id": jid,
                "title": str(meta.get("title", "Untitled")),
                "mode": str(meta.get("mode", "")),
                "model_codename": str(meta.get("model_codename") or meta.get("mode", "").upper()),
                "split_layout": str(meta.get("split_layout", "2_hand")),
                "key": str(meta.get("key", "")),
                "bpm": int(meta.get("bpm", 0) or 0),
                "created_at": str(meta.get("created_at", "")),
            }
        )
    items.sort(key=lambda x: (x["created_at"], x["title"]), reverse=True)
    return items


@app.get("/library/handsplit/{job_id}")
def import_handsplit_job(job_id: str) -> dict:
    """Import an already-transcribed HandSplit Studio job instantly as a KomuzLab bundle."""
    if not _UUID_RE.match(job_id):
        raise HTTPException(status_code=400, detail="Invalid job ID.")
    jobs_dir = (_handsplit_root() / "jobs").resolve()
    sd_path = (jobs_dir / job_id / "score_data.json").resolve()
    if not str(sd_path).startswith(str(jobs_dir)) or not sd_path.exists():
        raise HTTPException(status_code=404, detail="HandSplit job not found.")
    data = json.loads(sd_path.read_text(encoding="utf-8"))
    return score_data_json_to_komuz_bundle(data)


@app.post("/transcribe/url")
def transcribe_url(req: UrlRequest) -> dict:
    try:
        clean_url = validate_media_url(req.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    with tempfile.TemporaryDirectory(prefix="komuz_url_") as tmp:
        workdir = Path(tmp)
        try:
            wav_path, title = fetch_audio_from_url(clean_url, workdir)
            max_sec = req.max_sec if (req.max_sec and req.max_sec > 0) else None
            return transcribe_song(
                wav_path,
                title,
                workdir,
                max_sec=max_sec,
                model=req.model,
                split_layout=req.split_layout,
                lh_style=req.lh_style,
                custom_lyrics=req.custom_lyrics,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            traceback.print_exc()
            raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/transcribe/file")
async def transcribe_file(
    file: UploadFile = File(...),
    model: str = Form("nocturne"),
    max_sec: int = Form(35),
    split_layout: str = Form("3_way"),
    lh_style: str = Form("balanced"),
    custom_lyrics: str = Form(""),
) -> dict:
    filename = Path(file.filename or "upload.wav").name
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_AUDIO_EXTS:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {ext}")

    data = await file.read()
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="File exceeds 50 MB limit")

    with tempfile.TemporaryDirectory(prefix="komuz_file_") as tmp:
        workdir = Path(tmp)
        raw_path = workdir / f"upload{ext}"
        raw_path.write_bytes(data)
        try:
            wav_path = normalize_to_wav(raw_path, workdir)
            title = Path(filename).stem or "Uploaded song"
            eff_max = max_sec if max_sec > 0 else None
            return transcribe_song(
                wav_path,
                title,
                workdir,
                max_sec=eff_max,
                model=model,
                split_layout=split_layout,
                lh_style=lh_style,
                custom_lyrics=custom_lyrics,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            traceback.print_exc()
            raise HTTPException(status_code=500, detail=str(exc)) from exc
