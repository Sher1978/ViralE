'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import { 
  Dna, Brain, Scissors, Video, Download, 
  Monitor, FileVideo, RefreshCw, Type, Trash2 
} from 'lucide-react';
import { useRouter } from '@/navigation';
import { PremiumLimitModal } from '@/components/ui/PremiumLimitModal';
import { useAppData } from '@/components/providers/AppDataProvider';

interface StudioSidebarProps {
  activeTab: 'concept' | 'teleprompter' | 'assembly' | 'auto_montage' | 'knowledge' | 'assets' | 'branch' | 'script_editor';
  setActiveTab: (tab: any) => void;
  cameraStream: MediaStream | null;
  isRecordingVideo: boolean;
  recordingTime: number;
  facingMode: 'user' | 'environment';
  videoResolution: string;
  videoDevices: any[];
  audioDevices: any[];
  selectedVideoDeviceId: string;
  selectedAudioDeviceId: string;
  initCamera: () => Promise<MediaStream | null>;
  stopCamera: () => void;
  flipCamera?: () => void;
  setFacingMode: (mode: any) => void;
  setIsVideoMirrored: (mirrored: boolean) => void;
  isVideoMirrored: boolean;
  setVideoResolution: (res: any) => void;
  setSelectedVideoDeviceId: (id: string) => void;
  setSelectedAudioDeviceId: (id: string) => void;
  useCustomScript: boolean;
  setUseCustomScript: (use: boolean) => void;
  customScript: string;
  setCustomScript: (script: string) => void;
  manifest: any;
  isMirrored: boolean;
  setIsMirrored: (mirrored: boolean) => void;
  scrollSpeed: number;
  setScrollSpeed: (speed: number) => void;
  prompterWidth: number;
  setPrompterWidth: (width: number) => void;
  textSize: 'sm' | 'md' | 'lg';
  setTextSize: (size: any) => void;
  scriptOpacity: number;
  setScriptOpacity: (opacity: number) => void;
  t: (key: string, data?: any) => string;
  currentProfile: any;
}

export const StudioSidebar = React.memo(({
  activeTab,
  setActiveTab,
  cameraStream,
  isRecordingVideo,
  facingMode,
  videoResolution,
  videoDevices,
  audioDevices,
  selectedVideoDeviceId,
  selectedAudioDeviceId,
  initCamera,
  stopCamera,
  flipCamera,
  setFacingMode,
  setIsVideoMirrored,
  isVideoMirrored,
  setVideoResolution,
  setSelectedVideoDeviceId,
  setSelectedAudioDeviceId,
  useCustomScript,
  setUseCustomScript,
  customScript,
  setCustomScript,
  manifest,
  isMirrored,
  setIsMirrored,
  scrollSpeed,
  setScrollSpeed,
  prompterWidth,
  setPrompterWidth,
  textSize,
  setTextSize,
  scriptOpacity,
  setScriptOpacity,
  t,
  currentProfile,
}: StudioSidebarProps) => {
  const router = useRouter();
  const { id: projectId } = useParams() as { id: string };
  const { hasStrategistAccess, hasLabAccess } = useAppData();
  const isLab = hasLabAccess || currentProfile?.tier === 'scale' || currentProfile?.tier === 'superadmin';
  const [show4kModal, setShow4kModal] = React.useState(false);

  return (
    <aside className="hidden lg:flex w-80 bg-[#0a0a14] border-r border-white/5 flex-col z-20 shadow-2xl">
      <div className="p-8 border-b border-white/5 flex items-center justify-between">
        <h1 className={`text-sm font-black tracking-[0.2em] uppercase italic text-white flex items-center gap-3 ${hasStrategistAccess ? 'animate-[pulse_3s_ease-in-out_infinite]' : ''}`}>
           <div className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
           Viral<span className="text-purple-500">E</span>
        </h1>
        {currentProfile?.tier === 'premium' && (
           <div className="px-2 py-0.5 rounded-lg bg-yellow-500/10 border border-yellow-500/20 text-[7px] font-black text-yellow-500 uppercase tracking-widest">PRO</div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 custom-scrollbar space-y-8">
        {/* Production Mode Switcher */}
        <div className="space-y-4">
          <label className="text-[9px] font-black uppercase text-white/30 tracking-widest ml-1">Production Pipeline</label>
          <div className="grid grid-cols-1 gap-2">
            {[
              { id: 'script_editor', icon: Brain, label: '1. Тема и Сценарий', desc: 'Смыслы и текст ролика' },
              { id: 'teleprompter', icon: Video, label: '2. Телесуфлёр', desc: 'Запись с камеры' },
              { id: 'assembly', icon: Scissors, label: '3. Автомонтаж', desc: 'Субтитры CC и B-Roll' },
              { id: 'auto_montage', icon: Type, label: '3.5 AI Скилл-Монтаж', desc: 'HyperFrames + Ваши скиллы' },
              ...(isLab ? [
                { id: 'branch', icon: Monitor, label: '🧪 AI Lab (Beta)', desc: 'Face Swap, Аватары, Карусели' },
                { id: 'assets', icon: Download, label: '4. Дистрибуция 🧪', desc: 'Посты и Обложки' },
                { id: 'knowledge', icon: Dna, label: 'Shadow Analytics 🧪', desc: 'Настройка ДНК' }
              ] : [])
            ].map((tab) => (
              <button 
                key={tab.id}
                onClick={() => {
                  if (tab.id === 'concept') {
                    router.push(`/app/projects/new/script?projectId=${projectId}`);
                  } else {
                    setActiveTab(tab.id);
                  }
                }}
                className={`flex items-center gap-4 p-4 rounded-xl border transition-colors text-left ${
                  activeTab === tab.id || 
                  (tab.id === 'branch' && ['branch', 'script_editor', 'teleprompter', 'heygen_avatar'].includes(activeTab))
                    ? 'bg-purple-600 border-purple-500 text-white' 
                    : 'bg-white/5 border-white/5 text-white/40 hover:bg-white/10'
                }`}
              >
                <div className="p-2 rounded-xl bg-white/5">
                  <tab.icon size={20} />
                </div>
                <div className="flex flex-col">
                  <span className="text-[10px] font-black uppercase tracking-widest">{tab.label}</span>
                  <span className="text-[7px] font-bold opacity-40 uppercase">{tab.desc}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {activeTab === 'teleprompter' && (
          <div className="space-y-8 animate-in fade-in slide-in-from-left-4 duration-500">
             {/* Studio Dashboard for Teleprompter */}
             <div className="space-y-4">
                <div className="flex items-center justify-between ml-1">
                  <label className="text-[9px] font-black uppercase text-white/30 tracking-widest">Hardware Suite</label>
                  <div className="flex items-center gap-2">
                    {cameraStream ? (
                      <button 
                        onClick={stopCamera}
                        className="px-3 py-1 rounded-lg bg-red-500/10 text-red-500 text-[8px] font-black uppercase border border-red-500/20"
                      >
                        Disable
                      </button>
                    ) : (
                      <button 
                        onClick={initCamera}
                        className="px-3 py-1 rounded-lg bg-green-500/10 text-green-500 text-[8px] font-black uppercase border border-green-500/20"
                      >
                        Enable
                      </button>
                    )}
                  </div>
                </div>
                
                {cameraStream && (
                  <div className="space-y-3 animate-in fade-in slide-in-from-top-1">
                    <div className="grid grid-cols-2 gap-2">
                      <button 
                         onClick={() => {
                           if (flipCamera) flipCamera();
                           else {
                             setFacingMode(facingMode === 'user' ? 'environment' : 'user');
                             setSelectedVideoDeviceId('');
                             setTimeout(initCamera, 100);
                           }
                         }}
                         className="py-3 rounded-lg border border-white/5 bg-white/5 text-[8px] font-black uppercase text-white/40 hover:text-white hover:bg-white/10 transition-all flex items-center justify-center gap-2 shadow-inner"
                      >
                         <RefreshCw size={10} /> Flip Lens
                      </button>
                      <button 
                         onClick={() => setIsVideoMirrored(!isVideoMirrored)}
                         className={`py-3 rounded-lg border transition-all text-[8px] font-black uppercase flex items-center justify-center gap-2 ${isVideoMirrored ? 'bg-purple-500/10 border-purple-500/20 text-purple-400 shadow-lg shadow-purple-500/10' : 'bg-white/5 border-white/5 text-white/40 shadow-inner'}`}
                      >
                         {isVideoMirrored ? 'Mirror ON' : 'Mirror OFF'}
                      </button>
                    </div>

                    {/* Camera Selector */}
                    <div className="space-y-1">
                       <label className="text-[7px] font-black uppercase text-white/20 tracking-widest ml-1">Video Source</label>
                       <select 
                         value={selectedVideoDeviceId}
                         onChange={(e) => { setSelectedVideoDeviceId((e.target as any).value); setTimeout(initCamera, 100); }}
                         className="w-full bg-white/5 border border-white/10 rounded-lg py-2 px-2 text-[9px] text-white/80 focus:outline-none focus:border-purple-500/50"
                       >
                         {videoDevices.map(d => (
                           <option key={d.deviceId} value={d.deviceId} className="bg-[#0a0a14]">{d.label || `Camera ${d.deviceId.slice(0, 5)}`}</option>
                         ))}
                       </select>
                    </div>

                    {/* Mic Selector */}
                    <div className="space-y-1">
                       <label className="text-[7px] font-black uppercase text-white/20 tracking-widest ml-1">Audio Source</label>
                       <select 
                         value={selectedAudioDeviceId}
                         onChange={(e) => { setSelectedAudioDeviceId((e.target as any).value); setTimeout(initCamera, 100); }}
                         className="w-full bg-white/5 border border-white/10 rounded-lg py-2 px-2 text-[9px] text-white/80 focus:outline-none focus:border-purple-500/50"
                       >
                         {audioDevices.map(d => (
                           <option key={d.deviceId} value={d.deviceId} className="bg-[#0a0a14]">{d.label || `Mic ${d.deviceId.slice(0, 5)}`}</option>
                         ))}
                       </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[7px] font-black uppercase text-white/20 tracking-widest ml-1">Resolution</label>
                      <div className="grid grid-cols-4 gap-1">
                        {(['360p', '720p', '1080p', '4k'] as const).map(res => {
                          const isLocked = res === '4k' && currentProfile?.tier !== 'pro' && currentProfile?.tier !== 'scale' && currentProfile?.tier !== 'premium' && currentProfile?.tier !== 'superadmin';
                          return (
                            <button 
                              key={res}
                              onClick={() => { 
                                if (isLocked) {
                                  setShow4kModal(true);
                                  return;
                                }
                                setVideoResolution(res); 
                                setTimeout(initCamera, 100); 
                              }}
                              className={`py-2 rounded-lg text-[8px] font-black uppercase border transition-all flex items-center justify-center gap-1 ${videoResolution === res ? 'bg-purple-500/20 border-purple-500/40 text-purple-400 shadow-lg shadow-purple-500/10' : 'bg-white/5 border-white/5 text-white/40 hover:bg-white/10'} ${isLocked ? 'opacity-40 hover:opacity-80 bg-black/20' : ''}`}
                            >
                              {res}
                              {isLocked && <Trash2 size={8} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
             </div>

             {/* Script Mode Switcher */}
             <div className="space-y-4">
                <label className="text-[9px] font-black uppercase text-white/30 tracking-widest ml-1">Script Source</label>
                <div className="grid grid-cols-2 gap-2">
                  <button 
                    onClick={() => setUseCustomScript(false)}
                    className={`py-3 rounded-xl border text-[9px] font-black uppercase transition-all ${!useCustomScript ? 'bg-purple-600 border-purple-500 text-white shadow-lg shadow-purple-500/20' : 'bg-white/5 border-white/5 text-white/40'}`}
                  >
                    AI Script
                  </button>
                  <button 
                    onClick={() => setUseCustomScript(true)}
                    className={`py-3 rounded-xl border text-[9px] font-black uppercase transition-all ${useCustomScript ? 'bg-purple-600 border-purple-500 text-white shadow-lg shadow-purple-500/20' : 'bg-white/5 border-white/5 text-white/40'}`}
                  >
                    Custom
                  </button>
                </div>
              </div>

             {/* Script Settings */}
             <div className="space-y-6">
                <div className="space-y-4">
                  <span className="text-[9px] font-black uppercase text-white/30 tracking-widest">{t('teleprompter.scrollPace')}</span>
                  <input 
                    type="range" min="0" max="20" step="0.5"
                    value={scrollSpeed}
                    onChange={(e) => setScrollSpeed(Number((e.target as any).value))}
                    className="w-full accent-purple-500 h-1 bg-white/5 rounded-lg appearance-none cursor-pointer" 
                  />
                </div>

                <div className="space-y-4">
                  <span className="text-[9px] font-black uppercase text-white/30 tracking-widest">Viewport Width</span>
                  <input 
                    type="range" min="400" max="1200" step="10"
                    value={prompterWidth}
                    onChange={(e) => setPrompterWidth(Number((e.target as any).value))}
                    className="w-full accent-blue-500 h-1 bg-white/5 rounded-lg appearance-none cursor-pointer" 
                  />
                </div>

                <div className="space-y-4">
                  <span className="text-[9px] font-black uppercase text-white/30 tracking-widest">{t('teleprompter.textSize')}</span>
                  <div className="flex gap-2">
                    {(['sm', 'md', 'lg'] as const).map(size => (
                      <button 
                        key={size}
                        onClick={() => setTextSize(size)}
                        className={`flex-1 py-3 rounded-xl flex items-center justify-center text-[11px] transition-all border ${textSize === size ? 'bg-purple-500 border-purple-500 font-black text-white' : 'bg-white/5 border-white/10 text-white/40'}`}
                      >
                        {size.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
             </div>
          </div>
        )}
      </div>

      <div className="mt-auto pt-6 border-t border-white/5 p-8">
        <p className="text-[7px] font-bold text-center text-white/5 uppercase tracking-[0.4em]">Viral Engine v3.2</p>
      </div>
      <PremiumLimitModal
        isOpen={show4kModal}
        onClose={() => setShow4kModal(false)}
        title="Запись в 4K Ultra HD"
        description="Запись видео в разрешении 4K Ultra HD доступна на тарифах Pro и Scale. Перейдите на тариф Pro для максимального разрешения камеры."
        type="tier_upgrade"
        locale="ru"
        returnUrl={typeof window !== 'undefined' ? (window.location.pathname + window.location.search) : undefined}
      />
    </aside>
  );
}, (prev, next) => {
  // Custom comparison to ignore props that change too frequently but don't affect UI
  // or are complex objects that don't change meaningfully.
  // We specifically want to avoid re-renders if recordingTime (removed) or other non-visual props change in parent.
  return (
    prev.activeTab === next.activeTab &&
    prev.cameraStream === next.cameraStream &&
    prev.isRecordingVideo === next.isRecordingVideo &&
    prev.facingMode === next.facingMode &&
    prev.videoResolution === next.videoResolution &&
    prev.selectedVideoDeviceId === next.selectedVideoDeviceId &&
    prev.selectedAudioDeviceId === next.selectedAudioDeviceId &&
    prev.useCustomScript === next.useCustomScript &&
    prev.customScript === next.customScript &&
    prev.isMirrored === next.isMirrored &&
    prev.scrollSpeed === next.scrollSpeed &&
    prev.prompterWidth === next.prompterWidth &&
    prev.textSize === next.textSize &&
    prev.scriptOpacity === next.scriptOpacity &&
    prev.currentProfile === next.currentProfile &&
    prev.manifest === next.manifest
  );
});
