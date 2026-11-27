import React, { useState, useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { Header } from './components/Header';
import { InputDeck } from './components/InputDeck';
import { PipelineMonitor } from './components/PipelineMonitor';
import { StudioPlayer } from './components/StudioPlayer';
import { ViralClipsRack } from './components/ViralClipsRack';
import { SettingsModal } from './components/SettingsModal';
import { fetchConfig, createJob, uploadVideoJob, loadDemoProject, renderClip, addCustomClip } from './services/api';
import { AppConfig, ProjectJob, ViralClip, FramingLayout, SubtitleStyle } from './types';

export const App: React.FC = () => {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const [currentJob, setCurrentJob] = useState<ProjectJob | null>(null);
  const [activeClip, setActiveClip] = useState<ViralClip | null>(null);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('9:16');
  const [cropMode, setCropMode] = useState<'blur' | 'center'>('blur');
  const [subtitleStyle, setSubtitleStyle] = useState<SubtitleStyle>('hormozi');
  const [sourceLanguage, setSourceLanguage] = useState<string>('auto');
  const [splitMode, setSplitMode] = useState<boolean>(false);
  const [gameplayCropMode, setGameplayCropMode] = useState<'blur' | 'center'>('blur');
  const [framingLayout, setFramingLayout] = useState<FramingLayout>('standard');
  const [renderingClipId, setRenderingClipId] = useState<string | null>(null);

  useEffect(() => {
    loadSettings();
    // Auto-load demo project on first open so the user immediately sees a live studio in action!
    handleLoadDemo('podcast');
  }, []);

  const loadSettings = async () => {
    try {
      const cfg = await fetchConfig();
      setConfig(cfg);
      if (cfg.defaultAspectRatio) setAspectRatio(cfg.defaultAspectRatio);
      if (cfg.defaultCropMode) setCropMode(cfg.defaultCropMode);
      if (cfg.defaultSubtitleStyle) setSubtitleStyle(cfg.defaultSubtitleStyle);
      if (cfg.streamerSplitMode !== undefined) setSplitMode(cfg.streamerSplitMode);
      if (cfg.gameplayCropMode) setGameplayCropMode(cfg.gameplayCropMode);
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  };

  const activeSseRef = useRef<EventSource | null>(null);

  const subscribeToJobEvents = (jobId: string) => {
    if (activeSseRef.current) {
      activeSseRef.current.close();
    }
    const sse = new EventSource(`/api/jobs/${jobId}/events`);
    activeSseRef.current = sse;

    sse.onmessage = (event) => {
      try {
        const updatedJob: ProjectJob = JSON.parse(event.data);
        setCurrentJob(updatedJob);

        if (updatedJob.status === 'ready' && updatedJob.clips.length > 0) {
          if (!activeClip || !updatedJob.clips.find((c) => c.id === activeClip.id)) {
            setActiveClip(updatedJob.clips[0]);
          }
        }

        if (updatedJob.status === 'error') {
          sse.close();
        }
      } catch (e) {
        console.error('SSE parse error:', e);
      }
    };

    sse.onerror = () => {
      sse.close();
    };
  };

  const handleProcessUrl = async (
    url: string,
    language: string = sourceLanguage,
    options?: {
      customPrompt?: string;
      targetDuration?: '30s' | '60s' | '120s' | 'custom' | 'auto';
      customDurationMin?: number;
      customDurationMax?: number;
    }
  ) => {
    try {
      const job = await createJob(url, language, options);
      setCurrentJob(job);
      setActiveClip(null);
      subscribeToJobEvents(job.id);
    } catch (err: any) {
      alert(`Processing error: ${err.message}`);
    }
  };

  const handleProcessUpload = async (
    file: File,
    language: string = sourceLanguage,
    options?: {
      customPrompt?: string;
      targetDuration?: '30s' | '60s' | '120s' | 'custom' | 'auto';
      customDurationMin?: number;
      customDurationMax?: number;
    },
    onProgress?: (percent: number) => void
  ) => {
    try {
      const job = await uploadVideoJob(file, language, options, onProgress);
      setCurrentJob(job);
      setActiveClip(null);
      subscribeToJobEvents(job.id);
    } catch (err: any) {
      alert(`Upload error: ${err.message}`);
    }
  };

  const handleLoadDemo = async (sampleKey = 'podcast') => {
    try {
      const job = await loadDemoProject(sampleKey);
      setCurrentJob(job);
      if (job.clips && job.clips.length > 0) {
        setActiveClip(job.clips[0]);
      }
    } catch (err: any) {
      console.error('Failed to load demo:', err);
    }
  };

  const handleRenderClip = async (clipId: string) => {
    if (!currentJob) return;
    setRenderingClipId(clipId);
    subscribeToJobEvents(currentJob.id);
    try {
      const isSplit = framingLayout === 'streamer_split' || splitMode;
      const res = await renderClip(
        currentJob.id,
        clipId,
        aspectRatio,
        cropMode,
        subtitleStyle,
        isSplit,
        gameplayCropMode,
        {
          framingLayout,
        }
      );
      let renderKey = `${clipId}_${aspectRatio}_${framingLayout}_${subtitleStyle}`;
      if (isSplit) {
        renderKey = `${clipId}_split_${gameplayCropMode}_${subtitleStyle}`;
      }

      const updatedJob: ProjectJob = {
        ...currentJob,
        renderedClips: {
          ...currentJob.renderedClips,
          [renderKey]: res.clip,
        },
      };
      setCurrentJob(updatedJob);

      // Select this clip if not already selected
      const targetClip = currentJob.clips.find((c) => c.id === clipId);
      if (targetClip) setActiveClip(targetClip);

      confetti({
        particleCount: 80,
        spread: 80,
        origin: { y: 0.7 },
        colors: ['#F59E0B', '#22C55E', '#06B6D4'],
      });
    } catch (err: any) {
      alert(`Render failed: ${err.message}`);
    } finally {
      setRenderingClipId(null);
    }
  };

  const handleCustomClip = async (startSec: number, endSec: number, title?: string) => {
    if (!currentJob) return;
    try {
      const res = await addCustomClip(currentJob.id, startSec, endSec, title);
      if (res.clip) {
        const updatedJob = {
          ...currentJob,
          clips: [res.clip, ...currentJob.clips],
        };
        setCurrentJob(updatedJob);
        setActiveClip(res.clip);
        await handleRenderClip(res.clip.id);
      }
    } catch (err: any) {
      alert(`Gagal membuat klip custom: ${err.message}`);
    }
  };

  const isSplit = framingLayout === 'streamer_split' || splitMode;
  let activeRenderKey = '';
  if (activeClip) {
    activeRenderKey = isSplit
      ? `${activeClip.id}_split_${gameplayCropMode}_${subtitleStyle}`
      : `${activeClip.id}_${aspectRatio}_${framingLayout}_${subtitleStyle}`;
  }

  // Find rendered clip by exact key or prefix match (handles _wm, _card, _vo suffixes)
  let renderedInfo: any = null;
  if (currentJob && activeClip) {
    const keys = Object.keys(currentJob.renderedClips || {});
    const matchingKey = keys.find(k => k === activeRenderKey || (activeRenderKey && k.startsWith(activeRenderKey)));
    if (matchingKey) {
      renderedInfo = currentJob.renderedClips[matchingKey];
    } else if (currentJob.renderedClips[activeClip.id]) {
      renderedInfo = currentJob.renderedClips[activeClip.id];
    }
  }

  const isProcessing = Boolean(
    currentJob && ['downloading', 'transcribing', 'analyzing', 'rendering'].includes(currentJob.status)
  );

  return (
    <div className="min-h-screen bg-studio-bg text-studio-text flex flex-col font-sans">
      {/* Studio Masthead */}
      <Header
        config={config}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onLoadDemo={() => handleLoadDemo('podcast')}
        isProcessing={isProcessing}
      />

      {/* Main Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Input & Format Selector Deck */}
        <InputDeck
          onProcessUrl={handleProcessUrl}
          onProcessUpload={handleProcessUpload}
          onSelectSample={handleLoadDemo}
          isProcessing={isProcessing}
          aspectRatio={aspectRatio}
          setAspectRatio={setAspectRatio}
          cropMode={cropMode}
          setCropMode={setCropMode}
          subtitleStyle={subtitleStyle}
          setSubtitleStyle={setSubtitleStyle}
          sourceLanguage={sourceLanguage}
          setSourceLanguage={setSourceLanguage}
          splitMode={splitMode}
          setSplitMode={setSplitMode}
          gameplayCropMode={gameplayCropMode}
          setGameplayCropMode={setGameplayCropMode}
          framingLayout={framingLayout}
          setFramingLayout={setFramingLayout}
        />

        {/* Live Processing Pipeline Stepper */}
        {currentJob && <PipelineMonitor job={currentJob} />}

        {/* Video Player & Viral Highlights Split Workspace */}
        {currentJob && currentJob.clips.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column: Studio Video Monitor & Player (5 cols) */}
            <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
              <StudioPlayer
                clip={activeClip}
                renderedInfo={renderedInfo}
                aspectRatio={aspectRatio}
                onRenderCurrent={() => activeClip && handleRenderClip(activeClip.id)}
                isRendering={renderingClipId === activeClip?.id}
              />
            </div>

            {/* Right Column: Viral Highlights Rack & Social Studio (7 cols) */}
            <div className="lg:col-span-7 space-y-4">
              <ViralClipsRack
                clips={currentJob.clips}
                activeClipId={activeClip?.id || null}
                onSelectClip={(clip) => setActiveClip(clip)}
                renderedClips={currentJob.renderedClips}
                onRenderClip={handleRenderClip}
                onAddCustomClip={handleCustomClip}
                renderingClipId={renderingClipId}
                renderProgress={currentJob.status === 'rendering' ? currentJob.progress : undefined}
                renderStage={currentJob.status === 'rendering' ? currentJob.stageMessage : undefined}
                videoDuration={currentJob.metadata?.duration}
                aspectRatio={aspectRatio}
                cropMode={cropMode}
                subtitleStyle={subtitleStyle}
                splitMode={splitMode}
                gameplayCropMode={gameplayCropMode}
                customPrompt={currentJob.customPrompt}
                targetDuration={currentJob.targetDuration}
              />
            </div>
          </div>
        )}
      </main>

      {/* API Key & Engine Config Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        config={config}
        onConfigSaved={loadSettings}
      />

      {/* Studio Status Footer */}
      <footer className="border-t border-studio-subtle/60 py-4 px-6 text-center text-xs font-mono text-studio-muted">
        <span>KlipStudio AI Production Engine · Deepgram Nova-3 Word STT · Claude 3.5 Sonnet Bedrock · FFmpeg 9.0 Pro</span>
      </footer>
    </div>
  );
};
