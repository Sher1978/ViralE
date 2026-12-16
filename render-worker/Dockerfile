FROM node:22.23.5-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

# Install FFmpeg, Chromium + runtime libs, and Cyrillic/Latin fonts
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    chromium \
    ca-certificates \
    libgbm1 libnss3 libatk-bridge2.0-0 libdrm2 libxcomposite1 \
    libxdamage1 libxrandr2 libcups2 libasound2 libpangocairo-1.0-0 \
    libxshmfence1 libgtk-3-0 \
    fonts-noto-core \
    fonts-dejavu-core \
    fonts-liberation \
    fontconfig \
    && rm -rf /var/lib/apt/lists/* && fc-cache -f

ENV CHROMIUM_PATH=/usr/bin/chromium
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV CONTAINER=true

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
