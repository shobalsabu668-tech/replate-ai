# REPLATE AI — Predict AI service
# Build:  docker build -t replate-ml-api services/ml-api
# Run:    docker run -p 8000:8000 -e ML_API_KEY=... replate-ml-api
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /srv

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY app ./app

# Run as an unprivileged user. MODEL_DIR is a cache of trained models; it may be
# ephemeral (models are retrained on demand) or mounted on a persistent disk.
RUN useradd --create-home --uid 10001 replate \
    && mkdir -p /data/models \
    && chown replate:replate /data/models
USER replate

ENV MODEL_DIR=/data/models \
    ENVIRONMENT=production \
    PORT=8000

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\", \"8000\")}/health', timeout=4)"

CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT}"]
