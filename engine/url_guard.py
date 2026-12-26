"""URL and file safety validation for the KomuzLab transcription engine."""
from __future__ import annotations

import ipaddress
import re
from urllib.parse import urlparse

MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MB
MAX_DURATION_SEC = 600  # 10 minutes
ALLOWED_AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac", ".webm"}


def validate_media_url(raw_url: str) -> str:
    """Validate that raw_url is a safe public http(s) URL."""
    if not isinstance(raw_url, str):
        raise ValueError("URL must be a string")
    url = raw_url.strip()
    if not url or len(url) > 2048:
        raise ValueError("URL is empty or too long")

    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("Only http and https links are supported")
    if not parsed.netloc or not parsed.hostname:
        raise ValueError("URL is missing a valid host")

    host = parsed.hostname.lower().strip("[]")
    if host in ("localhost", "localhost.localdomain") or host.endswith(".local"):
        raise ValueError("Local network URLs are not allowed")

    try:
        ip = ipaddress.ip_address(host)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise ValueError("Private or loopback IP addresses are not allowed")
    except ValueError as exc:
        if "not allowed" in str(exc):
            raise
        # Hostname is a domain name, not a literal IP.
        if not re.match(r"^[a-z0-9.-]+\.[a-z]{2,}$", host):
            raise ValueError("URL host does not look like a valid domain")

    return url
