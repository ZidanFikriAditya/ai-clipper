import React, { useRef, useState, useEffect } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Maximize2,
  Download,
  FileText,
  Sparkles,
  Layers,
  Smartphone,
  Monitor,
} from 'lucide-react';
import { ViralClip, RenderedClipInfo } from '../types';

interface StudioPlayerProps {
  clip: ViralClip | null;
  renderedInfo: RenderedClipInfo | null;
  aspectRatio: '16:9' | '9:16';
  onRenderCurrent: () => void;
  isRendering: boolean;
}

export const StudioPlayer: React.FC<StudioPlayerProps> = ({
  clip,
  renderedInfo,
  aspectRatio,
  onRenderCurrent,
  isRendering,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isLooping, setIsLooping] = useState(true);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      setIsPlaying(false);
    }
  }, [renderedInfo?.videoUrl]);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const handleTimeUpdate = () => {
    if (videoRef.current) {
      setCurrentTime(videoRef.current.currentTime);
      setDuration(videoRef.current.duration || clip?.duration || 0);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value);
    if (videoRef.current) {
      videoRef.current.currentTime = time;
      setCurrentTime(time);
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = !isMuted;
    setIsMuted(!isMuted);
  };

  const toggleFullscreen = () => {
    if (videoRef.current) {
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else {
        videoRef.current.requestFullscreen();
      }
    }
  };

  const formatTime = (secs: number) => {
    if (isNaN(secs)) return '00:00.0';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    const ms = Math.floor((secs % 1) * 10);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms}`;
  };

  const isVertical = aspectRatio === '9:16';

  return (
    <div className="bg-studio-canvas border border-studio-subtle rounded-xl p-5 shadow-studio-md flex flex-col justify-between">
      {/* Top Monitor Bar */}
      <div className="flex items-center justify-between pb-3 border-b border-studio-subtle">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-studio-tally animate-pulse" />
          <span className="text-xs font-mono uppercase text-studio-muted">Studio Monitor</span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-studio-surface border border-studio-subtle text-studio-text flex items-center gap-1">
            {isVertical ? <Smartphone className="w-3 h-3 text-studio-gold" /> : <Monitor className="w-3 h-3 text-studio-cyan" />}
            <span>{isVertical ? '9:16 VERTICAL (1080×1920)' : '16:9 LANDSCAPE (1920×1080)'}</span>
          </span>
        </div>

        {clip && (
          <div className="flex items-center gap-1.5 text-xs font-mono text-studio-gold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Score: {clip.viral_score}/100</span>
          </div>
        )}
      </div>

      {/* Viewport Frame */}
      <div className="my-4 flex items-center justify-center min-h-[380px] bg-studio-bg rounded-lg border border-studio-subtle/60 p-2 relative overflow-hidden">
        {renderedInfo ? (
          <div
            className={`relative rounded-md overflow-hidden bg-black shadow-studio-lg flex items-center justify-center transition-all ${
              isVertical ? 'w-[280px] sm:w-[320px] aspect-[9/16]' : 'w-full aspect-video'
            }`}
          >
            <video
              ref={videoRef}
              src={renderedInfo.videoUrl}
              onTimeUpdate={handleTimeUpdate}
              onEnded={() => {
                if (!isLooping) setIsPlaying(false);
              }}
              loop={isLooping}
              playsInline
              className="w-full h-full object-contain cursor-pointer"
              onClick={togglePlay}
            />

            {/* Subtitle & Aspect indicator tag overlay */}
            <div className="absolute top-2.5 left-2.5 pointer-events-none">
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-black/70 backdrop-blur-md text-studio-gold border border-studio-gold/30 uppercase">
                {renderedInfo.style} Subtitles
              </span>
            </div>

            {/* Play Overlay Button if paused */}
            {!isPlaying && (
              <button
                onClick={togglePlay}
                className="absolute inset-0 flex items-center justify-center bg-black/40 hover:bg-black/30 transition-all group"
              >
                <div className="w-14 h-14 rounded-full bg-studio-tally/90 group-hover:scale-110 group-hover:bg-studio-tally text-white flex items-center justify-center shadow-tally-glow transition-all pl-1">
                  <Play className="w-6 h-6 fill-current" />
                </div>
              </button>
            )}
          </div>
        ) : clip ? (
          <div className="text-center p-8 max-w-md space-y-4">
            <div className="w-12 h-12 rounded-xl bg-studio-surface border border-studio-subtle flex items-center justify-center mx-auto text-studio-gold">
              <Layers className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-studio-text mb-1">{clip.title}</h4>
              <p className="text-xs text-studio-muted font-mono">
                Duration: {clip.duration}s · Timecode: {formatTime(clip.start_time)} - {formatTime(clip.end_time)}
              </p>
            </div>
            <button
              onClick={onRenderCurrent}
              disabled={isRendering}
              className="px-5 py-2.5 rounded-lg bg-studio-tally hover:bg-red-600 text-white text-xs font-bold font-mono uppercase tracking-wider shadow-tally-glow transition-all flex items-center justify-center gap-2 mx-auto disabled:opacity-50"
            >
              {isRendering ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Rendering & Burning Subtitles...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Render {aspectRatio} Clip Now</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="text-center text-studio-muted py-12 font-mono text-xs">
            Ingest a YouTube URL or select a sample to load video into studio monitor
          </div>
        )}
      </div>

      {/* Video Player Controls (only when rendered) */}
      {renderedInfo && (
        <div className="space-y-3 pt-2">
          {/* Scrubber slider */}
          <div className="space-y-1">
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.05}
              value={currentTime}
              onChange={handleSeek}
              className="w-full h-1.5 bg-studio-surface rounded-lg appearance-none cursor-pointer accent-studio-gold"
            />
            <div className="flex items-center justify-between text-[11px] font-mono text-studio-muted">
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <button
                onClick={togglePlay}
                className="w-8 h-8 rounded-md bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-studio-text flex items-center justify-center transition-colors"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current pl-0.5" />}
              </button>

              <button
                onClick={() => {
                  if (videoRef.current) {
                    videoRef.current.currentTime = 0;
                    videoRef.current.play();
                    setIsPlaying(true);
                  }
                }}
                className="w-8 h-8 rounded-md bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-studio-muted hover:text-studio-text flex items-center justify-center transition-colors"
                title="Restart"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={toggleMute}
                className="w-8 h-8 rounded-md bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-studio-muted hover:text-studio-text flex items-center justify-center transition-colors"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                onClick={() => setIsLooping(!isLooping)}
                className={`px-2 py-1 rounded text-[11px] font-mono border transition-colors ${
                  isLooping
                    ? 'bg-studio-gold/10 border-studio-gold/40 text-studio-gold'
                    : 'bg-studio-surface border-studio-subtle text-studio-muted'
                }`}
                title="Loop playback"
              >
                LOOP
              </button>
            </div>

            {/* Direct Downloads */}
            <div className="flex items-center gap-2">
              <a
                href={renderedInfo.videoUrl}
                download
                className="px-3 py-1.5 rounded-lg bg-studio-gold hover:bg-amber-400 text-black font-bold text-xs flex items-center gap-1.5 shadow-gold-glow transition-all active:scale-95"
                title="Download finalized MP4 with burnt kinetic subtitles"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download MP4</span>
              </a>

              <a
                href={renderedInfo.srtUrl}
                download
                className="p-1.5 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-studio-muted hover:text-studio-text text-xs transition-colors"
                title="Download SRT Captions"
              >
                <FileText className="w-4 h-4" />
              </a>

              <button
                onClick={toggleFullscreen}
                className="p-1.5 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-studio-muted hover:text-studio-text text-xs transition-colors"
                title="Fullscreen"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
