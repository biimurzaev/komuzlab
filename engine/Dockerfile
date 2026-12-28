FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HANDSPLIT_SRC=/app/handsplit_src \
    TORCH_HOME=/cache/torch \
    HF_HOME=/cache/hf \
    XDG_CACHE_HOME=/cache/xdg \
    NUMBA_CACHE_DIR=/tmp/numba

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libsndfile1 \
    git \
    curl \
    unzip \
    && rm -rf /var/lib/apt/lists/* \
    && curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh

WORKDIR /app

RUN pip install --no-cache-dir --extra-index-url https://download.pytorch.org/whl/cpu \
    torch torchaudio

COPY engine/requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir "numpy>=1.26.0,<2.0" -r /app/requirements.txt \
    "pretty_midi>=0.2.10" "mido>=1.3.0" "lxml>=5.0.0" "soundfile>=0.12.0" "yt-dlp>=2024.10.0" \
    && pip install --no-cache-dir --no-deps "basic-pitch>=0.4.0"

COPY engine /app/engine

EXPOSE 8765

CMD ["uvicorn", "engine.server:app", "--host", "0.0.0.0", "--port", "8765"]
