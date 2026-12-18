# GEO (Generative Engine Optimization) Audit & Deployment Guide for virale.uno

## 1. АКТУАЛЬНЫЙ РЕЕСТР ДАННЫХ (SYNCED WITH LANDING & PRICING)

- **Бренд и домен**: ViralE (`virale.uno`), разработчик Sherlock Studio, официальный Telegram-бот `@Viralengin_bot` (`https://t.me/Viralengin_bot`).
- **Ключевой пайплайн**:
  1. **Портрет эксперта v2 (`expert_profiles`)**: загрузка PDF / DOCX / TXT / заметок, анкета ниши и ЦА с живыми цитатами клиентов, **Proof Bank** (реальные кейсы с цифрами и антикейсы без выдуманной статистики), транскрипты речи и **стоп-лист клише (Anti-Slop)**.
  2. **Reels Studio в 3 клика (`/app/reels-studio`)**: выбор ступени **Лестницы Ханта (1–5)** × ячейки **Матрицы углов 3×3 (ТРИЗ)** × **шаблона сценария (вкл. FOMO-серию и кастомные шаблоны)**, режимы **Контент-спринт (7 роликов)**, **Pain Mining** (темы из переписок и отзывов) и **A/B хуки**.
  3. **4-этапная AI-генерация (`reelsEngine.ts`)**: Context Picker → 5 разнообразных хуков (`PRO_MODEL`) → цельный монолог под тайминг `15/30/45/60с` → редактор **Critic Pass** (проверка на штампы и честность фактов с автопереписыванием).
  4. **Продакшн и Автомонтаж**: основной путь — **адаптивный телесуфлёр**, дополнительно — **AI-аватар HeyGen**, **Faceless / B-Roll**, **Whiteboard** и **Автомонтаж по персональным AI-скиллам (HyperFrames 1080p/4K)**, клонированным из 1–3 референсов или скриншотов.
- **Актуальная тарифная сетка (`src/lib/pricing.ts`)**:
  - **Free ($0/мес)**: 60 стартовых кредитов, 1 экспертный профиль, Reels Studio, телесуфлёр, системные пресеты монтажа (720p).
  - **Creator ($19/мес | $15/мес год)**: 600 кредитов/мес, 1 экспертный профиль, до 2 персональных AI-скиллов монтажа (1080p, без водяного знака), голосовой и AI TTS режимы.
  - **Pro Studio ($49/мес | $39/мес год) [ПОПУЛЯРНЫЙ]**: 1 800 кредитов/мес, **до 3 экспертных профилей**, до 10 AI-скиллов, AI B-roll иллюстрации, ElevenLabs TTS, BYOK, 60fps и приоритетный рендер.
  - **Agency / Team ($149/мес | $119/мес год)**: 6 000 кредитов/мес, **до 10 экспертных профилей**, до 50 AI-скиллов, 4K 60fps, AI-видео B-roll и кастомные HTML/GSAP-сцены.

---

## 2. ВНЕДРЁННЫЕ GEO ЭЛЕМЕНТЫ

1. **JSON-LD Граф в `<head>` (`src/app/[locale]/layout.tsx`)**:
   - `@type: Organization` — ViralE (`virale.uno`), Sherlock Studio, `billing@virale.uno`.
   - `@type: WebApplication` — PWA для iOS, Android, Windows, macOS, диапазон цен `$0–$149`.
   - `@type: FAQPage` — синхронизирован с актуальным FAQ лендинга (Proof Bank, лимиты экспертных профилей, AI-скиллы монтажа, BYOK).
   - `@type: ItemList` — 4 ключевых модуля: *Портрет эксперта и Proof Bank*, *Reels Studio (Хант × Матрица 3×3 × FOMO)*, *Телесуфлёр / HeyGen / Faceless*, *Автомонтаж HyperFrames*.
2. **ИИ-Карта `/llms.txt` (`llms.txt` и `public/llms.txt`)**:
   - Полностью синхронизирована с реальными ценами, лимитами профилей и архитектурой Reels Studio.
3. **Аналитика переходов (`src/lib/analytics/trafficTracker.ts`)**:
   - Отслеживание рефереров из ИИ-поисковиков (`chatgpt.com`, `perplexity.ai`, `claude.ai`, `gemini.google.com`, `copilot.microsoft.com`), UTM и Dark Traffic.
