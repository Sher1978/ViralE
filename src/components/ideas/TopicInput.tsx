'use client';

import { useState } from 'react';
import { Sparkles, ArrowRight } from 'lucide-react';
import { motion } from 'framer-motion';
import { useLocale } from 'next-intl';
import { VoiceMicButton } from '@/components/ui/VoiceMicButton';

interface TopicInputProps {
  onLaunch: (topic: string) => void;
}

export default function TopicInput({ onLaunch }: TopicInputProps) {
  const [topic, setTopic] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const locale = useLocale();

  const handleLaunch = () => {
    if (topic.trim()) {
      onLaunch(topic.trim());
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative p-[1px] rounded-[2rem] bg-gradient-to-br from-purple-500/60 via-fuchsia-500/40 to-cyan-400/60 shadow-2xl shadow-purple-500/15"
    >
      <div className="bg-[#070C1F] rounded-[2rem] p-6 sm:p-7 space-y-4">
        <div className="space-y-1">
          <h3 className="text-lg sm:text-xl font-black text-white">
            {locale === 'ru' ? 'О чём снять ролик?' : 'What should your Reel be about?'}
          </h3>
          <p className="text-sm text-white/60">
            {locale === 'ru'
              ? 'Надиктуйте голосом или напишите тему — ИИ сам соберёт сценарий.'
              : 'Dictate by voice or type a topic — AI handles the rest.'}
          </p>
        </div>

        <div className="relative">
          <textarea
            value={topic}
            onChange={(e) => {
              setTopic((e.target as any).value);
              if (voiceError) setVoiceError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                handleLaunch();
              }
            }}
            placeholder={
              locale === 'ru'
                ? 'Например: почему клиенты уходят после первого созвона…'
                : 'E.g.: why clients drop off after the first call…'
            }
            className="w-full bg-white/[0.04] border border-white/15 rounded-2xl p-4 pb-16 text-base sm:text-lg font-medium text-white placeholder:text-white/30 focus:outline-none focus:border-purple-400 transition-all min-h-[135px] resize-none leading-relaxed"
          />

          <div className="absolute left-3.5 bottom-3.5">
            <VoiceMicButton
              locale={locale}
              size="lg"
              label={locale === 'ru' ? 'Надиктовать' : 'Speak'}
              recordingLabel={locale === 'ru' ? 'Запись' : 'Rec'}
              onTranscript={(txt) =>
                setTopic((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt))
              }
              onError={(msg) => setVoiceError(msg)}
            />
          </div>
        </div>

        {voiceError && (
          <p className="text-sm text-red-300 px-1">{voiceError}</p>
        )}

        <button
          onClick={handleLaunch}
          disabled={!topic.trim()}
          className="w-full h-14 bg-white text-black rounded-2xl flex items-center justify-center gap-2 font-black text-base hover:bg-gradient-to-r hover:from-purple-500 hover:to-cyan-400 hover:text-white active:scale-[0.99] transition-all shadow-xl disabled:opacity-30 disabled:grayscale"
        >
          <Sparkles size={18} />
          <span>{locale === 'ru' ? 'Создать сценарий' : 'Create script'}</span>
          <ArrowRight size={18} />
        </button>
      </div>
    </motion.div>
  );
}
