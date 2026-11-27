import EventEmitter from 'events';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { VideoMetadata, getVideoMetadata, downloadVideoAndAudio } from './ytdlp';
import { TranscriptionResult, transcribeAudio } from './deepgram';
import { ViralClip, analyzeViralMoments } from './bedrock';
import { generateAssSubtitles, generateSrtSubtitles, SubtitleStylePreset } from './subtitles';
import { renderClip, probeVideoMetadata, extractAudioMp3, generateThumbnail } from './ffmpeg';
import { getConfig } from './config';
import { upsertDbJob, getAllDbJobs } from './db';
import { detectFaceCrop } from './face_detector';
import { generateIndonesianVoiceover } from './tts';
import { generateHookCardPng, ensureDefaultWatermarkLogo } from './hookCard';
import { detectPodcastLayout } from './podcast_layout';
import { detectScenesAndKeyframes } from './sceneDetector';
import { analyzeAudioEnergyAndEmotion } from './audioAnalyzer';
import { analyzeFramesWithMiniMaxVision } from './minimaxVision';

export interface ProjectJob {
  id: string;
  url: string;
  sourceType?: 'youtube' | 'upload';
  localFilePath?: string;
  originalFileName?: string;
  mode?: 'clipper' | 'subtitle_only';
  sourceChannelName?: string;
  framingLayout?: 'standard' | 'streamer_split' | 'podcast_dynamic' | 'podcast_speaker';
  language?: string;
  status: 'idle' | 'downloading' | 'transcribing' | 'analyzing' | 'ready' | 'rendering' | 'error';
  progress: number;
  stageMessage: string;
  error?: string;
  metadata?: VideoMetadata;
  transcription?: TranscriptionResult;
  clips: ViralClip[];
  renderedClips: Record<string, {
    aspectRatio: string;
    cropMode: string;
    style: string;
    splitMode?: boolean;
    gameplayCropMode?: string;
    enableWatermark?: boolean;
    enableHookCard?: boolean;
    enableHookVoiceover?: boolean;
    videoUrl: string;
    srtUrl: string;
    assUrl: string;
    outputPath: string;
  }>;
  customPrompt?: string;
  targetDuration?: '30s' | '60s' | '120s' | 'custom' | 'auto';
  customDurationMin?: number;
  customDurationMax?: number;
  aspectRatio?: string;
  cropMode?: string;
  style?: string;
  splitMode?: boolean;
  gameplayCropMode?: string;
  autoRender?: boolean;
  autoRenderOptions?: {
    aspectRatio?: '16:9' | '9:16';
    cropMode?: 'blur' | 'center';
    style?: SubtitleStylePreset;
    splitMode?: boolean;
    gameplayCropMode?: 'blur' | 'center';
    framingLayout?: 'standard' | 'streamer_split' | 'podcast_dynamic' | 'podcast_speaker';
    enableWatermark?: boolean;
    enableHookCard?: boolean;
    enableHookVoiceover?: boolean;
    clippingAccountName?: string;
    sourceCreditText?: string;
  };
  createdAt: number;
}

class JobManager extends EventEmitter {
  private jobs: Map<string, ProjectJob> = new Map();
  private dataDir = path.resolve(process.cwd(), 'data');

  constructor() {
    super();
    this.loadPersisted();
  }

  private loadPersisted() {
    try {
      const file = path.join(this.dataDir, 'projects.json');
      if (fs.existsSync(file)) {
        const raw = JSON.parse(fs.readFileSync(file, 'utf-8'));
        for (const j of raw) {
          this.jobs.set(j.id, j);
        }
      }
    } catch (e) {
      console.error('Failed to load persisted projects:', e);
    }
  }

  async initFromDb() {
    try {
      const dbJobs = await getAllDbJobs();
      if (dbJobs && dbJobs.length > 0) {
        for (const j of dbJobs) {
          this.jobs.set(j.id, j);
        }
        this.persist();
        console.log(`📦 Loaded ${dbJobs.length} project jobs from PostgreSQL!`);
      }
    } catch (e) {
      console.warn('Failed to load initial jobs from PostgreSQL:', e);
    }
  }

  private lastPersistTimestamps = new Map<string, number>();
  private pendingPersistTimers = new Map<string, NodeJS.Timeout>();

  private persist(jobToSave?: ProjectJob) {
    try {
      const file = path.join(this.dataDir, 'projects.json');
      const list = Array.from(this.jobs.values());
      fs.writeFileSync(file, JSON.stringify(list, null, 2), 'utf-8');
    } catch (e) {
      console.error('Failed to persist projects:', e);
    }

    if (jobToSave) {
      upsertDbJob(jobToSave).catch((err) => console.warn('Async DB job upsert error:', err));
    }
  }

  getJob(id: string): ProjectJob | undefined {
    return this.jobs.get(id);
  }

  async getJobAsync(id: string): Promise<ProjectJob | undefined> {
    let job = this.jobs.get(id);
    if (!job) {
      try {
        const { getDbJob } = await import('./db');
        const dbJob = await getDbJob(id);
        if (dbJob) {
          this.jobs.set(id, dbJob);
          job = dbJob;
        }
      } catch (e: any) {
        console.warn(`Failed to fetch job ${id} from database:`, e.message);
      }
    }
    return job;
  }

  getAllJobs(): ProjectJob[] {
    return Array.from(this.jobs.values()).sort((a, b) => b.createdAt - a.createdAt);
  }

  addCustomClip(jobId: string, startTime: number, endTime: number, title?: string): ViralClip {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error('Job not found');
    const videoDur = job.metadata?.duration || 7200;
    const validStart = Math.max(0, Math.min(startTime, Math.max(0, videoDur - 1)));
    const validEnd = Math.min(videoDur, Math.max(validStart + 1, endTime));
    const duration = Math.round(validEnd - validStart);

    const clipId = `custom_${Date.now().toString(36)}_${Math.random().toString(36).substr(2, 4)}`;
    const formatT = (s: number) => {
      const m = Math.floor(s / 60);
      const sec = Math.floor(s % 60);
      return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
    };
    const clipTitle = title?.trim() || `Custom Clip (${formatT(validStart)} - ${formatT(validEnd)})`;

    const customClip: ViralClip = {
      id: clipId,
      title: clipTitle,
      hook: `Momen custom pilihan pengguna (${formatT(validStart)} - ${formatT(validEnd)})`,
      hook_summary: clipTitle,
      start_time: validStart,
      end_time: validEnd,
      duration,
      viral_score: 95,
      virality_reason: `Dipilih manual oleh pengguna (${formatT(validStart)} - ${formatT(validEnd)})`,
      hashtags: ['#customclip', '#viral', '#klipstudio'],
      summary: `Klip durasi ${duration} detik dari menit ${formatT(validStart)} sampai ${formatT(validEnd)}`,
    };

    job.clips.unshift(customClip);
    this.persist(job);
    this.emit(`progress:${jobId}`, job);
    return customClip;
  }

  createJob(
    url: string,
    language: string = 'auto',
    options?: {
      sourceType?: 'youtube' | 'upload';
      localFilePath?: string;
      originalFileName?: string;
      mode?: 'clipper' | 'subtitle_only';
      sourceChannelName?: string;
      customPrompt?: string;
      targetDuration?: '30s' | '60s' | '120s' | 'custom' | 'auto';
      customDurationMin?: number;
      customDurationMax?: number;
      aspectRatio?: string;
      cropMode?: string;
      style?: string;
      splitMode?: boolean;
      gameplayCropMode?: string;
      autoRender?: boolean;
      autoRenderOptions?: {
        aspectRatio?: '16:9' | '9:16';
        cropMode?: 'blur' | 'center';
        style?: SubtitleStylePreset;
        splitMode?: boolean;
        gameplayCropMode?: 'blur' | 'center';
        framingLayout?: 'standard' | 'streamer_split' | 'podcast_dynamic' | 'podcast_speaker';
        enableWatermark?: boolean;
        enableHookCard?: boolean;
        enableHookVoiceover?: boolean;
        clippingAccountName?: string;
        sourceCreditText?: string;
      };
    }
  ): ProjectJob {
    // Generate clean ID from timestamp or url
    const id = 'job_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 5);
    const job: ProjectJob = {
      id,
      url,
      sourceType: options?.sourceType || 'youtube',
      localFilePath: options?.localFilePath,
      originalFileName: options?.originalFileName,
      mode: options?.mode || 'clipper',
      sourceChannelName: options?.sourceChannelName,
      language,
      customPrompt: options?.customPrompt,
      targetDuration: options?.targetDuration,
      customDurationMin: options?.customDurationMin,
      customDurationMax: options?.customDurationMax,
      aspectRatio: options?.aspectRatio,
      cropMode: options?.cropMode,
      style: options?.style,
      splitMode: options?.splitMode,
      gameplayCropMode: options?.gameplayCropMode,
      autoRender: options?.autoRender,
      autoRenderOptions: options?.autoRenderOptions,
      status: 'idle',
      progress: 0,
      stageMessage: 'Job initialized',
      clips: [],
      renderedClips: {},
      createdAt: Date.now(),
    };
    this.jobs.set(id, job);
    this.persist(job);
    return job;
  }

  updateJob(id: string, updates: Partial<ProjectJob>) {
    const job = this.jobs.get(id);
    if (!job) return;
    const oldStatus = job.status;
    Object.assign(job, updates);
    this.emit(`progress:${id}`, job);

    const isStatusChange = updates.status && updates.status !== oldStatus;
    const isTerminal = job.status === 'ready' || job.status === 'error';
    const now = Date.now();
    const lastTime = this.lastPersistTimestamps.get(id) || 0;

    if (isStatusChange || isTerminal || (now - lastTime >= 1500)) {
      if (this.pendingPersistTimers.has(id)) {
        clearTimeout(this.pendingPersistTimers.get(id)!);
        this.pendingPersistTimers.delete(id);
      }
      this.lastPersistTimestamps.set(id, now);
      this.persist(job);
    } else {
      // Debounce intermediate streaming progress (prevents Postgres connection timeout)
      if (!this.pendingPersistTimers.has(id)) {
        const timer = setTimeout(() => {
          this.pendingPersistTimers.delete(id);
          this.lastPersistTimestamps.set(id, Date.now());
          const cur = this.jobs.get(id);
          if (cur) this.persist(cur);
        }, 1500);
        this.pendingPersistTimers.set(id, timer);
      }
    }
  }

  async processVideo(jobId: string) {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error('Job not found');

    const config = getConfig();

    try {
      const downloadsDir = path.resolve(this.dataDir, 'downloads');
      const videoPath = path.resolve(downloadsDir, `${job.id}.mp4`);
      const audioPath = path.resolve(downloadsDir, `${job.id}.mp3`);
      let metadata: VideoMetadata;

      if (job.sourceType === 'upload') {
        // Source is direct video upload (from Web UI or Telegram)
        this.updateJob(jobId, {
          status: 'downloading',
          progress: 10,
          stageMessage: 'Memvalidasi file video yang diunggah & memeriksa metadata...',
        });

        // Ensure file is placed at videoPath
        if (job.localFilePath && job.localFilePath !== videoPath && fs.existsSync(job.localFilePath)) {
          fs.copyFileSync(job.localFilePath, videoPath);
        }

        if (!fs.existsSync(videoPath)) {
          throw new Error('File video lokal tidak ditemukan di penyimpanan server.');
        }

        // Probe duration, width, height with ffprobe
        const probed = await probeVideoMetadata(videoPath);
        const title = job.originalFileName
          ? path.basename(job.originalFileName, path.extname(job.originalFileName))
          : `Video Unggahan ${new Date().toLocaleDateString('id-ID')}`;

        // Generate thumbnail
        const thumbDir = path.resolve(this.dataDir, 'thumbnails');
        const thumbPath = path.resolve(thumbDir, `${job.id}.jpg`);
        await generateThumbnail(videoPath, thumbPath, Math.min(1.0, probed.duration > 2 ? probed.duration / 3 : 0.5));

        metadata = {
          id: job.id,
          title,
          duration: probed.duration,
          thumbnail: `/media/thumbnails/${job.id}.jpg`,
          uploader: 'Direct Upload',
          viewCount: 1,
          description: `Direct video upload: ${job.originalFileName || `${job.id}.mp4`}`,
        };

        this.updateJob(jobId, {
          metadata,
          progress: 25,
          stageMessage: `Video terverifikasi: "${title}" (${Math.floor(probed.duration)}s, ${probed.width}x${probed.height})`
        });

        // Extract and compress audio to 16kHz mono MP3 for Deepgram Nova-3
        this.updateJob(jobId, {
          progress: 35,
          stageMessage: 'Mengekstrak & mengompresi track audio untuk Deepgram Nova-3...',
        });
        await extractAudioMp3(videoPath, audioPath);

      } else {
        // Step 1: Video details via yt-dlp
        this.updateJob(jobId, {
          status: 'downloading',
          progress: 5,
          stageMessage: 'Fetching YouTube video metadata...'
        });

        metadata = await getVideoMetadata(job.url);
        this.updateJob(jobId, { metadata, progress: 15, stageMessage: `Found "${metadata.title}"` });

        // Step 2: Download video & extract audio
        await downloadVideoAndAudio(
          job.url,
          downloadsDir,
          job.id,
          (progress, stage) => {
            this.updateJob(jobId, { progress: Math.min(45, Math.floor(15 + progress * 0.3)), stageMessage: stage });
          }
        );

        // If duration was not available in YouTube metadata (e.g. YouTube Live / VOD stream), probe with ffprobe
        if (!metadata.duration || metadata.duration <= 0) {
          try {
            const probed = await probeVideoMetadata(videoPath);
            if (probed.duration > 0) {
              metadata.duration = probed.duration;
              this.updateJob(jobId, { metadata });
            }
          } catch (e) {}
        }
      }

      // Step 3: Transcription with Deepgram Nova-3 (with Nova-2 fallback)
      const targetLang = (job.language || 'auto').toUpperCase();
      this.updateJob(jobId, {
        status: 'transcribing',
        progress: 45,
        stageMessage: `Transcribing speech with Deepgram Nova-3 (${targetLang})...`
      });

      const transcription = await transcribeAudio(
        audioPath,
        config.deepgramApiKey,
        {
          language: job.language || 'auto',
          model: 'nova-3',
        },
        (progress, stage) => {
          this.updateJob(jobId, { progress: Math.min(70, Math.floor(45 + progress * 0.25)), stageMessage: stage });
        }
      );

      // Fallback duration check from transcription utterances if still 0
      if (!metadata.duration || metadata.duration <= 0) {
        const lastUtterance = transcription.utterances[transcription.utterances.length - 1];
        if (lastUtterance && lastUtterance.end > 0) {
          metadata.duration = Math.ceil(lastUtterance.end);
        } else {
          metadata.duration = 60; // Safe default
        }
        this.updateJob(jobId, { metadata });
      }

      this.updateJob(jobId, { transcription, progress: 70, stageMessage: 'Transcription complete!' });

      // If Mode Subtitle Saja, bypass clip segmentation and prepare full-video subtitle clip
      if (job.mode === 'subtitle_only') {
        const fullClip: ViralClip = {
          id: 'clip-1',
          title: job.metadata?.title ? `${job.metadata.title} (Subtitle Saja)` : 'Video Lengkap Ber-subtitle',
          hook: 'Video lengkap dengan transkripsi & subtitle kinetik presisi Deepgram Nova-3',
          hook_summary: job.metadata?.title ? job.metadata.title.slice(0, 40) : 'Video Lengkap dengan Subtitle',
          start_time: 0,
          end_time: metadata.duration,
          duration: metadata.duration,
          viral_score: 100,
          virality_reason: 'Mode Subtitle Saja (Full Video Transcription & Kinetic Subtitle Overlay).',
          hashtags: ['#subtitles', '#video', '#full', '#content'],
          summary: 'Transkripsi audio lengkap siap dirender dengan subtitle kinetik.',
        };

        this.updateJob(jobId, {
          status: 'ready',
          progress: 100,
          stageMessage: 'Mode Subtitle Saja siap! Transkripsi lengkap selesai.',
          clips: [fullClip],
        });
        return;
      }

      // Step 4: Hybrid AI Highlight Detection (Audio Energy + PySceneDetect + MiniMax Vision + Claude Bedrock)
      let hybridContext: any = undefined;
      if (config.enableHybridHighlight !== false) {
        const tempFramesDir = path.resolve(this.dataDir, 'temp', `${job.id}_frames`);
        try {
          this.updateJob(jobId, {
            status: 'analyzing',
            progress: 72,
            stageMessage: '🔊 Menganalisis energi audio, tawa & emosi suara...'
          });
          const audioResult = await analyzeAudioEnergyAndEmotion(audioPath, transcription, metadata.duration);

          this.updateJob(jobId, {
            status: 'analyzing',
            progress: 77,
            stageMessage: '🎬 Memecah scene & mengambil frame penting (FFmpeg + PySceneDetect)...'
          });
          const priorityTimestamps = audioResult.peaks.map((p) => p.start + 1.5);
          const sceneResult = await detectScenesAndKeyframes(videoPath, tempFramesDir, {
            maxKeyframes: 10,
            priorityTimestamps,
            durationSec: metadata.duration,
          });

          let visualContexts: any[] = [];
          if (config.minimaxApiKey && config.minimaxApiKey.trim() && sceneResult.keyframes.length > 0) {
            this.updateJob(jobId, {
              status: 'analyzing',
              progress: 83,
              stageMessage: `👁️ Menganalisis ${sceneResult.keyframes.length} frame visual dengan MiniMax Vision...`
            });
            visualContexts = await analyzeFramesWithMiniMaxVision(sceneResult.keyframes, {
              minimaxApiKey: config.minimaxApiKey,
              minimaxApiUrl: config.minimaxApiUrl,
              minimaxModel: config.minimaxModel,
            });
          }

          hybridContext = {
            sceneEngine: sceneResult.engine,
            scenes: sceneResult.scenes,
            audioPeaks: audioResult.peaks,
            visualContexts,
          };
          console.log(
            `[HybridHighlight] Job ${job.id}: ${sceneResult.totalScenes} scenes (${sceneResult.engine}), ` +
            `${audioResult.peaks.length} audio peaks, ${visualContexts.length} vision frames.`
          );
        } catch (hybridErr: any) {
          console.warn(`[HybridHighlight] Non-fatal error, proceeding with transcript-only Claude analysis: ${hybridErr.message}`);
        } finally {
          try {
            if (fs.existsSync(tempFramesDir)) {
              fs.rmSync(tempFramesDir, { recursive: true, force: true });
            }
          } catch {}
        }
      }

      // Step 5: Analyze & Fuse all signals with Claude on Bedrock
      this.updateJob(jobId, {
        status: 'analyzing',
        progress: 88,
        stageMessage: '🧠 Menggabungkan seluruh sinyal (Audio + Visual + Transkrip) dengan Claude Bedrock...'
      });

      const clips = await analyzeViralMoments(
        transcription,
        {
          awsRegion: config.awsRegion,
          awsAccessKeyId: config.awsAccessKeyId,
          awsSecretAccessKey: config.awsSecretAccessKey,
          bedrockModelId: config.bedrockModelId,
          bedrockApiUrl: config.bedrockApiUrl,
          bedrockCloudApiKey: config.bedrockCloudApiKey,
          bedrockModel: config.bedrockModel,
          anthropicApiKey: config.anthropicApiKey,
        },
        metadata.title,
        metadata.duration,
        (progress, stage) => {
          this.updateJob(jobId, { progress: Math.min(98, Math.floor(88 + progress * 0.1)), stageMessage: stage });
        },
        {
          customPrompt: job.customPrompt,
          targetDuration: job.targetDuration,
          customDurationMin: job.customDurationMin,
          customDurationMax: job.customDurationMax,
          hybridContext,
        }
      );

      this.updateJob(jobId, {
        status: 'ready',
        progress: 100,
        stageMessage: `Discovered ${clips.length} high-potential viral clip segments!`,
        clips,
      });

      // Direct Render if requested
      if (job.autoRender && clips.length > 0) {
        const opts = job.autoRenderOptions || {};
        const targetClip = clips[0];
        console.log(`[AutoRender] Automatically rendering first clip ${targetClip.id} for job ${job.id}`);
        this.renderClipSegment(
          job.id,
          targetClip.id,
          opts.aspectRatio || '9:16',
          opts.cropMode || 'blur',
          opts.style || 'hormozi',
          opts
        ).catch((err) => {
          console.error(`[AutoRender] Failed to auto-render clip:`, err);
        });
      }

    } catch (err: any) {
      console.error('Video processing error:', err);
      this.updateJob(jobId, {
        status: 'error',
        error: err.message || 'Unknown processing error',
        stageMessage: `Failed: ${err.message}`,
      });
    }
  }

  async renderClipSegment(
    jobId: string,
    clipId: string,
    aspectRatio: '16:9' | '9:16',
    cropMode: 'blur' | 'center' = 'blur',
    style: SubtitleStylePreset = 'hormozi',
    options?: {
      splitMode?: boolean;
      gameplayCropMode?: 'blur' | 'center';
      enableWatermark?: boolean;
      enableHookCard?: boolean;
      enableHookVoiceover?: boolean;
      clippingAccountName?: string;
      sourceCreditText?: string;
    }
  ) {
    let job = this.jobs.get(jobId);
    if (!job) {
      job = await this.getJobAsync(jobId);
    }
    if (!job) throw new Error('Job not found');

    const clip = job.clips.find((c) => c.id === clipId);
    if (!clip) throw new Error('Clip not found');

    const config = getConfig();
    const videoPath = path.resolve(this.dataDir, 'downloads', `${job.id}.mp4`);
    if (!fs.existsSync(videoPath)) throw new Error('Source video file missing');

    const isSplit = Boolean(options?.splitMode);
    const gameplayCrop = options?.gameplayCropMode || 'blur';

    const framingLayout = options?.framingLayout || (isSplit ? 'streamer_split' : 'standard');
    const isPodcast = framingLayout === 'podcast_dynamic' || framingLayout === 'podcast_speaker';

    // Settings & Toggles
    const enableWatermark = options?.enableWatermark ?? config.enableWatermark ?? false;
    const enableHookCard = options?.enableHookCard ?? config.enableHookCard ?? false;
    const enableHookVoiceover = options?.enableHookVoiceover ?? config.enableHookVoiceover ?? false;
    const clippingAccount = options?.clippingAccountName || config.clippingAccountName || '@klipstudio_id';
    const sourceCredit = options?.sourceCreditText || job.sourceChannelName || (
      config.enableSourceAttribution !== false && job.metadata?.uploader && job.metadata.uploader !== 'Direct Upload'
        ? `CR: ${job.metadata.uploader}`
        : ''
    );

    // Sanitize aspect ratio for safe filenames without colon delimiters (e.g. 9-16)
    const safeAspect = aspectRatio.replace(/:/g, '-');
    let renderKey = `${clipId}_${safeAspect}_${framingLayout}_${style}`;
    if (framingLayout === 'streamer_split') {
      renderKey = `${clipId}_split_${gameplayCrop}_${style}`;
    }
    if (enableWatermark) renderKey += '_wm';
    if (enableHookCard) renderKey += '_card';
    if (enableHookVoiceover) renderKey += '_vo';

    const outputFilename = `${job.id}_${renderKey}.mp4`;
    const outputPath = path.resolve(this.dataDir, 'clips', outputFilename);
    const assPath = path.resolve(this.dataDir, 'subtitles', `${job.id}_${renderKey}.ass`);
    const srtPath = path.resolve(this.dataDir, 'subtitles', `${job.id}_${renderKey}.srt`);

    // Guard against out-of-range timestamps from AI hallucinations
    const videoDur = job.metadata?.duration || 0;
    let clipStart = clip.start_time;
    let clipEnd = clip.end_time;
    if (videoDur > 0 && clipStart >= videoDur - 1) {
      console.warn(`[renderClipSegment] Clamping clip start_time ${clipStart} to within video duration ${videoDur}`);
      clipStart = Math.max(0, videoDur - Math.min(clip.duration, 30));
      clipEnd = Math.min(videoDur, clipStart + clip.duration);
    }

    this.updateJob(jobId, {
      status: 'rendering',
      progress: 5,
      stageMessage: `Mempersiapkan render untuk "${clip.title}"...`,
    });

    // 1. Framing & Detection (Facecam Split or Podcast Multi-Grid / Speaker Tracking)
    let faceCrop: any = undefined;
    let podcastLayout: any = undefined;

    if (isPodcast) {
      const modeLabel = framingLayout === 'podcast_speaker' ? 'Active Speaker Tracking' : 'Adaptive Multi-Grid';
      this.updateJob(jobId, {
        status: 'rendering',
        stageMessage: `Menganalisis sudut kamera & wajah podcast (${modeLabel}) untuk "${clip.title}"...`,
      });
      podcastLayout = await detectPodcastLayout(
        videoPath,
        clipStart,
        clipEnd,
        framingLayout,
        job.transcription
      );
    } else if (isSplit || framingLayout === 'streamer_split') {
      this.updateJob(jobId, {
        status: 'rendering',
        stageMessage: `Detecting facecam & framing 1/3 Face + 2/3 Gameplay for "${clip.title}"...`,
      });
      const detection = await detectFaceCrop(videoPath, clipStart + 1.0);
      faceCrop = detection.crop;
    } else {
      this.updateJob(jobId, {
        status: 'rendering',
        stageMessage: `Burning subtitles & framing ${aspectRatio} for "${clip.title}"...`,
      });
    }

    // 2. Generate Hook Voiceover (if enabled)
    let voPath: string | undefined = undefined;
    let hookDuration = 3.5;
    const hookSpeechText = clip.hook_summary || clip.hook || clip.title;

    if (enableHookVoiceover && hookSpeechText.trim()) {
      try {
        this.updateJob(jobId, {
          stageMessage: `Membuat Indonesian Voiceover AI: "${hookSpeechText.slice(0, 35)}..."`,
        });
        const targetVoFile = path.resolve(this.dataDir, 'tts', `${job.id}_${clip.id}_vo.mp3`);
        const voResult = await generateIndonesianVoiceover(hookSpeechText, targetVoFile, {
          voice: config.voiceGender === 'female' ? 'id-ID-GadisNeural' : 'id-ID-ArdiNeural',
        });
        voPath = voResult.audioPath;
        hookDuration = voResult.duration;
      } catch (voErr: any) {
        console.warn('Voiceover generation skipped due to error:', voErr.message);
      }
    }

    // 3. Generate Retro Window Hook Card PNG (if enabled)
    let cardPath: string | undefined = undefined;
    if (enableHookCard && hookSpeechText.trim()) {
      try {
        this.updateJob(jobId, {
          stageMessage: 'Membuat Retro Window Hook Card overlay...',
        });
        const targetCardFile = path.resolve(this.dataDir, 'cards', `${job.id}_${clip.id}_card.png`);
        cardPath = await generateHookCardPng({
          text: hookSpeechText,
          handle: clippingAccount,
          width: aspectRatio === '9:16' ? 1080 : 1920,
          height: aspectRatio === '9:16' ? 1920 : 1080,
          outputPath: targetCardFile,
        });
      } catch (cardErr: any) {
        console.warn('Hook card generation skipped due to error:', cardErr.message);
      }
    }

    // 4. Moving Watermark Logo setup (if enabled)
    let activeWatermarkPath: string | undefined = undefined;
    if (enableWatermark) {
      if (config.watermarkPath && fs.existsSync(config.watermarkPath)) {
        activeWatermarkPath = config.watermarkPath;
      } else {
        const defaultWmFile = path.resolve(this.dataDir, 'watermark', 'logo.png');
        activeWatermarkPath = await ensureDefaultWatermarkLogo(defaultWmFile, clippingAccount.replace('@', '') || 'KLIPSTUDIO AI');
      }
    }

    // 5. Generate ASS and SRT subtitle files
    const subtitleOffset = (voPath && hookDuration) ? hookDuration : 0;
    const words = job.transcription?.words || [];
    generateAssSubtitles(words, clipStart, clipEnd, assPath, {
      aspectRatio,
      style,
      uppercase: true,
      wordsPerPhrase: 3,
      timeOffset: subtitleOffset,
    });
    generateSrtSubtitles(words, clipStart, clipEnd, srtPath, subtitleOffset);

    // 6. Render using FFmpeg
    await renderClip({
      sourceVideoPath: videoPath,
      startTime: clipStart,
      endTime: clipEnd,
      outputVideoPath: outputPath,
      assSubtitlePath: assPath,
      aspectRatio,
      cropMode,
      splitMode: isSplit,
      gameplayCropMode: gameplayCrop,
      framingLayout,
      podcastLayout,
      faceCrop,
      watermarkPath: activeWatermarkPath,
      hookCardPath: cardPath,
      hookVoiceoverPath: voPath,
      hookDuration,
      sourceCreditText: sourceCredit,
      onProgress: (progress, stage) => {
        this.emit(`renderProgress:${jobId}:${clipId}`, { progress, stage });
        const curJob = this.jobs.get(jobId);
        if (curJob) {
          curJob.status = 'rendering';
          curJob.progress = progress;
          curJob.stageMessage = stage;
          this.emit(`progress:${jobId}`, curJob);
        }
      },
    });

    job.renderedClips[renderKey] = {
      aspectRatio,
      cropMode,
      style,
      splitMode: isSplit,
      gameplayCropMode: gameplayCrop,
      framingLayout,
      enableWatermark,
      enableHookCard,
      enableHookVoiceover,
      videoUrl: `/media/clips/${outputFilename}`,
      srtUrl: `/media/subtitles/${job.id}_${renderKey}.srt`,
      assUrl: `/media/subtitles/${job.id}_${renderKey}.ass`,
      outputPath,
    };

    // Also register legacy colon-delimited key (e.g. 9:16) for backward compatibility
    const legacyKey = renderKey.replace(/9-16/g, '9:16').replace(/16-9/g, '16:9');
    if (legacyKey !== renderKey) {
      job.renderedClips[legacyKey] = job.renderedClips[renderKey];
    }

    this.updateJob(jobId, {
      status: 'ready',
      stageMessage: `Clip rendered successfully!`,
      renderedClips: { ...job.renderedClips },
    });

    return job.renderedClips[renderKey];
  }
}

export const jobManager = new JobManager();
