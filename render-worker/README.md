# Virali Render Worker (HyperFrames + FFmpeg on Hetzner VPS)

Изолированный Docker-воркер для рендеринга `ViraliTimeline` через **HyperFrames (Apache 2.0)** + студийный аудио-микс через **FFmpeg**, загрузки MP4 в Cloudflare R2, доставки в `@Viralengin_bot` и автоматического возврата кредитов при сбоях.

## Рекомендованный сервер (Hetzner)
- **Старт / соседство с другими проектами:** `CX22` (4 GB RAM, 2 vCPU, ~€3.79/мес) — в `docker-compose.yml` уже выставлены безопасные лимиты (`mem_limit: 2500m`, `shm_size: 1gb`, `cpus: "1.5"`, `RENDER_WORKER_CONCURRENCY=1`).
- **Рост нагрузки:** `CX32` (8 GB RAM, 4 vCPU, ~€6.80/мес) с `RENDER_WORKER_CONCURRENCY=2`.

## Одноразовая подготовка Hetzner VPS
1. Проверить свободные ресурсы:
   ```bash
   free -h && nproc && df -h
   ```
2. Включить 4 GB Swap (обязательно для Chromium на 4 GB VPS):
   ```bash
   fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
   echo '/swapfile none swap sw 0 0' >> /etc/fstab
   ```
3. Скопировать `render-worker/` на сервер, создать `render-worker/.env`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=...
   NEXT_PUBLIC_SUPABASE_SCHEMA=public
   SUPABASE_SERVICE_ROLE_KEY=...
   R2_ACCOUNT_ID=...
   R2_ACCESS_KEY_ID=...
   R2_SECRET_ACCESS_KEY=...
   R2_BUCKET_NAME=virale
   R2_PUBLIC_DOMAIN=https://pub-xxxx.r2.dev
   R2_SFX_BASE_URL=https://pub-xxxx.r2.dev/sfx
   TELEGRAM_BOT_TOKEN=...
   ALLOWED_MEDIA_HOSTS=pub-xxxx.r2.dev,xxxx.supabase.co,images.pexels.com,videos.pexels.com,fonts.googleapis.com,fonts.gstatic.com,cdn.jsdelivr.net
   RENDER_WORKER_CONCURRENCY=1
   ```
4. Запустить воркер:
   ```bash
   docker compose up -d --build
   docker compose logs -f
   ```
