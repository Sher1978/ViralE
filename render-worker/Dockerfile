FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

# Install FFmpeg, Chromium, and Cyrillic/Latin fonts
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    chromium \
    ca-certificates \
    fonts-noto \
    fonts-noto-core \
    fonts-dejavu-core \
    fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

ENV CHROMIUM_PATH=/usr/bin/chromium
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY tsconfig.json ./
COPY src ./src
RUN npm install -D typescript @types/node && npx tsc && npm prune --omit=dev

# Non-root worker user
RUN useradd -m -u 1001 worker && chown -R worker:worker /app
USER worker

CMD ["node", "dist/index.js"]
