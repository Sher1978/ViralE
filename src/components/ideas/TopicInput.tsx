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
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-3xl bg-[#0A1026] border border-white/15 p-6 space-y-4 shadow-2xl"
    >
      <h3 className="text-xl sm:text-2xl font-black text-white">
        {locale === 'ru' ? 'О чём ролик?' : 'Your topic'}
      </h3>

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
              ? 'Напишите или надиктуйте…'
              : 'Type or speak…'
          }
          className="w-full bg-black/45 border border-white/15 rounded-2xl p-4 pb-18 text-lg text-white placeholder:text-white/35 focus:outline-none focus:border-purple-400 transition-all min-h-[140px] resize-none leading-relaxed"
        />

        <div className="absolute left-3.5 bottom-3.5">
          <VoiceMicButton
            locale={locale}
            size="lg"
            label={locale === 'ru' ? 'Голосом' : 'Speak'}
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
        className="w-full h-14 bg-white text-black rounded-2xl flex items-center justify-center gap-2 font-black text-base hover:bg-gradient-to-r hover:from-purple-500 hover:to-cyan-400 hover:text-white active:scale-[0.99] transition-all shadow-xl disabled:opacity-30"
      >
        <Sparkles size={19} />
        <span>{locale === 'ru' ? 'Создать сценарий' : 'Create script'}</span>
        <ArrowRight size={19} />
      </button>
    </motion.div>
  );
}
