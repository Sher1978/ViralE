'use client';

import { Idea } from '@/components/ideas/IdeaCard';
import IdeaCard from '@/components/ideas/IdeaCard';
import { motion } from 'framer-motion';
import { ChevronRight, RefreshCw, Loader2 } from 'lucide-react';
import { useLocale } from 'next-intl';
import { useState } from 'react';
import { InfoTooltip } from '@/components/ui/InfoTooltip';

interface MatrixScrollerProps {
  title: string;
  subtitle?: string;
  ideas: Idea[];
  onToScript: (topic: string, rationale?: string, ideaId?: string) => void;
  onTurboScript?: (topic: string, rationale?: string, ideaId?: string) => void;
  onToggleArchive: (id: string, status: string) => void;
  onRefresh?: (force?: boolean) => Promise<void>;
}

export default function MatrixScroller({ title, subtitle, ideas, onToScript, onTurboScript, onToggleArchive, onRefresh }: MatrixScrollerProps) {
  const locale = useLocale();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isEmpty = !ideas || ideas.length === 0;

  const handleRefresh = async () => {
    if (isRefreshing || !onRefresh) return;
    try {
      setIsRefreshing(true);
      await onRefresh(true);
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div className="space-y-4 py-2 overflow-visible">
      <div className="flex items-center justify-between px-1 gap-3">
        <div className="space-y-0.5">
          <h3 className="text-lg sm:text-xl font-black tracking-tight text-white">
            {title}
          </h3>
          {subtitle && (
            <p className="text-xs font-medium text-white/50">
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <InfoTooltip
            content={locale === 'ru' ? 'Сгенерировать свежие идеи для этой категории' : 'Regenerate ideas for this category'}
            position="bottom"
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleRefresh();
              }}
              disabled={isRefreshing}
              className={`p-2.5 rounded-xl border transition-all duration-300 flex items-center justify-center min-w-[40px] min-h-[40px] ${
                isRefreshing
                  ? 'bg-purple-500/20 border-purple-500/40 text-purple-300'
                  : 'bg-white/5 border-white/15 text-white/60 hover:text-white hover:bg-purple-500/15 active:scale-90'
              }`}
            >
              {isRefreshing ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <RefreshCw size={16} className="transition-transform duration-500" />
              )}
            </button>
          </InfoTooltip>
        </div>
      </div>

      <div className="relative group overflow-visible">
        {/* Horizontal Scroll Container */}
        <div className="flex gap-4 overflow-x-auto pt-4 pb-4 px-1 no-scrollbar snap-x overflow-y-visible">
          {isEmpty ? (
            // Skeleton state
            [...Array(3)].map((_, i) => (
              <div key={i} className="shrink-0 w-[280px] h-[180px] rounded-[2rem] border border-white/5 bg-white/[0.02] animate-pulse">
                <div className="p-6 space-y-4">
                  <div className="w-1/2 h-2 bg-white/5 rounded-full" />
                  <div className="w-full h-12 bg-white/5 rounded-2xl" />
                  <div className="flex gap-2">
                    <div className="w-8 h-8 rounded-full bg-white/5" />
                    <div className="w-8 h-8 rounded-full bg-white/5" />
                  </div>
                </div>
              </div>
            ))
          ) : (
            ideas.map((idea, i) => (
              <div key={idea.id || i} className="shrink-0 w-[305px] sm:w-[335px] snap-start">
                <IdeaCard
                  idea={idea}
                  index={i}
                  locale={locale}
                  onToScript={onToScript}
                  onTurboScript={onTurboScript}
                  onToggleArchive={onToggleArchive}
                  isProcessing={false}
                />
              </div>
            ))
          )}
          
          {/* Last Spacer */}
          <div className="shrink-0 w-4" />
        </div>
        
        {/* Faders */}
        <div className="absolute top-0 right-0 bottom-4 w-12 bg-gradient-to-l from-[#020617] to-transparent pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity" />
      </div>
    </div>
  );
}
