# Media service image (CPU). For NVIDIA GPU use an nvidia/cuda base and run with --gpus all.
# Not yet verified — see infra/docker-compose.yml header.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app app
RUN useradd -m media && mkdir -p /data/storage && chown media /data/storage
USER media
