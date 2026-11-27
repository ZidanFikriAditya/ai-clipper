# ==========================================
# KlipStudio AI - Production Dockerfile
# ==========================================

# Stage 1: Build Frontend & Backend
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Copy package descriptors
COPY package*.json ./

# Install all dependencies for build
RUN npm install

# Copy source code and configs
COPY tsconfig.json vite.config.ts index.html ./
COPY src/ ./src/
COPY server/ ./server/

# Build client (/app/dist) and server (/app/dist-server)
RUN npm run build

# Stage 2: Production Runtime with FFmpeg & yt-dlp
FROM node:22-bookworm-slim AS runner

WORKDIR /app

# Install system dependencies: FFmpeg with libass & freetype, python3, opencv, curl, fonts, pillow
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    python3-pip \
    python3-pil \
    python3-opencv \
    opencv-data \
    curl \
    ca-certificates \
    fonts-dejavu-core \
    fonts-freefont-ttf \
    fontconfig \
    && rm -rf /var/lib/apt/lists/*

# Install Edge-TTS and PySceneDetect for Hybrid AI Highlight Detection
RUN pip install --no-cache-dir edge-tts scenedetect --break-system-packages

# Install standalone yt-dlp binary
RUN curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp

# Symlink system binaries into /app/bin so all code paths resolve cleanly
RUN mkdir -p /app/bin \
    && ln -s /usr/bin/ffmpeg /app/bin/ffmpeg \
    && ln -s /usr/bin/ffprobe /app/bin/ffprobe \
    && ln -s /usr/local/bin/yt-dlp /app/bin/yt-dlp

# Copy package descriptors and install only production dependencies
COPY package*.json ./
RUN npm install --omit=dev

# Copy compiled frontend and backend from builder stage
COPY --from=builder /app/dist/ ./dist/
COPY --from=builder /app/dist-server/ ./dist-server/

# Copy helper scripts and models (face detection, scene detection & retro hook card generator)
COPY server/services/face_detector.py ./server/services/face_detector.py
COPY server/services/scene_detector.py ./server/services/scene_detector.py
COPY server/services/hook_card_generator.py ./server/services/hook_card_generator.py

# Create persistent data directories
RUN mkdir -p /app/data/downloads /app/data/clips /app/data/subtitles /app/data/cards /app/data/tts /app/data/watermark

# Set environment
ENV NODE_ENV=production
ENV PORT=5001

# Expose Web Dashboard Port
EXPOSE 5001

# Start KlipStudio Server (Native Node.js, zero tsx required)
CMD ["node", "--dns-result-order=ipv4first", "dist-server/index.js"]
