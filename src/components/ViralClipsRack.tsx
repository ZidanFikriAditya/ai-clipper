import React, { useState } from 'react';
import {
  Sparkles,
  Scissors,
  Check,
  Copy,
  Clock,
  Play,
  Share2,
  TrendingUp,
} from 'lucide-react';
import { ViralClip, RenderedClipInfo } from '../types';

interface ViralClipsRackProps {
  clips: ViralClip[];
  activeClipId: string | null;
  onSelectClip: (clip: ViralClip) => void;
  renderedClips: Record<string, RenderedClipInfo>;
  onRenderClip: (clipId: string) => void;
  onAddCustomClip?: (startSec: number, endSec: number, title?: string) => Promise<void>;
  renderingClipId: string | null;
  renderProgress?: number;
  renderStage?: string;
  videoDuration?: number;
  aspectRatio: '16:9' | '9:16';
  cropMode: 'blur' | 'center';
  subtitleStyle: any;
  splitMode?: boolean;
  gameplayCropMode?: 'blur' | 'center';
  customPrompt?: string;
  targetDuration?: string;
}

export const ViralClipsRack: React.FC<ViralClipsRackProps> = ({
  clips,
  activeClipId,
  onSelectClip,
  renderedClips,
  onRenderClip,
  onAddCustomClip,
  renderingClipId,
  renderProgress,
  renderStage,
  videoDuration,
  aspectRatio,
  cropMode,
  subtitleStyle,
  splitMode = false,
  gameplayCropMode = 'blur',
  customPrompt,
  targetDuration,
}) => {
  const [copiedClipId, setCopiedClipId] = useState<string | null>(null);
  const [showCustomRange, setShowCustomRange] = useState(false);
  const [customStart, setCustomStart] = useState('00:00');
  const [customEnd, setCustomEnd] = useState('01:00');
  const [customTitle, setCustomTitle] = useState('');
  const [isSubmittingCustom, setIsSubmittingCustom] = useState(false);
  const [customError, setCustomError] = useState('');

  const parseInputTime = (str: string): number | null => {
    str = str.trim();
    if (/^\d+(\.\d+)?$/.test(str)) return parseFloat(str);
    const parts = str.split(':').map((p) => parseFloat(p));
    if (parts.some(isNaN)) return null;
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    return null;
  };

  const handleCreateCustomClip = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError('');
    const s = parseInputTime(customStart);
    const eTime = parseInputTime(customEnd);
    if (s === null || eTime === null) {
      setCustomError('Format waktu tidak valid (gunakan MM:SS atau detik, contoh: 01:30)');
      return;
    }
    if (s < 0 || eTime <= s) {
      setCustomError('Waktu mulai harus lebih kecil dari waktu selesai');
      return;
    }
    if (videoDuration && s >= videoDuration) {
      setCustomError(`Waktu mulai (${formatTime(s)}) melebihi durasi video (${formatTime(videoDuration)})`);
      return;
    }
    setIsSubmittingCustom(true);
    try {
      if (onAddCustomClip) {
        await onAddCustomClip(s, eTime, customTitle);
        setShowCustomRange(false);
        setCustomTitle('');
      }
    } catch (err: any) {
      setCustomError(err.message || 'Gagal menambahkan klip custom');
    } finally {
      setIsSubmittingCustom(false);
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleCopySocial = (clip: ViralClip) => {
    const text = `${clip.title}\n\n"${clip.hook}"\n\n${clip.summary}\n\n${clip.hashtags.join(' ')}`;
    navigator.clipboard.writeText(text);
    setCopiedClipId(clip.id);
    setTimeout(() => setCopiedClipId(null), 2000);
  };

  if (!clips || clips.length === 0) {
    return (
      <div className="bg-studio-canvas border border-studio-subtle rounded-xl p-8 text-center text-studio-muted font-mono text-xs shadow-studio-md">
        No clips extracted yet. Ingest a YouTube URL or select a test sample to analyze viral moments.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-studio-gold" />
          <h3 className="text-sm font-bold text-studio-text tracking-tight">
            AI-Ranked Viral Clips ({clips.length})
          </h3>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowCustomRange(!showCustomRange)}
            className="px-2.5 py-1 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-gold/40 text-studio-gold hover:text-amber-300 text-xs font-mono font-bold flex items-center gap-1.5 transition-all shadow-sm"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>✂️ Potong Menit Sendiri</span>
          </button>
          <span className="text-xs font-mono text-studio-muted hidden md:inline">
            Claude 3.5 Sonnet Analysis · Deepgram Word Sync
          </span>
        </div>
      </div>

      {/* Custom Minute Range Form */}
      {showCustomRange && (
        <form
          onSubmit={handleCreateCustomClip}
          className="p-4 bg-studio-canvas border border-studio-gold/50 rounded-xl space-y-3 shadow-gold-glow animate-in fade-in duration-200"
        >
          <div className="flex items-center justify-between border-b border-studio-subtle pb-2">
            <div className="flex items-center gap-2 text-xs font-bold text-studio-text">
              <Scissors className="w-4 h-4 text-studio-gold" />
              <span>✂️ Potong Rentang Menit Sendiri (Custom Range)</span>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomRange(false)}
              className="text-studio-muted hover:text-studio-text text-xs font-mono px-2 py-0.5 rounded hover:bg-studio-surface"
            >
              Tutup ✕
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-mono text-studio-muted block mb-1">
                Menit Mulai (MM:SS atau detik)
              </label>
              <input
                type="text"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                placeholder="01:30"
                className="w-full px-3 py-2 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold transition-colors"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-studio-muted block mb-1">
                Menit Selesai (MM:SS atau detik)
              </label>
              <input
                type="text"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                placeholder="02:45"
                className="w-full px-3 py-2 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold transition-colors"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-studio-muted block mb-1">
                Judul Klip (Opsional)
              </label>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Momen Pilihan Saya"
                className="w-full px-3 py-2 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold transition-colors"
              />
            </div>
          </div>

          {customError && (
            <div className="text-xs text-red-400 font-mono bg-red-500/10 border border-red-500/20 px-3 py-1.5 rounded-lg">
              {customError}
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] font-mono text-studio-muted">
              {videoDuration ? `Durasi Video: ${formatTime(videoDuration)}` : 'Format: 01:30 atau 90 (detik)'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCustomRange(false)}
                className="px-3 py-1.5 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-xs font-mono text-studio-muted"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingCustom}
                className="px-4 py-1.5 rounded-lg bg-studio-gold text-studio-base hover:bg-amber-400 text-xs font-mono font-bold flex items-center gap-1.5 shadow-gold-glow transition-all"
              >
                {isSubmittingCustom ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-studio-base border-t-transparent rounded-full animate-spin" />
                    <span>Memproses...</span>
                  </>
                ) : (
                  <>
                    <Scissors className="w-3.5 h-3.5" />
                    <span>✂️ Potong & Render Klip Ini</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {(customPrompt || (targetDuration && targetDuration !== 'auto')) && (
        <div className="px-3.5 py-2 rounded-lg bg-studio-gold/10 border border-studio-gold/25 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 font-medium text-studio-gold">
            <Sparkles className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="font-mono text-[10px] uppercase font-bold tracking-wider">Directive:</span>
            <span className="truncate max-w-md text-studio-text">"{customPrompt || 'Default viral focus'}"</span>
          </div>
          {targetDuration && targetDuration !== 'auto' && (
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-studio-surface border border-studio-gold/30 text-studio-gold flex items-center gap-1">
              <Clock className="w-3 h-3" />
              <span>Target: {targetDuration}</span>
            </span>
          )}
        </div>
      )}

      <div className="space-y-3.5">
        {clips.map((clip, index) => {
          const isSplit = Boolean(splitMode);
          const renderKey = isSplit
            ? `${clip.id}_split_${gameplayCropMode}_${subtitleStyle}`
            : `${clip.id}_${aspectRatio}_${cropMode}_${subtitleStyle}`;
          const isRendered = Boolean(renderedClips[renderKey]);
          const isCurrentlyRendering = renderingClipId === clip.id;
          const isSelected = activeClipId === clip.id;

          return (
            <div
              key={clip.id}
              className={`rounded-xl border transition-all p-4 ${
                isSelected
                  ? 'bg-studio-canvas border-studio-gold shadow-gold-glow'
                  : 'bg-studio-canvas/70 border-studio-subtle hover:border-studio-hover'
              }`}
            >
              {/* Header: Rank + Score + Timecode */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-studio-surface border border-studio-subtle font-bold text-studio-muted">
                    #{index + 1}
                  </span>
                  <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-studio-gold/10 border border-studio-gold/30 text-studio-gold font-mono text-xs font-bold">
                    <Sparkles className="w-3 h-3" />
                    <span>Viral Score: {clip.viral_score}/100</span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 text-xs font-mono text-studio-muted bg-studio-surface px-2 py-0.5 rounded border border-studio-subtle">
                  <Clock className="w-3 h-3" />
                  <span>
                    {formatTime(clip.start_time)} → {formatTime(clip.end_time)} ({clip.duration}s)
                  </span>
                </div>
              </div>

              {/* Title & Hook */}
              <h4 className="text-sm font-bold text-studio-text tracking-tight mb-1.5">
                {clip.title}
              </h4>
              <p className="text-xs text-studio-gold/90 font-medium italic mb-2.5 bg-studio-bg/60 p-2 rounded border border-studio-subtle/50">
                "{clip.hook}"
              </p>

              {/* Virality Reason Analysis */}
              <div className="text-xs text-studio-muted mb-3 leading-relaxed">
                <span className="font-bold text-studio-text">Why It Hooks: </span>
                {clip.virality_reason}
              </div>

              {/* Hashtags */}
              <div className="flex flex-wrap gap-1.5 mb-3.5">
                {clip.hashtags.map((tag, i) => (
                  <span
                    key={i}
                    className="text-[11px] font-mono px-2 py-0.5 rounded bg-studio-surface text-studio-cyan border border-studio-cyan/20"
                  >
                    {tag}
                  </span>
                ))}
              </div>

              {/* Bottom Actions Row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-studio-subtle/60">
                <div className="flex items-center gap-2">
                  {isRendered ? (
                    <button
                      onClick={() => onSelectClip(clip)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono transition-all flex items-center gap-1.5 ${
                        isSelected
                          ? 'bg-studio-gold text-black shadow-gold-glow'
                          : 'bg-studio-surface hover:bg-studio-hover text-studio-text border border-studio-subtle'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{isSelected ? 'Loaded in Monitor' : 'Play in Monitor'}</span>
                    </button>
                  ) : isCurrentlyRendering ? (
                    <div className="flex flex-col gap-1.5 min-w-[240px] max-w-sm p-2 bg-studio-surface border border-studio-gold/30 rounded-lg">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-studio-gold font-bold flex items-center gap-1.5 truncate max-w-[170px]">
                          <div className="w-3 h-3 border-2 border-studio-gold border-t-transparent rounded-full animate-spin shrink-0" />
                          <span className="truncate">{renderStage || 'Rendering clip...'}</span>
                        </span>
                        <span className="text-studio-gold font-mono font-bold text-xs">{renderProgress || 0}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-studio-bg rounded-full overflow-hidden border border-studio-subtle">
                        <div
                          className="h-full bg-gradient-to-r from-studio-gold via-amber-400 to-emerald-400 transition-all duration-300"
                          style={{ width: `${Math.max(5, renderProgress || 0)}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => onRenderClip(clip.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-studio-tally hover:bg-red-600 text-white text-xs font-bold font-mono uppercase tracking-wider shadow-tally-glow transition-all flex items-center gap-1.5"
                    >
                      <Scissors className="w-3.5 h-3.5" />
                      <span>Render & Burn Clip</span>
                    </button>
                  )}

                  {!isRendered && (
                    <span className="text-[11px] font-mono text-studio-muted hidden sm:inline">
                      Will format to {isSplit ? `9:16 Split (1/3 Face + 2/3 Game)` : `${aspectRatio} · ${cropMode}`} + {subtitleStyle}
                    </span>
                  )}
                </div>

                {/* Copy Social Pack */}
                <button
                  onClick={() => handleCopySocial(clip)}
                  className="px-2.5 py-1.5 rounded-lg bg-studio-surface hover:bg-studio-hover border border-studio-subtle text-studio-text text-xs flex items-center gap-1.5 transition-colors font-mono"
                  title="Copy Title, Caption & Hashtags for TikTok/Reels"
                >
                  {copiedClipId === clip.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-studio-lime" />
                      <span className="text-studio-lime font-bold">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-studio-muted" />
                      <span>Copy Social Pack</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
