import React, { useState, useRef } from 'react';
import {
  Sparkles,
  Scissors,
  Smartphone,
  Monitor,
  Palette,
  ArrowRight,
  Clipboard,
  Video,
  Globe,
  Gamepad2,
  ScanFace,
  Clock,
  Sliders,
  ChevronDown,
  ChevronUp,
  Flame,
  Lightbulb,
  Laugh,
  Swords,
  X,
  UploadCloud,
  FileVideo,
  CheckCircle2,
  FolderUp,
  Film,
  Zap,
  FileText,
  Tv,
  Mic,
  Users,
  Target
} from 'lucide-react';
import { TargetClipDuration, SubtitleStyle, FramingLayout } from '../types';

const YoutubeIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
  </svg>
);

export interface ProcessUrlOptions {
  customPrompt?: string;
  targetDuration?: TargetClipDuration;
  customDurationMin?: number;
  customDurationMax?: number;
  mode?: 'clipper' | 'subtitle_only';
  sourceChannelName?: string;
  autoRender?: boolean;
  aspectRatio?: '16:9' | '9:16';
  cropMode?: 'blur' | 'center';
  style?: SubtitleStyle;
  framingLayout?: FramingLayout;
  splitMode?: boolean;
  gameplayCropMode?: 'blur' | 'center';
}

interface InputDeckProps {
  onProcessUrl: (url: string, language: string, options?: ProcessUrlOptions) => void;
  onProcessUpload?: (
    file: File,
    language: string,
    options?: ProcessUrlOptions,
    onProgress?: (percent: number) => void
  ) => void;
  onSelectSample: (sampleKey: string) => void;
  isProcessing: boolean;
  aspectRatio: '16:9' | '9:16';
  setAspectRatio: (ratio: '16:9' | '9:16') => void;
  cropMode: 'blur' | 'center';
  setCropMode: (mode: 'blur' | 'center') => void;
  subtitleStyle: SubtitleStyle;
  setSubtitleStyle: (style: SubtitleStyle) => void;
  sourceLanguage: string;
  setSourceLanguage: (lang: string) => void;
  splitMode: boolean;
  setSplitMode: (split: boolean) => void;
  gameplayCropMode: 'blur' | 'center';
  setGameplayCropMode: (mode: 'blur' | 'center') => void;
  framingLayout?: FramingLayout;
  setFramingLayout?: (layout: FramingLayout) => void;
}

export const InputDeck: React.FC<InputDeckProps> = ({
  onProcessUrl,
  onProcessUpload,
  onSelectSample,
  isProcessing,
  aspectRatio,
  setAspectRatio,
  cropMode,
  setCropMode,
  subtitleStyle,
  setSubtitleStyle,
  sourceLanguage,
  setSourceLanguage,
  splitMode,
  setSplitMode,
  gameplayCropMode,
  setGameplayCropMode,
  framingLayout = 'standard',
  setFramingLayout,
}) => {
  const [processingMode, setProcessingMode] = useState<'clipper' | 'subtitle_only'>('clipper');
  const [sourceChannelName, setSourceChannelName] = useState('');
  const [sourceMode, setSourceMode] = useState<'youtube' | 'upload'>('youtube');
  const [url, setUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [customPrompt, setCustomPrompt] = useState('');
  const [targetDuration, setTargetDuration] = useState<TargetClipDuration>('auto');
  const [customDurationMin, setCustomDurationMin] = useState<number>(30);
  const [customDurationMax, setCustomDurationMax] = useState<number>(90);
  const [directRender, setDirectRender] = useState(false);
  const [isDirectorOpen, setIsDirectorOpen] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isProcessing) return;

    const options: ProcessUrlOptions = {
      mode: processingMode,
      sourceChannelName: sourceChannelName.trim() || undefined,
      customPrompt: customPrompt.trim() || undefined,
      targetDuration,
      customDurationMin: targetDuration === 'custom' ? customDurationMin : undefined,
      customDurationMax: targetDuration === 'custom' ? customDurationMax : undefined,
      autoRender: directRender,
      aspectRatio,
      cropMode,
      style: subtitleStyle,
      framingLayout,
      splitMode,
      gameplayCropMode,
    };

    if (sourceMode === 'upload') {
      if (!selectedFile) {
        alert('Silakan pilih file video untuk diunggah terlebih dahulu.');
        return;
      }
      setUploadPercent(0);
      onProcessUpload?.(selectedFile, sourceLanguage, options, (p) => {
        setUploadPercent(p);
      });
    } else {
      if (!url.trim()) return;
      onProcessUrl(url.trim(), sourceLanguage, options);
    }
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setUrl(text);
    } catch (err) {
      console.log('Clipboard permission not granted');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type.startsWith('video/') || file.name.match(/\.(mp4|mov|webm|mkv|avi|m4v)$/i)) {
        setSelectedFile(file);
      } else {
        alert('Mohon unggah file dengan format video (.mp4, .mov, .webm, .mkv, .avi)');
      }
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes >= 1024 * 1024 * 1024) {
      return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const promptSuggestions = [
    { label: '🔥 Momen Paling Viral & Hook', text: 'Cari momen dengan hook paling mengejutkan, kontroversial, atau menarik perhatian di 3 detik pertama.' },
    { label: '💡 Tips & Strategi Emas', text: 'Fokus pada bagian ketika pembicara memberikan tips praktis, strategi bisnis, atau solusi nyata.' },
    { label: '😂 Momen Lucu & Fail', text: 'Ambil momen paling kocak, reaksi tertawa lucu, atau kejadian blunder tak terduga.' },
    { label: '🥊 Debat & Argumen Panas', text: 'Pilih segmen perdebatan sengit, argumen saling bantah, atau pernyataan paling berani.' },
  ];

  const samples = [
    { key: 'podcast', label: '🎙️ Leverage & Success Podcast', color: 'hover:border-studio-gold/50' },
    { key: 'tech', label: '🤖 Autonomous AI Agents Debate', color: 'hover:border-studio-cyan/50' },
    { key: 'viral', label: '📈 10M Views Clip Formula', color: 'hover:border-studio-lime/50' },
  ];

  return (
    <div className="bg-studio-canvas border border-studio-subtle rounded-xl p-5 lg:p-6 shadow-studio-md">
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Main Processing Mode: AI Clipper vs Subtitle Saja */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-studio-surface/80 border border-studio-subtle rounded-xl">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-studio-gold/10 border border-studio-gold/30 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-studio-gold" />
            </div>
            <div>
              <div className="text-xs font-bold text-studio-text">Pilih Mode Pemrosesan</div>
              <div className="text-[11px] text-studio-muted">
                {processingMode === 'clipper'
                  ? 'AI mendeteksi & memotong klip-klip viral otomatis'
                  : 'Transkripsi audio video penuh & bakar subtitle kinetik tanpa potong'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 p-1 bg-studio-canvas border border-studio-subtle rounded-lg">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => setProcessingMode('clipper')}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium flex items-center gap-1.5 transition-all ${
                processingMode === 'clipper'
                  ? 'bg-studio-gold text-studio-base shadow-sm font-bold'
                  : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>⚡ AI Clipper</span>
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => setProcessingMode('subtitle_only')}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium flex items-center gap-1.5 transition-all ${
                processingMode === 'subtitle_only'
                  ? 'bg-studio-gold text-studio-base shadow-sm font-bold'
                  : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>📝 Subtitle Saja</span>
            </button>
          </div>
        </div>

        {/* Source Mode Switcher Tabs */}
        <div className="flex items-center justify-between pb-3 border-b border-studio-subtle">
          <div className="flex items-center gap-1.5 p-1 bg-studio-surface border border-studio-subtle rounded-lg">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => setSourceMode('youtube')}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium flex items-center gap-2 transition-all ${
                sourceMode === 'youtube'
                  ? 'bg-studio-gold text-studio-base shadow-sm font-bold'
                  : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover'
              }`}
            >
              <YoutubeIcon className="w-4 h-4" />
              <span>YouTube URL</span>
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => setSourceMode('upload')}
              className={`px-3 py-1.5 rounded-md text-xs font-mono font-medium flex items-center gap-2 transition-all ${
                sourceMode === 'upload'
                  ? 'bg-studio-gold text-studio-base shadow-sm font-bold'
                  : 'text-studio-muted hover:text-studio-text hover:bg-studio-hover'
              }`}
            >
              <UploadCloud className="w-4 h-4" />
              <span>Upload Video Langsung</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-studio-base/20 border border-studio-base/20 font-sans">Baru</span>
            </button>
          </div>

          <span className="text-xs text-studio-muted font-mono hidden sm:inline">
            {sourceMode === 'youtube' ? 'Mendukung YouTube Live, VOD, Shorts' : 'Direct Video File (Up to 2GB)'}
          </span>
        </div>

        {/* Dynamic Source Input Section */}
        {sourceMode === 'youtube' ? (
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-mono uppercase text-studio-muted flex items-center gap-1.5">
                <YoutubeIcon className="w-4 h-4 text-studio-tally" />
                <span>YouTube Video Source Link</span>
              </label>
              <span className="text-[11px] text-studio-muted">Max 1080p · Auto Audio Split</span>
            </div>

            <div className="relative flex items-center">
              <div className="absolute left-3.5 text-studio-muted pointer-events-none">
                <YoutubeIcon className="w-5 h-5 text-studio-tally" />
              </div>
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://youtube.com/live/..., /watch?v=..., or youtu.be/..."
                disabled={isProcessing}
                className="w-full pl-11 pr-24 py-3 bg-studio-surface border border-studio-subtle rounded-lg text-sm text-studio-text placeholder-studio-muted/60 focus:outline-none focus:border-studio-gold/70 transition-all font-mono"
              />
              <div className="absolute right-2 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handlePaste}
                  disabled={isProcessing}
                  className="px-2.5 py-1.5 rounded-md bg-studio-hover/70 hover:bg-studio-hover text-studio-muted hover:text-studio-text text-xs flex items-center gap-1 transition-colors font-mono"
                  title="Paste from clipboard"
                >
                  <Clipboard className="w-3.5 h-3.5" />
                  <span>Paste</span>
                </button>
              </div>
            </div>

            {/* Quick Sample Presets */}
            <div className="flex flex-wrap items-center gap-2 pt-3">
              <span className="text-xs text-studio-muted font-mono">Quick Test Samples:</span>
              {samples.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => onSelectSample(s.key)}
                  className={`px-2.5 py-1 rounded-md bg-studio-surface border border-studio-subtle text-xs text-studio-text transition-all ${s.color} hover:bg-studio-hover active:scale-95 disabled:opacity-50`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* Direct Video File Upload Area */
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-mono uppercase text-studio-muted flex items-center gap-1.5">
                <UploadCloud className="w-4 h-4 text-studio-gold" />
                <span>Upload File Video Lokal (MP4, MOV, WEBM, MKV)</span>
              </label>
              <span className="text-[11px] text-studio-muted">Maksimal 2 GB per file</span>
            </div>

            <input
              type="file"
              ref={fileInputRef}
              accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/avi,.mp4,.mov,.webm,.mkv,.avi"
              disabled={isProcessing}
              onChange={handleFileChange}
              className="hidden"
            />

            {!selectedFile ? (
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => !isProcessing && fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-all ${
                  isDragging
                    ? 'border-studio-gold bg-studio-gold/10 scale-[1.01]'
                    : 'border-studio-subtle hover:border-studio-gold/50 bg-studio-surface/50 hover:bg-studio-surface'
                }`}
              >
                <div className="w-12 h-12 rounded-full bg-studio-surface border border-studio-subtle mx-auto flex items-center justify-center text-studio-gold mb-3 shadow-inner">
                  <FolderUp className="w-6 h-6 animate-pulse" />
                </div>
                <div className="text-sm font-medium text-studio-text mb-1">
                  Drag & drop file video di sini, atau <span className="text-studio-gold underline">klik untuk browse</span>
                </div>
                <div className="text-xs text-studio-muted font-mono">
                  Mendukung .mp4, .mov, .webm, .mkv (hingga 2 GB)
                </div>
              </div>
            ) : (
              <div className="bg-studio-surface border border-studio-gold/40 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-studio-gold/10 border border-studio-gold/30 flex items-center justify-center text-studio-gold shrink-0">
                    <FileVideo className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-medium text-studio-text flex items-center gap-2">
                      <span>{selectedFile.name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Siap
                      </span>
                    </div>
                    <div className="text-xs text-studio-muted font-mono mt-0.5">
                      Ukuran: {formatFileSize(selectedFile.size)} · Siap dianalisis dengan Nova-3 & Bedrock
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-md bg-studio-hover text-studio-text hover:text-studio-gold text-xs font-mono transition-colors"
                  >
                    Ganti File
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setSelectedFile(null)}
                    className="p-1.5 rounded-md bg-studio-hover text-studio-muted hover:text-red-400 text-xs transition-colors"
                    title="Hapus file"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Upload Progress Bar */}
            {uploadPercent !== null && uploadPercent < 100 && (
              <div className="mt-3 p-3 bg-studio-surface border border-studio-subtle rounded-lg space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-studio-muted flex items-center gap-1.5">
                    <UploadCloud className="w-3.5 h-3.5 text-studio-gold animate-bounce" />
                    <span>Mengunggah video ke server...</span>
                  </span>
                  <span className="text-studio-gold font-bold">{uploadPercent}%</span>
                </div>
                <div className="w-full h-1.5 bg-studio-hover rounded-full overflow-hidden">
                  <div
                    className="h-full bg-studio-gold transition-all duration-150"
                    style={{ width: `${uploadPercent}%` }}
                  />
                </div>
              </div>
            )}
            {/* Direct Render Toggle Option for Upload Mode */}
            <div className="mt-3 p-3 bg-studio-surface/90 border border-studio-subtle rounded-xl flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                    directRender
                      ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                      : 'bg-studio-canvas text-studio-muted border border-studio-subtle'
                  }`}
                >
                  <Zap className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-bold text-studio-text flex items-center gap-2">
                    <span>⚡ Langsung Render Otomatis (Direct Render)</span>
                    {directRender && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-400 font-mono font-normal">
                        Aktif
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-studio-muted">
                    Otomatis merender klip terbaik begitu pemrosesan selesai dengan konfigurasi aspek rasio & subtitle di bawah.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDirectRender(!directRender)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all border shrink-0 ${
                  directRender
                    ? 'bg-studio-gold text-studio-base border-studio-gold shadow-gold-glow'
                    : 'bg-studio-canvas text-studio-muted border-studio-subtle hover:text-studio-text hover:bg-studio-hover'
                }`}
              >
                {directRender ? '✅ AKTIF' : '⚪ NONAKTIF'}
              </button>
            </div>
          </div>
        )}

        {/* Frame & Subtitle Configuration Matrix */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-3 border-t border-studio-subtle">
          {/* Source Audio Language (Deepgram Nova-3) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-mono uppercase text-studio-muted flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-studio-gold" />
                <span>Source Language</span>
              </label>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                Nova-3
              </span>
            </div>
            <select
              value={sourceLanguage}
              onChange={(e) => setSourceLanguage(e.target.value)}
              disabled={isProcessing}
              className="w-full p-2.5 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-medium text-studio-text focus:outline-none focus:border-studio-gold transition-all cursor-pointer h-[72px]"
            >
              <option value="auto">🌐 Auto Detect (Otomatis)</option>
              <option value="id">🇮🇩 Indonesian (Bahasa Indonesia)</option>
              <option value="en">🇺🇸 English (Inggris)</option>
              <option value="ja">🇯🇵 Japanese (日本語)</option>
              <option value="es">🇪🇸 Spanish (Español)</option>
              <option value="ko">🇰🇷 Korean (한국어)</option>
              <option value="zh">🇨🇳 Chinese (中文)</option>
              <option value="fr">🇫🇷 French (Français)</option>
              <option value="de">🇩🇪 German (Deutsch)</option>
              <option value="pt">🇵🇹 Portuguese (Português)</option>
              <option value="ar">🇸🇦 Arabic (العربية)</option>
            </select>
          </div>

          {/* Aspect Ratio Switcher */}
          <div>
            <label className="text-xs font-mono uppercase text-studio-muted mb-2 block">
              Frame Aspect Ratio
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAspectRatio('9:16')}
                className={`flex flex-col items-center justify-center p-2.5 rounded-lg border text-center transition-all h-[72px] ${
                  aspectRatio === '9:16'
                    ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                    : 'bg-studio-surface/50 border-studio-subtle text-studio-muted hover:border-studio-hover'
                }`}
              >
                <Smartphone className="w-4 h-4 mb-0.5 text-studio-gold" />
                <span className="text-xs font-bold leading-tight">9:16 Vertical</span>
                <span className="text-[10px] text-studio-muted">Shorts/TikTok</span>
              </button>

              <button
                type="button"
                onClick={() => setAspectRatio('16:9')}
                className={`flex flex-col items-center justify-center p-2.5 rounded-lg border text-center transition-all h-[72px] ${
                  aspectRatio === '16:9'
                    ? 'bg-studio-surface border-studio-cyan text-studio-text'
                    : 'bg-studio-surface/50 border-studio-subtle text-studio-muted hover:border-studio-hover'
                }`}
              >
                <Monitor className="w-4 h-4 mb-0.5 text-studio-cyan" />
                <span className="text-xs font-bold leading-tight">16:9 Landscape</span>
                <span className="text-[10px] text-studio-muted">Desktop/TV</span>
              </button>
            </div>
          </div>

          {/* 9:16 Framing & Layout Modes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-mono uppercase text-studio-muted flex items-center gap-1">
                <span>Framing & Layout Video</span>
              </label>
              <span className="text-[10px] font-mono text-studio-gold">
                {framingLayout === 'podcast_dynamic' ? '🎙️ Podcast Dynamic' :
                 framingLayout === 'podcast_speaker' ? '🎯 Speaker Tracking' :
                 framingLayout === 'streamer_split' ? '🎮 Gamer 1/3+2/3' : '📱 Standar'}
              </span>
            </div>

            {aspectRatio === '9:16' ? (
              <div className="space-y-2">
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFramingLayout?.('standard');
                      setSplitMode(false);
                    }}
                    className={`p-1.5 rounded-lg border text-center transition-all flex flex-col items-center justify-center h-[54px] ${
                      framingLayout === 'standard'
                        ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                        : 'bg-studio-surface/50 border-studio-subtle text-studio-muted hover:border-studio-hover'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 mb-0.5 text-studio-gold" />
                    <span className="text-[10px] font-bold leading-tight">Standar</span>
                    <span className="text-[8px] text-studio-muted">Blur/Center</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFramingLayout?.('streamer_split');
                      setSplitMode(true);
                    }}
                    className={`p-1.5 rounded-lg border text-center transition-all flex flex-col items-center justify-center h-[54px] ${
                      framingLayout === 'streamer_split'
                        ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                        : 'bg-studio-surface/50 border-studio-subtle text-studio-muted hover:border-studio-hover'
                    }`}
                  >
                    <Gamepad2 className="w-3.5 h-3.5 mb-0.5 text-studio-gold" />
                    <span className="text-[10px] font-bold leading-tight">Streamer</span>
                    <span className="text-[8px] text-studio-muted">1/3+2/3 Split</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFramingLayout?.('podcast_dynamic');
                      setSplitMode(false);
                    }}
                    className={`p-1.5 rounded-lg border text-center transition-all flex flex-col items-center justify-center h-[54px] ${
                      framingLayout === 'podcast_dynamic'
                        ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                        : 'bg-studio-surface/50 border-studio-subtle text-studio-muted hover:border-studio-hover'
                    }`}
                  >
                    <Mic className="w-3.5 h-3.5 mb-0.5 text-studio-gold" />
                    <span className="text-[10px] font-bold leading-tight">Podcast</span>
                    <span className="text-[8px] text-studio-muted">Multi-Grid</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setFramingLayout?.('podcast_speaker');
                      setSplitMode(false);
                    }}
                    className={`p-1.5 rounded-lg border text-center transition-all flex flex-col items-center justify-center h-[54px] ${
                      framingLayout === 'podcast_speaker'
                        ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                        : 'bg-studio-surface/50 border-studio-subtle text-studio-muted hover:border-studio-hover'
                    }`}
                  >
                    <Target className="w-3.5 h-3.5 mb-0.5 text-studio-gold" />
                    <span className="text-[10px] font-bold leading-tight">Speaker</span>
                    <span className="text-[8px] text-studio-muted">Auto Tracking</span>
                  </button>
                </div>

                {/* Sub-controls based on framing layout */}
                {framingLayout === 'podcast_dynamic' && (
                  <div className="p-2 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-200/90 leading-tight flex items-start gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-studio-gold shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-amber-300">Adaptive Multi-Grid: </span>
                      Otomatis mendeteksi wajah &amp; angle kamera (1 wajah full · 2 grid atas-bawah · 3 grid atas 1 bawah 2 · 4 quad grid).
                    </div>
                  </div>
                )}

                {framingLayout === 'podcast_speaker' && (
                  <div className="p-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-[10px] text-cyan-200/90 leading-tight flex items-start gap-1.5">
                    <Target className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-cyan-300">Active Speaker Auto-Zoom: </span>
                      Otomatis zoom full 9:16 ke wajah pembicara aktif menggunakan Diarization Nova-3.
                    </div>
                  </div>
                )}

                {framingLayout === 'streamer_split' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setGameplayCropMode('blur')}
                      className={`p-2 rounded-lg border text-left transition-all h-[56px] flex flex-col justify-center ${
                        gameplayCropMode === 'blur'
                          ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                          : 'bg-studio-surface/50 border-studio-subtle text-studio-muted hover:border-studio-hover'
                      }`}
                    >
                      <div className="text-[11px] font-bold text-studio-text flex items-center gap-1">
                        <span>🌫️ Gameplay Blur</span>
                      </div>
                      <div className="text-[9px] text-studio-muted leading-tight mt-0.5">
                        Rekam full layar + latar buram
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setGameplayCropMode('center')}
                      className={`p-2 rounded-lg border text-left transition-all h-[56px] flex flex-col justify-center ${
                        gameplayCropMode === 'center'
                          ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                          : 'bg-studio-surface/50 border-studio-subtle text-studio-muted hover:border-studio-hover'
                      }`}
                    >
                      <div className="text-[11px] font-bold text-studio-text flex items-center gap-1">
                        <span>🎯 Game Centralize</span>
                      </div>
                      <div className="text-[9px] text-studio-muted leading-tight mt-0.5">
                        Crop 1080x1280 mengisi penuh
                      </div>
                    </button>
                  </div>
                )}

                {framingLayout === 'standard' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setCropMode('blur')}
                      className={`p-2 rounded-lg border text-left transition-all h-[56px] flex flex-col justify-center ${
                        cropMode === 'blur'
                          ? 'bg-studio-surface border-studio-gold/70 text-studio-text'
                          : 'bg-studio-surface/50 border-studio-subtle text-studio-muted hover:border-studio-hover'
                      }`}
                    >
                      <div className="text-xs font-bold text-studio-text">Smart Blur Stack</div>
                      <div className="text-[10px] text-studio-muted leading-tight mt-0.5">
                        16:9 + blur background
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCropMode('center')}
                      className={`p-2 rounded-lg border text-left transition-all h-[56px] flex flex-col justify-center ${
                        cropMode === 'center'
                          ? 'bg-studio-surface border-studio-gold/70 text-studio-text'
                          : 'bg-studio-surface/50 border-studio-subtle text-studio-muted hover:border-studio-hover'
                      }`}
                    >
                      <div className="text-xs font-bold text-studio-text">Center Crop</div>
                      <div className="text-[10px] text-studio-muted leading-tight mt-0.5">
                        1080x1920 center action
                      </div>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3 rounded-lg border border-studio-subtle/50 bg-studio-surface/30 text-xs text-studio-muted font-mono flex items-center justify-center h-[72px]">
                Active only for 9:16 Vertical
              </div>
            )}
          </div>

          {/* Subtitle Style Presets */}
          <div>
            <label className="text-xs font-mono uppercase text-studio-muted mb-2 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-studio-gold" />
              <span>Kinetic Subtitles</span>
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setSubtitleStyle('hormozi')}
                className={`p-1.5 rounded-lg border text-left transition-all flex items-center gap-1.5 ${
                  subtitleStyle === 'hormozi'
                    ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                    : 'bg-studio-surface/50 border-studio-subtle text-studio-muted'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-studio-gold shadow-gold-glow flex-shrink-0" />
                <span className="text-[11px] font-bold truncate">🟡 Hormozi</span>
              </button>

              <button
                type="button"
                onClick={() => setSubtitleStyle('beast')}
                className={`p-1.5 rounded-lg border text-left transition-all flex items-center gap-1.5 ${
                  subtitleStyle === 'beast'
                    ? 'bg-studio-surface border-yellow-400 text-studio-text shadow-gold-glow'
                    : 'bg-studio-surface/50 border-studio-subtle text-studio-muted'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-yellow-400 flex-shrink-0" />
                <span className="text-[11px] font-bold truncate">💥 Beast</span>
              </button>

              <button
                type="button"
                onClick={() => setSubtitleStyle('tiktok_bounce')}
                className={`p-1.5 rounded-lg border text-left transition-all flex items-center gap-1.5 ${
                  subtitleStyle === 'tiktok_bounce'
                    ? 'bg-studio-surface border-pink-500 text-studio-text'
                    : 'bg-studio-surface/50 border-studio-subtle text-studio-muted'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-pink-500 flex-shrink-0" />
                <span className="text-[11px] font-bold truncate">🎵 TikTok</span>
              </button>

              <button
                type="button"
                onClick={() => setSubtitleStyle('retro_fire')}
                className={`p-1.5 rounded-lg border text-left transition-all flex items-center gap-1.5 ${
                  subtitleStyle === 'retro_fire'
                    ? 'bg-studio-surface border-orange-500 text-studio-text'
                    : 'bg-studio-surface/50 border-studio-subtle text-studio-muted'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 flex-shrink-0" />
                <span className="text-[11px] font-bold truncate">🔥 Fire</span>
              </button>

              <button
                type="button"
                onClick={() => setSubtitleStyle('neon_glow')}
                className={`p-1.5 rounded-lg border text-left transition-all flex items-center gap-1.5 ${
                  subtitleStyle === 'neon_glow'
                    ? 'bg-studio-surface border-cyan-400 text-studio-text'
                    : 'bg-studio-surface/50 border-studio-subtle text-studio-muted'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 flex-shrink-0" />
                <span className="text-[11px] font-bold truncate">⚡ Neon</span>
              </button>

              <button
                type="button"
                onClick={() => setSubtitleStyle('lime')}
                className={`p-1.5 rounded-lg border text-left transition-all flex items-center gap-1.5 ${
                  subtitleStyle === 'lime'
                    ? 'bg-studio-surface border-studio-lime text-studio-text'
                    : 'bg-studio-surface/50 border-studio-subtle text-studio-muted'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-studio-lime flex-shrink-0" />
                <span className="text-[11px] font-bold truncate">🟢 Lime</span>
              </button>

              <button
                type="button"
                onClick={() => setSubtitleStyle('cyan')}
                className={`p-1.5 rounded-lg border text-left transition-all flex items-center gap-1.5 ${
                  subtitleStyle === 'cyan'
                    ? 'bg-studio-surface border-studio-cyan text-studio-text'
                    : 'bg-studio-surface/50 border-studio-subtle text-studio-muted'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-studio-cyan flex-shrink-0" />
                <span className="text-[11px] font-bold truncate">🔵 Cyan</span>
              </button>

              <button
                type="button"
                onClick={() => setSubtitleStyle('minimal')}
                className={`p-1.5 rounded-lg border text-left transition-all flex items-center gap-1.5 ${
                  subtitleStyle === 'minimal'
                    ? 'bg-studio-surface border-white/70 text-studio-text'
                    : 'bg-studio-surface/50 border-studio-subtle text-studio-muted'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-white flex-shrink-0" />
                <span className="text-[11px] font-bold truncate">⚪ Minimal</span>
              </button>
            </div>
          </div>
        </div>

        {/* Source Channel Attribution & Credit (Optional) */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2">
          <label className="text-xs font-mono uppercase text-studio-muted whitespace-nowrap flex items-center gap-1.5">
            <Tv className="w-3.5 h-3.5 text-studio-gold" />
            <span>Channel Credit / Attribution (Opsional):</span>
          </label>
          <input
            type="text"
            value={sourceChannelName}
            onChange={(e) => setSourceChannelName(e.target.value)}
            disabled={isProcessing}
            placeholder="Otomatis dari YouTube link atau ketik manual (misal: Windah Basudara / @rezaarap)"
            className="flex-1 px-3 py-1.5 bg-studio-surface border border-studio-subtle rounded-lg text-xs font-mono text-studio-text placeholder-studio-muted/60 focus:outline-none focus:border-studio-gold transition-all"
          />
        </div>

        {/* AI Director Directives & Duration Strategy (Optional) */}
        <div className="bg-studio-surface/60 border border-studio-subtle rounded-xl p-4 transition-all">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-studio-gold/10 border border-studio-gold/30 flex items-center justify-center">
                <Sparkles className="w-3.5 h-3.5 text-studio-gold" />
              </div>
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-studio-text">
                AI Director Directive & Target Duration
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-studio-gold/10 text-studio-gold border border-studio-gold/20 font-semibold">
                Opsional
              </span>
            </div>
            <button
              type="button"
              onClick={() => setIsDirectorOpen(!isDirectorOpen)}
              className="text-studio-muted hover:text-studio-text text-xs flex items-center gap-1 font-mono transition-colors"
            >
              <span>{isDirectorOpen ? 'Tutup' : 'Buka Pengaturan'}</span>
              {isDirectorOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {isDirectorOpen && (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Column 1: Target Clip Duration */}
                <div className="lg:col-span-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-mono uppercase text-studio-muted flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-studio-gold" />
                      <span>Target Durasi Klip</span>
                    </label>
                    <span className="text-[10px] font-mono text-studio-gold">
                      {targetDuration === 'auto' && '20s - 60s (Auto)'}
                      {targetDuration === '30s' && '20s - 35s (Quick)'}
                      {targetDuration === '60s' && '45s - 65s (1 Menit)'}
                      {targetDuration === '120s' && '90s - 130s (2 Menit)'}
                      {targetDuration === 'custom' && `${customDurationMin}s - ${customDurationMax}s (Custom)`}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTargetDuration('auto')}
                      disabled={isProcessing}
                      className={`p-2 rounded-lg border text-left transition-all ${
                        targetDuration === 'auto'
                          ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                          : 'bg-studio-surface/40 border-studio-subtle text-studio-muted hover:border-studio-hover'
                      }`}
                    >
                      <div className="text-[11px] font-bold text-studio-text">✨ Auto AI</div>
                      <div className="text-[9px] text-studio-muted">20 - 60 detik standar</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTargetDuration('30s')}
                      disabled={isProcessing}
                      className={`p-2 rounded-lg border text-left transition-all ${
                        targetDuration === '30s'
                          ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                          : 'bg-studio-surface/40 border-studio-subtle text-studio-muted hover:border-studio-hover'
                      }`}
                    >
                      <div className="text-[11px] font-bold text-studio-text">⚡ 30 Detik</div>
                      <div className="text-[9px] text-studio-muted">Hook cepat TikTok/Shorts</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTargetDuration('60s')}
                      disabled={isProcessing}
                      className={`p-2 rounded-lg border text-left transition-all ${
                        targetDuration === '60s'
                          ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                          : 'bg-studio-surface/40 border-studio-subtle text-studio-muted hover:border-studio-hover'
                      }`}
                    >
                      <div className="text-[11px] font-bold text-studio-text">⏱️ 1 Menit</div>
                      <div className="text-[9px] text-studio-muted">Format standar Reels/FYP</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTargetDuration('120s')}
                      disabled={isProcessing}
                      className={`p-2 rounded-lg border text-left transition-all ${
                        targetDuration === '120s'
                          ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                          : 'bg-studio-surface/40 border-studio-subtle text-studio-muted hover:border-studio-hover'
                      }`}
                    >
                      <div className="text-[11px] font-bold text-studio-text">🎬 2 Menit</div>
                      <div className="text-[9px] text-studio-muted">Pembahasan lebih mendalam</div>
                    </button>
                  </div>

                  {/* Custom Option Pill */}
                  <div>
                    <button
                      type="button"
                      onClick={() => setTargetDuration('custom')}
                      disabled={isProcessing}
                      className={`w-full p-2 rounded-lg border text-left transition-all flex items-center justify-between ${
                        targetDuration === 'custom'
                          ? 'bg-studio-surface border-studio-gold text-studio-text shadow-gold-glow'
                          : 'bg-studio-surface/40 border-studio-subtle text-studio-muted hover:border-studio-hover'
                      }`}
                    >
                      <span className="text-[11px] font-bold flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-studio-gold" />
                        <span>⚙️ Custom Rentang Durasi</span>
                      </span>
                      <span className="text-[10px] font-mono text-studio-gold">
                        {customDurationMin}s - {customDurationMax}s
                      </span>
                    </button>

                    {targetDuration === 'custom' && (
                      <div className="mt-2 p-3 rounded-lg bg-studio-canvas border border-studio-subtle/80 space-y-2">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[10px] font-mono uppercase text-studio-muted block mb-1">
                              Min (Detik)
                            </label>
                            <input
                              type="number"
                              min={10}
                              max={customDurationMax - 5}
                              value={customDurationMin}
                              onChange={(e) => setCustomDurationMin(Math.max(10, parseInt(e.target.value, 10) || 10))}
                              className="w-full px-2.5 py-1.5 bg-studio-surface border border-studio-subtle rounded text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-mono uppercase text-studio-muted block mb-1">
                              Max (Detik)
                            </label>
                            <input
                              type="number"
                              min={customDurationMin + 5}
                              max={600}
                              value={customDurationMax}
                              onChange={(e) => setCustomDurationMax(Math.max(customDurationMin + 5, parseInt(e.target.value, 10) || 60))}
                              className="w-full px-2.5 py-1.5 bg-studio-surface border border-studio-subtle rounded text-xs font-mono text-studio-text focus:outline-none focus:border-studio-gold"
                            />
                          </div>
                        </div>

                        {/* Quick Presets */}
                        <div className="flex items-center gap-1.5 pt-1">
                          <span className="text-[9px] font-mono text-studio-muted">Preset:</span>
                          {[
                            { label: '45-75s', min: 45, max: 75 },
                            { label: '60-90s', min: 60, max: 90 },
                            { label: '90-180s (3m)', min: 90, max: 180 },
                          ].map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => {
                                setCustomDurationMin(p.min);
                                setCustomDurationMax(p.max);
                              }}
                              className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-studio-hover text-studio-text hover:bg-studio-gold/20 hover:text-studio-gold transition-colors"
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Column 2: Custom Prompt Directive */}
                <div className="lg:col-span-7 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-mono uppercase text-studio-muted flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-studio-gold" />
                      <span>Instruksi Fokus AI (Custom Prompt)</span>
                    </label>
                    {customPrompt && (
                      <button
                        type="button"
                        onClick={() => setCustomPrompt('')}
                        className="text-[10px] text-studio-muted hover:text-studio-tally flex items-center gap-1 transition-colors"
                      >
                        <X className="w-3 h-3" />
                        <span>Hapus Prompt</span>
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <textarea
                      value={customPrompt}
                      onChange={(e) => setCustomPrompt(e.target.value)}
                      disabled={isProcessing}
                      rows={3}
                      placeholder='Contoh: "Fokus ke bagian ketika pembicara membagikan tips rahasia dan strategi bisnis", atau "Cari momen paling lucu saat bermain game", atau "Ambil bagian perdebatan yang paling panas..."'
                      className="w-full p-2.5 bg-studio-surface border border-studio-subtle rounded-lg text-xs text-studio-text placeholder-studio-muted/50 focus:outline-none focus:border-studio-gold/70 transition-all font-sans leading-relaxed resize-none"
                    />
                    <div className="absolute right-2 bottom-2 text-[9px] font-mono text-studio-muted/70 pointer-events-none">
                      {customPrompt.length} karakter
                    </div>
                  </div>

                  {/* Suggestion Chips */}
                  <div className="space-y-1">
                    <div className="text-[10px] font-mono text-studio-muted flex items-center gap-1">
                      <span>Inspirasi Prompt Cepat:</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {promptSuggestions.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={isProcessing}
                          onClick={() => setCustomPrompt(s.text)}
                          className="text-[10px] px-2 py-1 rounded-md bg-studio-surface/80 border border-studio-subtle text-studio-text hover:border-studio-gold/50 hover:bg-studio-hover hover:text-studio-gold transition-all text-left"
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Primary Action Button */}
        <div className="pt-2">
          <button
            type="submit"
            disabled={
              (sourceMode === 'youtube' ? !url.trim() : !selectedFile) || isProcessing
            }
            className={`w-full py-3.5 px-6 rounded-lg font-bold text-sm tracking-wide shadow-tally-glow transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed group active:scale-[0.99] ${
              sourceMode === 'upload'
                ? 'bg-gradient-to-r from-amber-600 to-studio-gold hover:from-amber-500 hover:to-studio-gold text-studio-base'
                : 'bg-gradient-to-r from-red-600 to-studio-tally hover:from-red-500 hover:to-red-600 text-white'
            }`}
          >
            {isProcessing ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Memproses Pipeline Klip AI (Nova-3 & Claude)...</span>
              </>
            ) : uploadPercent !== null && uploadPercent < 100 ? (
              <>
                <div className="w-4 h-4 border-2 border-studio-base/30 border-t-studio-base rounded-full animate-spin" />
                <span>Mengunggah File ({uploadPercent}%)...</span>
              </>
            ) : sourceMode === 'upload' ? (
              <>
                <UploadCloud className="w-4 h-4 text-studio-base group-hover:scale-110 transition-transform" />
                <span>
                  {directRender
                    ? '⚡ Upload & Langsung Render Klip Otomatis'
                    : 'Upload & Temukan Klip Viral Sekarang'}
                </span>
                <ArrowRight className="w-4 h-4 text-studio-base group-hover:translate-x-1 transition-transform" />
              </>
            ) : (
              <>
                <Scissors className="w-4 h-4 text-white group-hover:rotate-12 transition-transform" />
                <span>Ingest & Temukan Klip Viral YouTube</span>
                <ArrowRight className="w-4 h-4 text-white group-hover:translate-x-1 transition-transform" />
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
