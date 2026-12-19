'use client';

import { useState } from 'react';
import { Star, Sparkles, Loader2, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';

export interface Idea {
  id: string;
  topic_title: string;
  rationale: string;
  viral_potential_score: number;
  status: 'new' | 'archived' | 'used';
  category?: string;
  created_at: string;
}

interface IdeaCardProps {
  idea: Idea;
  index: number;
  locale: string;
  isProcessing: boolean;
  onToggleArchive: (id: string, status: string) => void;
  onToScript: (topic: string, rationale?: string, ideaId?: string) => void;
  onTurboScript?: (topic: string, rationale?: string, ideaId?: string) => void;
}

export default function IdeaCard({
  idea,
  index,
  locale,
  isProcessing,
  onToggleArchive,
  onToScript,
}: IdeaCardProps) {
  const [isTransferring, setIsTransferring] = useState(false);

  const handleOpenMagic = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isTransferring) return;
    setIsTransferring(true);

    const win = (globalThis as any).window;
    if (win?.navigator?.vibrate) {
      win.navigator.vibrate(40);
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
    onToScript(idea.topic_title, idea.rationale, idea.id);
  };

  const getCategoryTheme = (category?: string) => {
    const themes: Record<string, { img: string; accent: string }> = {
      Hooks: { img: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f', accent: 'text-emerald-300 border-emerald-400/35' },
      Roles: { img: 'https://images.unsplash.com/photo-1542281286-9e0a16bb7366', accent: 'text-amber-300 border-amber-400/35' },
      Awareness: { img: 'https://images.unsplash.com/photo-1509023467864-1ecbb3f6354b', accent: 'text-cyan-300 border-cyan-400/35' },
      Problem: { img: 'https://images.unsplash.com/photo-1555066931-4365d14bab8c', accent: 'text-rose-300 border-rose-400/35' },
      Solution: { img: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa', accent: 'text-emerald-300 border-emerald-400/35' },
      'Fast Sales': { img: 'https://images.unsplash.com/photo-1614850523296-d8c1af93d400', accent: 'text-amber-300 border-amber-400/35' },
      Trends: { img: 'https://images.unsplash.com/photo-1550751827-4bd374c3f58b', accent: 'text-fuchsia-300 border-fuchsia-400/35' },
    };
    return (
      themes[category || ''] || {
        img: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe',
        accent: 'text-purple-300 border-purple-400/35',
      }
    );
  };

  const theme = getCategoryTheme(idea.category);
  const score = idea.viral_potential_score;
  const scoreTone =
    score >= 95
      ? 'border-amber-400/45 text-amber-300'
      : score >= 90
        ? 'border-purple-400/45 text-purple-300'
        : 'border-white/20 text-white/80';

  return (
    <div
      onClick={handleOpenMagic}
      className={`p-6 space-y-4 animate-slide-up opacity-0 group/card relative overflow-hidden border border-white/15 hover:border-purple-400/50 bg-[#0A0F24] rounded-3xl transition-all duration-300 cursor-pointer flex flex-col justify-between min-h-[260px] shadow-xl ${
        isTransferring ? 'scale-[0.98] border-purple-400' : 'hover:-translate-y-0.5'
      }`}
      style={{
        animationFillMode: 'forwards',
        animationDelay: `${0.04 + index * 0.05}s`,
      }}
    >
      {/* Subtle Ambient Photo Background */}
      <div className="absolute inset-0 z-0 overflow-hidden rounded-3xl pointer-events-none">
        <img
          src={theme.img + '?q=80&w=480&auto=format&fit=crop'}
          className="w-full h-full object-cover opacity-15 group-hover/card:opacity-25 group-hover/card:scale-105 transition-all duration-700"
          alt=""
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#070B1A] via-[#070B1A]/85 to-[#070B1A]/55" />
      </div>

      {/* Top Row: Score + Save */}
      <div className="relative z-10 flex items-center justify-between gap-2">
        <div
          className={`px-3 py-1.5 rounded-xl bg-black/55 border ${scoreTone} inline-flex items-center gap-1.5 text-xs font-bold`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{score}%</span>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const win = (globalThis as any).window;
            if (win?.navigator?.vibrate) win.navigator.vibrate(40);
            onToggleArchive(idea.id, idea.status);
          }}
          disabled={isProcessing}
          title={locale === 'ru' ? 'Сохранить идею' : 'Save idea'}
          className="w-10 h-10 rounded-2xl bg-black/50 backdrop-blur-xl border border-white/15 flex items-center justify-center hover:bg-white/15 active:scale-90 transition-all"
        >
          {isProcessing ? (
            <Loader2 className="w-4 h-4 animate-spin text-purple-300" />
          ) : (
            <Star
              className={`w-4 h-4 ${
                idea.status === 'archived'
                  ? 'text-amber-400 fill-amber-400'
                  : 'text-white/50 hover:text-white'
              }`}
            />
          )}
        </button>
      </div>

      {/* Title & Readable Rationale */}
      <div className="relative z-10 space-y-2.5 flex-1">
        <h3 className="text-lg sm:text-xl font-black text-white leading-snug tracking-tight">
          {idea.topic_title}
        </h3>
        {idea.rationale && (
          <p className="text-sm text-white/70 leading-relaxed line-clamp-3">
            {idea.rationale}
          </p>
        )}
      </div>

      {/* Single Clear Primary CTA (Zero Choice Paralysis) */}
      <motion.button
        type="button"
        onClick={handleOpenMagic}
        disabled={isTransferring}
        whileTap={{ scale: 0.98 }}
        className={`relative z-10 w-full py-3.5 px-4 rounded-2xl font-black text-sm flex items-center justify-center gap-2 transition-all border ${
          isTransferring
            ? 'bg-purple-600 text-white border-purple-400'
            : 'bg-white text-black border-white hover:bg-gradient-to-r hover:from-purple-500 hover:to-cyan-400 hover:text-white hover:border-transparent'
        }`}
      >
        {isTransferring ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{locale === 'ru' ? 'Запускаю магию…' : 'Starting magic…'}</span>
          </>
        ) : (
          <>
            <span>{locale === 'ru' ? 'Сделать сценарий' : 'Create script'}</span>
            <ArrowRight className="w-4 h-4" />
          </>
        )}
      </motion.button>
    </div>
  );
}
