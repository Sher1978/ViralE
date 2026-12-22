import React, { useState, useEffect, useCallback } from 'react';
import { AbsoluteFill, Sequence, Video, useCurrentFrame, useVideoConfig, spring, interpolate, Easing } from 'remotion';
import { RemotionArchitectCutSheet, BRollElement, CameraCut, DynamicThemeConfig } from '@/lib/types/remotionArchitect';
import { TweetCard } from './elements/TweetCard';
import { ListOverlay } from './elements/ListOverlay';
import { Icon3D } from './elements/Icon3D';
import { KineticQuote } from './components/new/KineticQuote';
import { GlassmorphicChart } from './components/new/GlassmorphicChart';
import { StatCallout } from './elements/StatCallout';
import { ComparisonCard } from './elements/ComparisonCard';

function getCutRestingState(cut: CameraCut): {
  scale: number;
  tx: number;
  ty: number;
  clipPath: string;
  borderRadius: string;
  shadow: boolean;
} {
  if (cut.action === 'micro_zoom') {
    return { scale: cut.targetScale || 1.04, tx: 0, ty: 0, clipPath: 'inset(0% 0% 0% 0% round 0px)', borderRadius: '0px', shadow: false };
  }
  if (cut.action === 'punch_zoom') {
    return { scale: cut.targetScale || 1.09, tx: 0, ty: 0, clipPath: 'inset(0% 0% 0% 0% round 0px)', borderRadius: '0px', shadow: false };
  }
  if (cut.action === 'scale_to_circle') {
    // Render as a crisp 1:1 rounded square Bento card (never a stretched 9:16 oval)
    return { scale: 0.92, tx: -18, ty: 26, clipPath: 'inset(24% 8% 36% 8% round 42px)', borderRadius: '42px', shadow: true };
  }
  if (cut.action === 'move_left') {
    return { scale: 0.96, tx: -14, ty: 18, clipPath: 'inset(18% 6% 34% 6% round 34px)', borderRadius: '34px', shadow: true };
  }
  if (cut.action === 'pip_right') {
    return { scale: 0.92, tx: 18, ty: 26, clipPath: 'inset(24% 8% 36% 8% round 42px)', borderRadius: '42px', shadow: true };
  }
  if (cut.action === 'split_screen') {
    return { scale: 0.96, tx: 0, ty: 22, clipPath: 'inset(0% 2% 48% 2% round 28px)', borderRadius: '28px', shadow: true };
  }
  return { scale: 1.0, tx: 0, ty: 0, clipPath: 'inset(0% 0% 0% 0% round 0px)', borderRadius: '0px', shadow: false };
}

function resolveCameraStyle(cameraCuts: CameraCut[], frame: number, fps: number): React.CSSProperties {
  const baseStyle: React.CSSProperties = {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    objectPosition: 'center 20%',
    transformOrigin: 'center 28%',
    willChange: 'transform, clip-path',
    transform: 'scale(1) translate(0%, 0%)',
    clipPath: 'inset(0% 0% 0% 0% round 0px)',
    borderRadius: '0px',
  };

  if (!cameraCuts.length) return baseStyle;

  const sorted = [...cameraCuts].sort((a, b) => a.startFrame - b.startFrame);
  const activeIdx = sorted.findIndex(
    (c) => frame >= c.startFrame && frame < c.startFrame + Math.max(1, c.durationFrames)
  );

  if (activeIdx === -1) {
    // Between cuts: hold smoothly at the last zoom scale if recent, or gently breathe toward 1.0
    const prev = [...sorted].reverse().find((c) => frame >= c.startFrame + Math.max(1, c.durationFrames));
    if (!prev) return baseStyle;
    const prevEnd = prev.startFrame + Math.max(1, prev.durationFrames);
    const prevState = getCutRestingState(prev);
    const settleProgress = Math.min(1, Math.max(0, (frame - prevEnd) / Math.max(8, Math.round(fps * 0.45))));
    const eased = Easing.inOut(Easing.cubic)(settleProgress);
    const scale = interpolate(eased, [0, 1], [prevState.scale, 1.0]);
    const tx = interpolate(eased, [0, 1], [prevState.tx, 0]);
    const ty = interpolate(eased, [0, 1], [prevState.ty, 0]);
    return {
      ...baseStyle,
      transform: `scale(${scale.toFixed(4)}) translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%)`,
      clipPath: settleProgress < 0.99 ? prevState.clipPath : 'inset(0% 0% 0% 0% round 0px)',
    };
  }

  const activeCut = sorted[activeIdx];
  const prevCut = activeIdx > 0 ? sorted[activeIdx - 1] : null;
  const fromScale =
    prevCut && (prevCut.action === 'micro_zoom' || prevCut.action === 'punch_zoom')
      ? Math.min(1.12, Math.max(1.0, prevCut.targetScale || 1.04))
      : 1.0;

  const cutProgress = Math.max(0, frame - activeCut.startFrame);
  const durationFr = Math.max(1, activeCut.durationFrames || Math.round(fps * 3));
  const target = getCutRestingState(activeCut);

  if (activeCut.action === 'micro_zoom') {
    const startS = Math.abs(fromScale - target.scale) < 0.01 ? 1.0 : fromScale;
    const t = interpolate(cutProgress, [0, durationFr], [0, 1], { extrapolateRight: 'clamp' });
    const eased = Easing.inOut(Easing.sin)(t);
    const microScale = interpolate(eased, [0, 1], [startS, target.scale]);
    return {
      ...baseStyle,
      transform: `scale(${microScale.toFixed(4)}) translate(0%, 0%)`,
    };
  }

  // Overdamped smooth spring — zero bounce/jitter on speaker face
  const spr = spring({
    frame: cutProgress,
    fps,
    config: { mass: 0.95, damping: 22, stiffness: 140 },
  });

  if (activeCut.action === 'punch_zoom') {
    const scale = interpolate(spr, [0, 1], [fromScale, target.scale]);
    // Gentle exit blend over last 12 frames so next cut never snaps
    const remaining = durationFr - cutProgress;
    const exitBlend = remaining < 12 ? interpolate(remaining, [0, 12], [0, 1], { extrapolateLeft: 'clamp' }) : 1;
    const finalScale = interpolate(exitBlend, [0, 1], [Math.max(1.02, fromScale), scale]);
    return {
      ...baseStyle,
      transform: `scale(${finalScale.toFixed(4)}) translate(0%, 0%)`,
    };
  }

  // Smooth rounded frame transition for scale_to_circle / move_left / pip_right / split_screen
  const scale = interpolate(spr, [0, 1], [fromScale, target.scale]);
  const tx = interpolate(spr, [0, 1], [0, target.tx]);
  const ty = interpolate(spr, [0, 1], [0, target.ty]);

  return {
    ...baseStyle,
    transform: `scale(${scale.toFixed(4)}) translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%)`,
    clipPath: target.clipPath,
    borderRadius: target.borderRadius,
    boxShadow: target.shadow ? '0 24px 60px rgba(0,0,0,0.45)' : 'none',
  };
}

export interface ViraliCompositionProps {
  speakerVideoUrl: string;
  cutSheet: RemotionArchitectCutSheet;
  subtitles?: Array<{ start?: number; end?: number; text?: string; word?: string }>;
  onSelectElement?: (elementId: string) => void;
  selectedElementId?: string | null;
}

export const ViraliArchitectComposition: React.FC<ViraliCompositionProps> = ({
  speakerVideoUrl,
  cutSheet,
  subtitles = [],
  onSelectElement,
  selectedElementId
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Resilient video source state with auto-proxy fallback on browser playback error
  const [activeVideoSrc, setActiveVideoSrc] = useState<string>(speakerVideoUrl || '');
  const [hasPlaybackError, setHasPlaybackError] = useState<boolean>(false);

  useEffect(() => {
    setActiveVideoSrc(speakerVideoUrl || '');
    setHasPlaybackError(false);
  }, [speakerVideoUrl]);

  const handleVideoError = useCallback((err: Error) => {
    console.warn('[ViraliArchitectComposition] Video playback error caught by Remotion:', err?.message || err);
    // If original source was external and not yet proxied, try our server proxy
    if (activeVideoSrc && !activeVideoSrc.includes('/api/media/proxy') && activeVideoSrc.startsWith('http')) {
      console.log('[ViraliArchitectComposition] Retrying speaker video via /api/media/proxy...');
      setActiveVideoSrc(`/api/media/proxy?url=${encodeURIComponent(speakerVideoUrl)}`);
    } else {
      // Both direct and proxy failed or unavailable, fallback gracefully to placeholder
      setHasPlaybackError(true);
    }
  }, [activeVideoSrc, speakerVideoUrl]);

  const cameraCuts = cutSheet?.cameraCuts || [];
  const bRollElements = cutSheet?.bRollElements || [];
  const globalJitter = cutSheet?.renderSettings?.globalJitter || 0.25;
  const includeSubtitles = cutSheet?.renderSettings?.includeSubtitles === true;
  const dynamicTheme = cutSheet?.renderSettings?.dynamicTheme;

  // 1. Непрерывная плавная трансформация кадра спикера (без CSS transition и без овала)
  const videoStyle = resolveCameraStyle(cameraCuts, frame, fps);
  const bgPrimary = dynamicTheme?.palette?.backgroundPrimary || '#090D16';
  const bgSecondary = dynamicTheme?.palette?.backgroundSecondary || '#0F172A';
  const isLightTheme = dynamicTheme?.themeMode === 'light';

  // Active subtitle for current frame if enabled
  const currentTimeSec = frame / fps;
  const activeSub = includeSubtitles
    ? subtitles.find((s) => {
        const start = s.start ?? 0;
        const end = s.end ?? start + 1.5;
        return currentTimeSec >= start && currentTimeSec <= end;
      })
    : null;

  return (
    <AbsoluteFill
      className="overflow-hidden font-sans"
      style={{ background: `linear-gradient(180deg, ${bgPrimary} 0%, ${bgSecondary} 100%)` }}
    >
      {/* СЛОЙ 0: Видео спикера с плавной трансформацией кадра */}
      <AbsoluteFill className="flex items-center justify-center">
        <div style={videoStyle} className="overflow-hidden w-full h-full">
          {activeVideoSrc && !hasPlaybackError ? (
            <Video
              src={activeVideoSrc}
              className="w-full h-full object-cover"
              style={{ objectPosition: 'center 20%' }}
              onError={handleVideoError}
            />
          ) : (
            <div
              className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-2"
              style={{ backgroundColor: bgPrimary, color: isLightTheme ? '#334155' : '#94A3B8' }}
            >
              <div className="w-10 h-10 rounded-full bg-purple-500/20 flex items-center justify-center text-purple-400 text-lg">
                🎬
              </div>
              <span className="text-[12px] opacity-70 font-medium">
                {hasPlaybackError ? 'Видеопоток спикера временно недоступен' : 'Видео спикера загружается...'}
              </span>
            </div>
          )}
        </div>
      </AbsoluteFill>

      {/* СЛОЙ 1: Динамические инфографические оверлеи Remotion */}
      <AbsoluteFill>
        {bRollElements.map((elem: BRollElement) => {
          const durationFrames = Math.max(1, elem.endFrame - elem.startFrame);
          const isSelected = selectedElementId === elem.id;

          return (
            <Sequence
              key={elem.id}
              from={elem.startFrame}
              durationInFrames={durationFrames}
            >
              <div
                onClick={() => onSelectElement?.(elem.id)}
                className={`w-full h-full relative cursor-pointer ${
                  isSelected ? 'ring-4 ring-purple-500 rounded-3xl' : ''
                }`}
              >
                <RenderElement element={elem} globalJitter={globalJitter} theme={dynamicTheme} />
              </div>
            </Sequence>
          );
        })}
      </AbsoluteFill>

      {/* СЛОЙ 2: Опциональные субтитры (только если включены в настройках Motion) */}
      {includeSubtitles && activeSub && (
        <AbsoluteFill className="flex items-center justify-end pb-24 pointer-events-none">
          <div className="px-6 py-2.5 rounded-2xl bg-black/80 border border-white/20 text-white font-black text-xl tracking-wide uppercase shadow-2xl">
            {activeSub.text || activeSub.word}
          </div>
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};

const RenderElement: React.FC<{ element: BRollElement; globalJitter: number; theme?: DynamicThemeConfig }> = ({ element, globalJitter, theme }) => {
  switch (element.type) {
    case 'kinetic_quote':
      return <KineticQuote props={element.props} visualSeed={element.visualSeed} globalJitter={globalJitter} theme={theme} />;
    case 'glassmorphic_chart':
    case 'chart':
      return <GlassmorphicChart props={element.props} visualSeed={element.visualSeed} globalJitter={globalJitter} theme={theme} />;
    case 'tweet_card':
      return <TweetCard props={element.props} visualSeed={element.visualSeed} globalJitter={globalJitter} theme={theme} />;
    case 'list':
      return <ListOverlay props={element.props} visualSeed={element.visualSeed} globalJitter={globalJitter} theme={theme} />;
    case '3d_icon':
      return <Icon3D props={element.props} visualSeed={element.visualSeed} globalJitter={globalJitter} theme={theme} />;
    case 'stat_callout':
      return <StatCallout props={element.props} visualSeed={element.visualSeed} globalJitter={globalJitter} theme={theme} />;
    case 'comparison_card':
      return <ComparisonCard props={element.props} visualSeed={element.visualSeed} globalJitter={globalJitter} theme={theme} />;
    default:
      return null;
  }
};
