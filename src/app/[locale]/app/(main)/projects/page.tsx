'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
const PremiumLimitModal = dynamic(() => import('@/components/ui/PremiumLimitModal').then(m => m.PremiumLimitModal), { ssr: false });
import Link from 'next/link';
import { useTranslations, useLocale } from 'next-intl';
import { 
  Sparkles, Play, Clock, Monitor, ArrowRight, Video, Hourglass, X, Trash2, Film, Download, ExternalLink, Scissors
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { projectService, Project } from '@/lib/services/projectService';
import { profileService } from '@/lib/services/profileService';
import { supabase } from '@/lib/supabase';
import { useRouter } from '@/navigation';
import { useAppData } from '@/components/providers/AppDataProvider';
const StrategistChat = dynamic(() => import('@/components/studio/StrategistChat').then(m => m.StrategistChat), { ssr: false });

// ── Project Card Helper ───────────────────────────────────────────────────
function ProjectCard({ project, locale, router, onDelete }: { project: Project, locale: string, router: any, onDelete: (id: string) => void }) {
  const [showMenu, setShowMenu] = useState(false);
  const timerRef = useRef<any>(null);

  const handleStart = () => {
    timerRef.current = setTimeout(() => {
      setShowMenu(true);
      const nav = (globalThis as any).navigator;
      if (nav?.vibrate) nav.vibrate(50);
    }, 600);
  };

  const handleEnd = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  };

  return (
    <div className="relative">
      <motion.div 
        whileTap={{ scale: 0.96 }}
        onPointerDown={handleStart}
        onPointerUp={handleEnd}
        onPointerLeave={handleEnd}
        onClick={() => !showMenu && router.push(`/app/projects/new/script?projectId=${project.id}`)}

        className="flex items-center justify-between p-6 bg-white/[0.03] border border-white/5 rounded-[2.5rem] hover:bg-white/[0.06] transition-all cursor-pointer group hover:border-purple-500/20"
      >
        <div className="flex items-center gap-5">
          <div className="w-16 h-16 rounded-3xl bg-amber-500/10 flex items-center justify-center border border-white/5 group-hover:border-amber-400/30 transition-all">
            <Play className="h-7 w-7 text-white/50 group-hover:text-amber-400 transition-all" />
          </div>
          <div className="flex flex-col">
            <span className="text-lg font-black uppercase tracking-tight text-white group-hover:text-amber-400 transition-colors italic truncate max-w-[140px]">{project.title}</span>
            <div className="flex items-center gap-2 mt-1">
                <div className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                <span className="text-[10px] font-bold text-white/20 uppercase tracking-widest">In Progress</span>
            </div>
          </div>
        </div>
        <div className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center group-hover:bg-amber-500 group-hover:text-black transition-all">
          <ArrowRight size={20} />
        </div>
      </motion.div>

      <AnimatePresence>
        {showMenu && (
          <>
            <motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowMenu(false)}
              className="fixed inset-0 z-[110] bg-black/40 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 10 }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[111] w-48 bg-[#111118] border border-white/10 rounded-2xl p-2 shadow-2xl"
            >
              <button
                onClick={(e) => { e.stopPropagation(); setShowMenu(false); onDelete(project.id); }}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl hover:bg-red-500/10 text-red-400 transition-colors"
              >
                <span className="text-[10px] font-black uppercase tracking-widest">{locale === 'ru' ? 'Удалить' : 'Delete'}</span>
                <X size={14} />
              </button>
              <button
                onClick={() => setShowMenu(false)}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl hover:bg-white/5 text-white/40 transition-colors"
              >
                <span className="text-[10px] font-black uppercase tracking-widest">{locale === 'ru' ? 'Отмена' : 'Cancel'}</span>
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function ProjectsPage() {
  const t = useTranslations('projects');
  const locale = useLocale();
  const router = useRouter();
  const { hasStrategistAccess } = useAppData();

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [mediaAssets, setMediaAssets] = useState<any[]>([]);
  const [overlayTab, setOverlayTab] = useState<'projects' | 'archive'>('projects');
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [showProjectsOverlay, setShowProjectsOverlay] = useState(false);

  const fetchProjects = useCallback(async () => {
    try {
      const data = await profileService.getOrCreateProfile();
      setProfile(data);
      if (data?.id) {
        const projData = await projectService.listProjects(data.id);
        setProjects(projData);

        // Load all recorded user media assets (Archive)
        const { data: assets } = await supabase
          .from('media_assets')
          .select('*')
          .order('created_at', { ascending: false });
        setMediaAssets(assets || []);
      }
    } catch (err) {
      console.error('Error loading projects:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    fetchProjects();
  }, [fetchProjects]);

  if (!mounted) {
    return (
      <div className="fixed inset-0 w-full h-[100dvh] overflow-hidden bg-[#0A0A10] flex flex-col items-center justify-center z-50">
        <div className="w-10 h-10 border-2 border-purple-500/20 border-t-purple-500 rounded-full animate-spin mb-4" />
        <h1 className="text-2xl font-black italic tracking-tighter text-white">
          VIRAL<span className="text-purple-500">E</span>
        </h1>
        <p className="text-[9px] uppercase font-bold tracking-[0.35em] text-white/30 mt-2">
          {locale === 'ru' ? 'ЗАГРУЗКА СТУДИИ...' : 'LOADING STUDIO...'}
        </p>
      </div>
    );
  }

  const hubs = [
    {
      id: 'script',
      title: locale === 'ru' ? 'REELS STUDIO' : 'REELS STUDIO',
      desc: locale === 'ru' ? 'ЛЕСТНИЦА ХАНТА, МАТРИЦА УГЛОВ И FOMO-ШАБЛОНЫ В 3 КЛИКА' : 'HUNT LADDER, ANGLE MATRIX & FOMO TEMPLATES IN 3 CLICKS',
      href: '/app/reels-studio',
      image: 'https://images.unsplash.com/photo-1455390582262-044cdead277a?q=80&w=1973&auto=format&fit=crop',
    },
    {
      id: 'recording',
      title: locale === 'ru' ? 'RECORDING HUB' : 'RECORDING HUB',
      desc: locale === 'ru' ? 'RECORD TELEPROMPTER OR GENERATE AI VIDEO' : 'RECORD TELEPROMPTER OR GENERATE AI VIDEO',
      href: '/app/projects/new/production?tab=branch',
      image: 'https://images.unsplash.com/photo-1590179068383-b9c69aacebd3?q=80&w=1974&auto=format&fit=crop',
    },
    {
      id: 'production',
      title: locale === 'ru' ? 'PRODUCTION HUB' : 'PRODUCTION HUB',
      desc: locale === 'ru' ? 'MONTAGE, B-ROLL & FINAL POST-PROCESSING' : 'MONTAGE, B-ROLL & FINAL POST-PROCESSING',
      href: '/app/projects/new/production?tab=assembly',
      image: 'https://images.unsplash.com/photo-1485846234645-a62644f84728?q=80&w=2059&auto=format&fit=crop',
    }
  ];

  return (
    <div className="fixed inset-0 w-full h-[100dvh] overflow-hidden bg-[#0A0A10] flex flex-col touch-none select-none">
      {/* Fixed Header */}
      <header className="px-6 pt-[max(3.5rem,calc(env(safe-area-inset-top,0px)+1.25rem))] pb-4 flex items-center justify-between shrink-0 z-50">
        <div className="flex flex-col">
          <h1 className={`text-4xl font-black italic tracking-tighter leading-none text-white ${hasStrategistAccess ? 'animate-[pulse_3s_ease-in-out_infinite]' : ''}`}>
            VIRAL<span className="text-purple-500">E</span>
          </h1>
          <p className="text-[8px] font-black uppercase tracking-[0.4em] text-white/20 mt-1 leading-none">
            AI CONTENT PRODUCTION FACTORY
          </p>
        </div>
 
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => router.push('/app/reels-studio')}
            className="px-3.5 py-2 rounded-2xl bg-gradient-to-r from-purple-600 to-cyan-500 text-white text-[10px] font-black uppercase tracking-wider hover:brightness-110 active:scale-95 transition-all flex items-center gap-1.5 shadow-lg"
          >
            <Sparkles size={13} />
            <span>{locale === 'ru' ? 'Студия рилсов' : 'Reels Studio'}</span>
          </button>

          <button
            type="button"
            onClick={() => router.push('/app/skills')}
            className="px-3.5 py-2 rounded-2xl bg-purple-600/20 border border-purple-500/40 text-purple-200 text-[10px] font-black uppercase tracking-wider hover:bg-purple-600/35 active:scale-95 transition-all flex items-center gap-1.5"
          >
            <Sparkles size={13} className="text-purple-400" />
            <span>{locale === 'ru' ? 'AI Скиллы' : 'AI Skills'}</span>
          </button>

          <div 
            onClick={() => setShowProjectsOverlay(true)}
            className="w-12 h-12 relative cursor-pointer group"
          >
            <div className="absolute top-0 right-0 w-full h-full overflow-hidden">
                <div className="absolute top-0 right-0 w-[140%] h-[40%] bg-amber-500 border-b border-amber-400 origin-top-right rotate-45 translate-x-1/2 -translate-y-1/2 group-hover:bg-amber-400 transition-all flex items-center justify-center shadow-[0_0_20px_rgba(245,158,11,0.4)]">
                    <Hourglass className="w-5 h-5 text-black group-hover:scale-110 rotate-[-45deg] transition-all translate-x-[-8px] translate-y-[8px]" />
                </div>
             </div>
          </div>
        </div>
      </header>
 
      {/* Grid Blocks - Forced fit to remaining viewport */}
      <div className="flex-1 grid grid-rows-3 w-full h-full relative z-10 overflow-hidden pb-[8dvh]">
        {hubs.map((hub, index) => (
          <div
            key={hub.id}
            onClick={() => router.push(hub.href)}
            className={`relative cursor-pointer group overflow-hidden w-full h-full ${
              index === 0 ? 'z-30' : index === 1 ? 'z-20' : 'z-10'
            }`}
            style={{
              clipPath: index === 0 ? 'polygon(0 0, 100% 0, 100% 96%, 0 100%)' :
                        index === 1 ? 'polygon(0 4%, 100% 0, 100% 96%, 0 100%)' :
                        'polygon(0 4%, 100% 0, 100% 100%, 0 100%)',
              marginTop: index === 0 ? '0' : '-2dvh'
            }}
          >
            <div className="relative w-full h-[104%] -mt-[2%] overflow-hidden">
              <div className="absolute inset-0 z-0">
                <img 
                  src={hub.image} 
                  crossOrigin="anonymous"
                  className="w-full h-full object-cover opacity-60 grayscale group-hover:grayscale-0" 
                  alt="" 
                />
                <div className="absolute inset-0 bg-gradient-to-r from-black via-black/40 to-transparent opacity-80" />
                <div className={`absolute inset-0 bg-gradient-to-r ${
                  index === 0 ? 'from-purple-900/40' : index === 1 ? 'from-orange-900/40' : 'from-blue-900/40'
                } to-transparent`} />
              </div>
 
              <span className="absolute bottom-6 right-8 text-[120px] font-black text-white/[0.03] italic leading-none z-1 tracking-tighter select-none">
                {index + 1}
              </span>
 
              <div className="relative z-10 h-full flex flex-col justify-center px-12">
                <span className="text-[9px] font-black uppercase tracking-[0.4em] text-white/40 block mb-1">STEP {index + 1}</span>
                <h2 className="text-4xl lg:text-5xl font-black uppercase text-white tracking-tighter italic leading-[0.85] mb-2">
                    {hub.title}
                </h2>
                <p className="text-[9px] font-bold uppercase tracking-[0.3em] text-white/20 max-w-[240px] leading-relaxed">
                  {hub.desc}
                </p>
              </div>
 
              {/* Scanline Effect */}
              <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,.25)_50%),linear-gradient(90deg,rgba(255,0,0,.06),rgba(0,255,0,.02),rgba(0,0,111,.06))] bg-[length:100%_4px,3px_100%] opacity-10" />
            </div>
          </div>
        ))}
      </div>

      {/* Projects Slide-over Overlay (90% width) */}
      <AnimatePresence>
        {showProjectsOverlay && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowProjectsOverlay(false)}
              className="fixed inset-0 bg-black/80 backdrop-blur-lg z-[100]"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: '10%' }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed top-0 right-0 w-[90%] h-full bg-[#12121A] border-l border-white/5 z-[101] shadow-2xl p-10 overflow-y-auto"
            >
              {/* Close Bookmark (Top Left of Overlay) */}
              <div 
                onClick={() => setShowProjectsOverlay(false)}
                className="absolute top-0 left-0 w-24 h-24 overflow-hidden cursor-pointer group"
              >
                  <div className="absolute top-0 left-0 w-[140%] h-[40%] bg-white/5 border-b border-white/10 origin-top-left -rotate-45 -translate-x-1/2 -translate-y-1/2 group-hover:bg-white/10 transition-all flex items-center justify-center">
                    <Video className="w-5 h-5 text-white/40 group-hover:text-purple-400 rotate-[45deg] transition-all translate-x-[12px] translate-y-[12px]" />
                  </div>
              </div>

              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8 ml-10">
                <div className="flex flex-col">
                  <h2 className="text-3xl font-black uppercase tracking-tighter italic text-white">
                    {overlayTab === 'projects' ? 'RESUME FLOW' : 'МЕДИА АРХИВ'}
                  </h2>
                  <p className="text-[10px] font-black uppercase tracking-[0.3em] text-white/20 mt-1">
                    {overlayTab === 'projects' ? 'АКТИВНЫЕ СЕКВЕНЦИИ ПРОЕКТОВ' : 'ВСЕ ЗАПИСАННЫЕ ДУБЛИ И СУФЛЕРЫ'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex p-1 bg-white/5 border border-white/10 rounded-2xl">
                    <button
                      onClick={() => setOverlayTab('projects')}
                      className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                        overlayTab === 'projects' ? 'bg-amber-500 text-black shadow-lg' : 'text-white/40 hover:text-white'
                      }`}
                    >
                      📁 Проекты ({projects.length})
                    </button>
                    <button
                      onClick={() => setOverlayTab('archive')}
                      className={`px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                        overlayTab === 'archive' ? 'bg-purple-600 text-white shadow-lg' : 'text-white/40 hover:text-white'
                      }`}
                    >
                      🎥 Архив Записей ({mediaAssets.length})
                    </button>
                  </div>

                  <button
                    onClick={() => setShowProjectsOverlay(false)}
                    className="w-12 h-12 rounded-2xl bg-white/5 flex items-center justify-center border border-white/10 text-white/40 hover:text-white transition-all ml-2"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {overlayTab === 'projects' ? (
                projects.length > 0 ? (
                  <div className="grid gap-4">
                    {projects.map((project) => (
                      <div key={project.id} className="relative">
                        <ProjectCard 
                          project={project} 
                          locale={locale} 
                          router={router} 
                          onDelete={async (id) => {
                            const glob = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
                            if (glob && glob.confirm && !glob.confirm(locale === 'ru' ? 'Удалить этот проект навсегда?' : 'Delete this project permanently?')) return;
                            const ok = await projectService.deleteProject(id);
                            if (ok) setProjects(prev => prev.filter(p => p.id !== id));
                          }} 
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-20 rounded-[4rem] bg-white/[0.02] border border-dashed border-white/10 text-center space-y-5">
                    <Monitor className="w-16 h-16 text-white/5 mx-auto" />
                    <p className="text-xs font-black uppercase tracking-widest text-white/10">No unfinished projects detected in the grid</p>
                  </div>
                )
              ) : (
                mediaAssets.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {mediaAssets.map((asset) => (
                      <div 
                        key={asset.id} 
                        className="group relative bg-white/[0.02] border border-white/10 rounded-[2.5rem] p-5 flex flex-col justify-between space-y-4 hover:border-purple-500/40 hover:bg-white/[0.04] transition-all shadow-xl"
                      >
                        {/* Video / Audio Preview */}
                        <div className="relative w-full aspect-[9/16] bg-black/60 rounded-[1.8rem] overflow-hidden border border-white/5 flex items-center justify-center">
                          {asset.asset_type === 'video' ? (
                            <video 
                              src={asset.public_url} 
                              controls 
                              playsInline 
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="flex flex-col items-center gap-3 p-6 text-center">
                              <Film className="w-12 h-12 text-purple-400 animate-pulse" />
                              <span className="text-[10px] font-black uppercase text-white/60 tracking-widest">Аудиозапись</span>
                              <audio src={asset.public_url} controls className="w-full mt-2" />
                            </div>
                          )}

                          <div className="absolute top-3 left-3 px-3 py-1 rounded-full bg-black/70 border border-white/10 backdrop-blur-md text-[8px] font-black uppercase tracking-widest text-purple-300">
                            {asset.asset_type === 'video' ? '🎬 Запись Суфлёра' : '🎙️ Голос'}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="text-[9px] font-black uppercase tracking-widest text-white/30">
                            {new Date(asset.created_at).toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US')}
                          </div>
                          {asset.metadata?.original_size && (
                            <div className="text-[8px] font-bold text-white/20 uppercase tracking-wider">
                              Размер: {(asset.metadata.original_size / (1024 * 1024)).toFixed(1)} МБ
                            </div>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="grid grid-cols-3 gap-2">
                          <button
                            onClick={() => router.push(`/app/projects/${asset.project_id}/studio?tab=assembly`)}
                            className="py-2.5 rounded-2xl bg-purple-600/20 border border-purple-500/30 text-purple-300 font-black uppercase text-[8px] tracking-widest flex items-center justify-center gap-1 hover:bg-purple-600/40 transition-all"
                            title="Открыть в Монтажке"
                          >
                            <Scissors size={10} /> Монтаж
                          </button>
                          <a
                            href={asset.public_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            download
                            className="py-2.5 rounded-2xl bg-white/5 border border-white/10 text-white/70 font-black uppercase text-[8px] tracking-widest flex items-center justify-center gap-1 hover:bg-white/10 transition-all"
                            title="Скачать файл"
                          >
                            <Download size={10} /> Скачать
                          </a>
                          <button
                            onClick={async () => {
                              const glob = typeof globalThis !== 'undefined' ? (globalThis as any) : null;
                              if (glob && glob.confirm && !glob.confirm('Удалить эту запись из архива?')) return;
                              const { error } = await supabase.from('media_assets').delete().eq('id', asset.id);
                              if (!error) {
                                setMediaAssets(prev => prev.filter(a => a.id !== asset.id));
                              }
                            }}
                            className="py-2.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 font-black uppercase text-[8px] tracking-widest flex items-center justify-center gap-1 hover:bg-red-500/20 transition-all"
                            title="Удалить запись"
                          >
                            <Trash2 size={10} /> Удалить
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-20 rounded-[4rem] bg-white/[0.02] border border-dashed border-white/10 text-center space-y-5">
                    <Film className="w-16 h-16 text-white/5 mx-auto" />
                    <p className="text-xs font-black uppercase tracking-widest text-white/20">В архиве пока нет сохраненных записей суфлёра</p>
                  </div>
                )
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <StrategistChat projectId="" userId={profile?.id || ''} context="studio" locale={locale} />

      {/* Decorative Blur Assets */}
      <div className="fixed top-1/4 -right-64 w-[800px] h-[800px] bg-purple-600/10 blur-[200px] pointer-events-none -z-10 animate-pulse" />
      <div className="fixed bottom-1/4 -left-64 w-[800px] h-[800px] bg-cyan-600/10 blur-[200px] pointer-events-none -z-10 animate-pulse [animation-delay:2s]" />
      
      <PremiumLimitModal 
        isOpen={!!error}
        onClose={() => setError(null)}
        title={locale === 'ru' ? 'Сбой Системы' : 'System Notice'}
        description={error || ''}
        advice={locale === 'ru' ? 'Проверьте соединение или обновите сессию.' : 'Check connection or refresh session.'}
        type="error"
        locale={locale}
      />
    </div>
  );
}
