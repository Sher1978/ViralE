import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Space_Grotesk, Bebas_Neue, JetBrains_Mono, Inter } from "next/font/google";
import "../globals.css";
import { SessionSync } from "@/components/auth/SessionSync";
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { routing } from '@/i18n/routing';
import { PageShell } from "@/components/layout/PageShell";
import { FFmpegPreloader } from "@/components/ffmpeg/FFmpegPreloader";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

const bebasNeue = Bebas_Neue({
  variable: "--font-bebas",
  subsets: ["latin"],
  weight: ["400"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ViralE (Viral Engine) — AI Reels Studio & Auto-Montage",
  description: "Full-cycle AI Reels Studio: Expert Portrait (PDF/DOCX + Proof Bank), Hunt's Ladder, 3×3 Angle Matrix, FOMO templates, Teleprompter, and HyperFrames AI auto-montage.",
  keywords: ["viral engine", "AI reels studio", "FOMO scripts", "Hunt's ladder", "TRIZ marketing", "teleprompter", "auto-montage", "HyperFrames"],
  manifest: "/manifest.json",
  icons: {
    icon: "/icon-512x512.png",
    apple: "/icon-512x512.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Viral Studio",
  },
};

export const viewport: Viewport = {
  themeColor: "#020408",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

import { Providers } from "@/components/Providers";
import { TrafficTrackerComponent } from "@/components/analytics/TrafficTrackerComponent";
import { CookieBanner } from "@/components/ui/CookieBanner";
import { ClarityAnalytics } from "@/components/analytics/ClarityAnalytics";
import { PostHogProvider } from "@/components/analytics/PostHogProvider";
import { Analytics } from '@vercel/analytics/react';

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as 'en' | 'ru')) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html lang={locale} suppressHydrationWarning style={{ background: '#050505' }}>
      <head>
        <link rel="preconnect" href="https://api.heygen.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://api.fal.ai" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://images.unsplash.com" crossOrigin="anonymous" />
        
        {/* GEO Optimization: JSON-LD Schema Graph */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@graph": [
                {
                  "@type": "Organization",
                  "@id": "https://virale.uno/#organization",
                  "name": "ViralE",
                  "alternateName": "Viral Engine by Sherlock",
                  "url": "https://virale.uno",
                  "logo": "https://virale.uno/icon-512x512.png",
                  "description": "AI-студия полного цикла для производства Reels и Shorts: Портрет эксперта (PDF/DOCX, Proof Bank), Лестница Ханта (1–5), Матрица углов 3×3 (ТРИЗ), FOMO-шаблоны с проверкой Critic Pass, телесуфлёр, AI-аватары HeyGen и автомонтаж по персональным скиллам (HyperFrames 1080p/4K).",
                  "founder": {
                    "@type": "Organization",
                    "name": "Sherlock Studio"
                  },
                  "contactPoint": {
                    "@type": "ContactPoint",
                    "email": "billing@virale.uno",
                    "contactType": "customer support"
                  }
                },
                {
                  "@type": "WebApplication",
                  "@id": "https://virale.uno/#webapp",
                  "name": "ViralE App (PWA)",
                  "url": "https://virale.uno",
                  "applicationCategory": "MultimediaApplication",
                  "operatingSystem": "iOS, Android, Windows, macOS",
                  "offers": {
                    "@type": "AggregateOffer",
                    "priceCurrency": "USD",
                    "lowPrice": "0",
                    "highPrice": "149",
                    "offerCount": "4"
                  }
                },
                {
                  "@type": "FAQPage",
                  "@id": "https://virale.uno/#faq",
                  "mainEntity": [
                    {
                      "@type": "Question",
                      "name": "Чем ViralE отличается от ChatGPT?",
                      "acceptedAnswer": {
                        "@type": "Answer",
                        "text": "ChatGPT выдаёт однотипный текст без контекста воронки. ViralE использует структурированный Портрет эксперта (PDF/DOCX, реальные кейсы из Proof Bank, цитаты ЦА и стоп-лист клише), строит сценарии по Лестнице Ханта, Матрице углов 3×3 (ТРИЗ) и FOMO-шаблонам с проверкой редактора Critic Pass, а затем запускает запись на телесуфлёр или автомонтаж в 1080p/4K."
                      }
                    },
                    {
                      "@type": "Question",
                      "name": "Как работает 4-этапный конвейер генерации Reels в ViralE?",
                      "acceptedAnswer": {
                        "@type": "Answer",
                        "text": "1) Портрет эксперта и Proof Bank (загрузка PDF/DOCX/текста и примеров речи). 2) Reels Studio в 3 клика: Лестница Ханта (1–5) × Матрица 3×3 × FOMO/кастомные шаблоны с 5 вариантами хука и проверкой Critic Pass. 3) Продакшн: умный телесуфлёр (основной), HeyGen AI-аватар, Faceless или Whiteboard. 4) Автомонтаж HyperFrames по персональным AI-скиллам из референсов."
                      }
                    },
                    {
                      "@type": "Question",
                      "name": "Сколько экспертных профилей можно вести в одном аккаунте?",
                      "acceptedAnswer": {
                        "@type": "Answer",
                        "text": "На тарифах Free ($0) и Creator ($19/мес) доступен 1 экспертный профиль. На Pro Studio ($49/мес) — до 3 экспертов, на Agency / Team ($149/мес) — до 10 клиентских профилей в одном аккаунте."
                      }
                    },
                    {
                      "@type": "Question",
                      "name": "Могу ли я использовать свои API-ключи (BYOK)?",
                      "acceptedAnswer": {
                        "@type": "Answer",
                        "text": "Да, начиная с тарифа Pro Studio ($49/мес) доступно подключение своих API-ключей Gemini, Anthropic Claude, Groq, ElevenLabs и HeyGen."
                      }
                    }
                  ]
                },
                {
                  "@type": "ItemList",
                  "@id": "https://virale.uno/#services",
                  "name": "Услуги и модули ViralE",
                  "itemListElement": [
                    {
                      "@type": "ListItem",
                      "position": 1,
                      "name": "Портрет эксперта и Proof Bank",
                      "description": "Структурированный профиль эксперта с импортом PDF/DOCX/TXT, банком реальных кейсов, живыми цитатами клиентов и стоп-листом клише."
                    },
                    {
                      "@type": "ListItem",
                      "position": 2,
                      "name": "Reels Studio (Хант × Матрица 3×3 × FOMO)",
                      "description": "4-этапный AI-сценарист на Pro-модели с Critic Pass, A/B-хуками, Контент-спринтом (7 роликов) и Pain Mining из отзывов."
                    },
                    {
                      "@type": "ListItem",
                      "position": 3,
                      "name": "Телесуфлёр, HeyGen и Faceless",
                      "description": "Запись по адаптивному телесуфлёру, генерация AI-аватаров HeyGen, безликие видео и Whiteboard."
                    },
                    {
                      "@type": "ListItem",
                      "position": 4,
                      "name": "Автомонтаж по AI-скиллам (HyperFrames)",
                      "description": "Клонирование стиля монтажа из 1–3 YouTube-референсов или скриншотов и облачный рендер MP4 в 1080p/4K."
                    }
                  ]
                }
              ]
            })
          }}
        />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${spaceGrotesk.variable} ${bebasNeue.variable} ${jetbrainsMono.variable} ${inter.variable} antialiased min-h-screen`}
        style={{ background: '#050505', color: '#F5F0E8' }}
      >
        {/* Instant Splash Screen (Pre-hydration) */}
        <div id="instant-splash" style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          background: '#050505',
          backgroundImage: 'url(/splash_bg.png)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'opacity 0.8s ease',
          pointerEvents: 'none'
        }}>
          {/* Minimal overlay to ensure text/icons remain readable if added later */}
          <div style={{
            position: 'absolute',
            inset: 0,
            background: 'radial-gradient(circle at center, transparent 0%, rgba(0,0,0,0.4) 100%)'
          }}></div>
        </div>

        <script dangerouslySetInnerHTML={{ __html: `
          function hideSplash() {
            var splash = document.getElementById('instant-splash');
            if (splash && splash.style.opacity !== '0') {
              splash.style.opacity = '0';
              setTimeout(function() { splash.style.display = 'none'; }, 800);
            }
          }
          // Hide on load OR after 1.5s safety timeout
          window.addEventListener('load', hideSplash);
          setTimeout(hideSplash, 1500);
        `}} />

        <Providers>
          <PostHogProvider>
            <NextIntlClientProvider locale={locale} messages={messages}>
              <SessionSync />
              <ClarityAnalytics />
              <FFmpegPreloader />
            <CookieBanner />
            
            {/* Decorative Orbs (Global) */}
            <div className="orb orb-gold" />
            <div className="orb orb-mint" />
            <div className="orb orb-purple" />

            <PageShell>
              {children}
            </PageShell>
            <Analytics />
          </NextIntlClientProvider>
          </PostHogProvider>
        </Providers>
      </body>
    </html>
  );
}
