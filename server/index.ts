import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { getConfig, saveConfig, initConfigFromDb } from './services/config';
import { verifyDeepgramKey } from './services/deepgram';
import { verifyBedrockConnection } from './services/bedrock';
import { jobManager } from './services/jobs';
import { renderClip } from './services/ffmpeg';
import { generateAssSubtitles, generateSrtSubtitles } from './services/subtitles';
import { initTelegramBot } from './services/telegram';
import { initDb, isDbActive } from './services/db';

const app = express();
const PORT = process.env.PORT || 5001;

app.use(cors());
app.use(express.json());

// Serve media files with HTTP 206 Partial Content (essential for video timeline scrubbing)
app.use('/media', (req, res, next) => {
  const filePath = path.resolve(process.cwd(), 'data', req.path.replace(/^\//, ''));
  if (!fs.existsSync(filePath)) {
    return res.status(404).send('File not found');
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range && (filePath.endsWith('.mp4') || filePath.endsWith('.mp3'))) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunksize = end - start + 1;
    const file = fs.createReadStream(filePath, { start, end });
    const head = {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': filePath.endsWith('.mp4') ? 'video/mp4' : 'audio/mp3',
    };
    res.writeHead(206, head);
    file.pipe(res);
  } else {
    const head = {
      'Content-Length': fileSize,
      'Content-Type': filePath.endsWith('.mp4')
        ? 'video/mp4'
        : filePath.endsWith('.mp3')
        ? 'audio/mp3'
        : filePath.endsWith('.jpg') || filePath.endsWith('.jpeg')
        ? 'image/jpeg'
        : filePath.endsWith('.png')
        ? 'image/png'
        : filePath.endsWith('.srt')
        ? 'text/plain'
        : filePath.endsWith('.ass')
        ? 'text/plain'
        : 'application/octet-stream',
    };
    res.writeHead(200, head);
    fs.createReadStream(filePath).pipe(res);
  }
});

// Health check
app.get('/api/health', (req, res) => {
  const ffmpegExists = fs.existsSync(path.resolve(process.cwd(), 'bin', 'ffmpeg'));
  const ytdlpExists = fs.existsSync(path.resolve(process.cwd(), 'bin', 'yt-dlp'));
  res.json({
    status: 'ok',
    ffmpeg: ffmpegExists ? 'bundled-full' : 'system',
    ytdlp: ytdlpExists ? 'ready' : 'missing',
    database: isDbActive() ? 'connected (postgresql)' : 'standalone (disk/json)',
    time: new Date().toISOString(),
  });
});

// Config endpoints
app.get('/api/config', (req, res) => {
  const config = getConfig();
  res.json({
    hasDeepgramKey: Boolean(config.deepgramApiKey && config.deepgramApiKey.trim()),
    hasBedrockCredentials: Boolean(config.awsAccessKeyId && config.awsSecretAccessKey),
    hasBedrockCloudKey: Boolean(config.bedrockCloudApiKey && config.bedrockCloudApiKey.trim()),
    hasAnthropicKey: Boolean(config.anthropicApiKey && config.anthropicApiKey.trim()),
    hasMinimaxKey: Boolean(config.minimaxApiKey && config.minimaxApiKey.trim()),
    hasTelegramToken: Boolean(config.telegramBotToken && config.telegramBotToken.trim()),
    isPostgresConnected: isDbActive(),
    minimaxApiUrl: config.minimaxApiUrl || 'https://api.minimax.io/v1/chat/completions',
    minimaxModel: config.minimaxModel || 'MiniMax-Text-01',
    enableHybridHighlight: config.enableHybridHighlight !== false,
    bedrockApiUrl: config.bedrockApiUrl || 'https://api.bedrock.com.de/v1/messages',
    bedrockModel: config.bedrockModel || 'claude-sonnet-5-5',
    awsRegion: config.awsRegion || 'us-east-1',
    bedrockModelId: config.bedrockModelId || 'anthropic.claude-3-5-sonnet-20241022-v2:0',
    defaultAspectRatio: config.defaultAspectRatio || '9:16',
    defaultCropMode: config.defaultCropMode || 'blur',
    defaultSubtitleStyle: config.defaultSubtitleStyle || 'hormozi',
    streamerSplitMode: config.streamerSplitMode || false,
    gameplayCropMode: config.gameplayCropMode || 'blur',
    watermarkPath: config.watermarkPath || '',
    watermarkUrl: config.watermarkUrl || '',
    enableWatermark: Boolean(config.enableWatermark),
    enableHookCard: config.enableHookCard !== false,
    enableHookVoiceover: config.enableHookVoiceover !== false,
    clippingAccountName: config.clippingAccountName || '@klipstudio_id',
    voiceGender: config.voiceGender || 'male',
    enableSourceAttribution: config.enableSourceAttribution !== false,
  });
});

// Configure Multer for watermark logo uploads
const watermarkStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.resolve(process.cwd(), 'data', 'watermark');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `watermark_${Date.now()}${ext}`);
  },
});
const watermarkUpload = multer({
  storage: watermarkStorage,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15MB max for logo
});

app.post('/api/config/watermark', watermarkUpload.single('watermark'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Tidak ada file logo watermark yang diunggah.' });
  }
  const watermarkPath = req.file.path;
  const watermarkUrl = `/media/watermark/${path.basename(watermarkPath)}`;
  saveConfig({
    watermarkPath,
    watermarkUrl,
    enableWatermark: true,
  });
  res.json({
    success: true,
    watermarkPath,
    watermarkUrl,
    message: 'Logo watermark berhasil diunggah & disimpan!',
  });
});

app.post('/api/config', (req, res) => {
  const updated = saveConfig(req.body);
  if (req.body.telegramBotToken !== undefined) {
    initTelegramBot();
  }
  res.json({ success: true, config: updated });
});

app.post('/api/config/test-deepgram', async (req, res) => {
  const { apiKey } = req.body;
  const keyToTest = apiKey || getConfig().deepgramApiKey;
  const result = await verifyDeepgramKey(keyToTest || '');
  res.json(result);
});

app.post('/api/config/test-bedrock', async (req, res) => {
  const current = getConfig();
  const configToTest = {
    bedrockApiUrl: req.body.bedrockApiUrl || current.bedrockApiUrl,
    bedrockCloudApiKey: req.body.bedrockCloudApiKey || current.bedrockCloudApiKey,
    bedrockModel: req.body.bedrockModel || current.bedrockModel,
    awsRegion: req.body.awsRegion || current.awsRegion,
    awsAccessKeyId: req.body.awsAccessKeyId || current.awsAccessKeyId,
    awsSecretAccessKey: req.body.awsSecretAccessKey || current.awsSecretAccessKey,
    bedrockModelId: req.body.bedrockModelId || current.bedrockModelId,
    anthropicApiKey: req.body.anthropicApiKey || current.anthropicApiKey,
  };
  const result = await verifyBedrockConnection(configToTest);
  res.json(result);
});

// Job Endpoints
app.get('/api/jobs', (req, res) => {
  res.json(jobManager.getAllJobs());
});

app.get('/api/jobs/:id', (req, res) => {
  const job = jobManager.getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

app.post('/api/jobs', async (req, res) => {
  const {
    url,
    language = 'auto',
    customPrompt,
    targetDuration = 'auto',
    customDurationMin,
    customDurationMax,
    mode = 'clipper',
    sourceChannelName,
  } = req.body;
  if (!url || typeof url !== 'string' || !url.trim()) {
    return res.status(400).json({ error: 'Valid YouTube URL is required' });
  }

  const job = jobManager.createJob(
    url.trim(),
    typeof language === 'string' ? language.trim() : 'auto',
    {
      mode: mode === 'subtitle_only' ? 'subtitle_only' : 'clipper',
      sourceChannelName: typeof sourceChannelName === 'string' ? sourceChannelName.trim() : undefined,
      customPrompt: typeof customPrompt === 'string' && customPrompt.trim() ? customPrompt.trim() : undefined,
      targetDuration,
      customDurationMin: typeof customDurationMin === 'number' ? customDurationMin : (customDurationMin ? parseInt(customDurationMin, 10) : undefined),
      customDurationMax: typeof customDurationMax === 'number' ? customDurationMax : (customDurationMax ? parseInt(customDurationMax, 10) : undefined),
    }
  );

  // Start background processing pipeline
  jobManager.processVideo(job.id).catch((err) => {
    console.error(`Background job ${job.id} failed:`, err);
  });

  res.status(201).json(job);
});

// Configure Multer for direct file upload (supports up to 2GB video uploads)
const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.resolve(process.cwd(), 'data', 'downloads');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const tempId = 'upload_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 5);
    const ext = path.extname(file.originalname) || '.mp4';
    cb(null, `${tempId}${ext}`);
  },
});

const uploadMiddleware = multer({
  storage: uploadStorage,
  limits: {
    fileSize: 2000 * 1024 * 1024, // 2GB
  },
});

// Direct Video File Upload endpoint (Web UI direct upload)
app.post('/api/jobs/upload', uploadMiddleware.single('video'), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Tidak ada file video yang diunggah. Mohon pilih file video (.mp4, .mov, .webm, dll).' });
  }

  const {
    language = 'auto',
    customPrompt,
    targetDuration = 'auto',
    customDurationMin,
    customDurationMax,
    aspectRatio,
    cropMode,
    style,
    splitMode,
    gameplayCropMode,
    framingLayout,
    enableWatermark,
    enableHookCard,
    enableHookVoiceover,
    clippingAccountName,
    sourceCreditText,
    autoRender,
    mode = 'clipper',
    sourceChannelName,
  } = req.body;

  try {
    const uploadedPath = req.file.path;
    const originalFileName = req.file.originalname;
    const isAutoRender = autoRender === 'true' || autoRender === true;

    const job = jobManager.createJob(
      `upload://${encodeURIComponent(originalFileName)}`,
      typeof language === 'string' ? language.trim() : 'auto',
      {
        sourceType: 'upload',
        localFilePath: uploadedPath,
        originalFileName,
        mode: mode === 'subtitle_only' ? 'subtitle_only' : 'clipper',
        sourceChannelName: typeof sourceChannelName === 'string' ? sourceChannelName.trim() : undefined,
        customPrompt: typeof customPrompt === 'string' && customPrompt.trim() ? customPrompt.trim() : undefined,
        targetDuration,
        customDurationMin: typeof customDurationMin === 'number' ? customDurationMin : (customDurationMin ? parseInt(customDurationMin, 10) : undefined),
        customDurationMax: typeof customDurationMax === 'number' ? customDurationMax : (customDurationMax ? parseInt(customDurationMax, 10) : undefined),
        aspectRatio,
        cropMode,
        style,
        splitMode: splitMode === 'true' || splitMode === true,
        gameplayCropMode,
        autoRender: isAutoRender,
        autoRenderOptions: isAutoRender ? {
          aspectRatio: (aspectRatio === '16:9' ? '16:9' : '9:16'),
          cropMode: (cropMode === 'center' ? 'center' : 'blur'),
          style: style || 'hormozi',
          splitMode: splitMode === 'true' || splitMode === true,
          gameplayCropMode: gameplayCropMode || 'blur',
          framingLayout,
          enableWatermark: enableWatermark === 'true' || enableWatermark === true,
          enableHookCard: enableHookCard !== 'false' && enableHookCard !== false,
          enableHookVoiceover: enableHookVoiceover !== 'false' && enableHookVoiceover !== false,
          clippingAccountName,
          sourceCreditText,
        } : undefined,
      }
    );

    // Final target file path in data/downloads is {job.id}.mp4
    const finalVideoPath = path.resolve(process.cwd(), 'data', 'downloads', `${job.id}.mp4`);
    fs.renameSync(uploadedPath, finalVideoPath);
    job.localFilePath = finalVideoPath;

    // Start background processing pipeline
    jobManager.processVideo(job.id).catch((err) => {
      console.error(`Background job ${job.id} failed:`, err);
    });

    res.status(201).json(job);
  } catch (err: any) {
    console.error('Upload processing error:', err);
    res.status(500).json({ error: err.message || 'Gagal memproses file upload' });
  }
});

// SSE Event Stream for live progress updates
app.get('/api/jobs/:id/events', (req, res) => {
  const jobId = req.params.id;
  const job = jobManager.getJob(jobId);
  if (!job) return res.status(404).send('Job not found');

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  // Send current state immediately
  res.write(`data: ${JSON.stringify(job)}\n\n`);

  const onProgress = (updatedJob: any) => {
    res.write(`data: ${JSON.stringify(updatedJob)}\n\n`);
  };

  jobManager.on(`progress:${jobId}`, onProgress);

  req.on('close', () => {
    jobManager.off(`progress:${jobId}`, onProgress);
    res.end();
  });
});

// Render a specific clip
app.post('/api/jobs/:id/render', async (req, res) => {
  const { id } = req.params;
  const {
    clipId,
    aspectRatio = '9:16',
    cropMode = 'blur',
    style = 'hormozi',
    splitMode = false,
    gameplayCropMode = 'blur',
    framingLayout,
    enableWatermark,
    enableHookCard,
    enableHookVoiceover,
    clippingAccountName,
    sourceCreditText,
  } = req.body;

  if (!clipId) {
    return res.status(400).json({ error: 'clipId is required' });
  }

  try {
    const result = await jobManager.renderClipSegment(
      id,
      clipId,
      aspectRatio,
      cropMode,
      style,
      {
        splitMode: Boolean(splitMode),
        gameplayCropMode,
        framingLayout: framingLayout || (Boolean(splitMode) ? 'streamer_split' : 'standard'),
        enableWatermark: enableWatermark !== undefined ? Boolean(enableWatermark) : undefined,
        enableHookCard: enableHookCard !== undefined ? Boolean(enableHookCard) : undefined,
        enableHookVoiceover: enableHookVoiceover !== undefined ? Boolean(enableHookVoiceover) : undefined,
        clippingAccountName: typeof clippingAccountName === 'string' ? clippingAccountName : undefined,
        sourceCreditText: typeof sourceCreditText === 'string' ? sourceCreditText : undefined,
      }
    );
    res.json({ success: true, clip: result });
  } catch (err: any) {
    console.error('Render error:', err);
    res.status(500).json({ error: err.message || 'Render failed' });
  }
});

// Create custom minute range clip segment
app.post('/api/jobs/:id/custom-clip', async (req, res) => {
  const { id } = req.params;
  const { startTime, endTime, title } = req.body;

  if (startTime === undefined || endTime === undefined) {
    return res.status(400).json({ error: 'startTime dan endTime wajib diisi (dalam detik)' });
  }

  const s = parseFloat(startTime);
  const e = parseFloat(endTime);
  if (isNaN(s) || isNaN(e) || s < 0 || e <= s) {
    return res.status(400).json({ error: 'Rentang waktu tidak valid (startTime harus lebih kecil dari endTime)' });
  }

  try {
    const clip = jobManager.addCustomClip(id, s, e, title);
    res.json({ success: true, clip });
  } catch (err: any) {
    console.error('Custom clip creation error:', err);
    res.status(500).json({ error: err.message || 'Failed to create custom clip' });
  }
});

// Seed / Demo endpoint: Creates a rich trending project ready for instant testing
app.post('/api/jobs/demo', async (req, res) => {
  const sampleKey = req.body?.sample || 'podcast';
  const jobId = 'demo_' + sampleKey;

  const demoTitles: Record<string, { title: string; uploader: string; duration: number; url: string }> = {
    podcast: {
      title: 'The Brutal Truth About Leverage and Hard Work in 2026',
      uploader: 'Founders Uncensored Podcast',
      duration: 52,
      url: 'https://www.youtube.com/watch?v=sample-podcast',
    },
    tech: {
      title: 'Why Autonomous AI Agents Will Replace Middle Management',
      uploader: 'Silicon Horizons',
      duration: 48,
      url: 'https://www.youtube.com/watch?v=sample-tech',
    },
    viral: {
      title: 'How I Scaled From Zero to 10M Views Using One Clip Formula',
      uploader: 'Viral Mastery Studio',
      duration: 45,
      url: 'https://www.youtube.com/watch?v=sample-viral',
    }
  };

  const selectedSample = demoTitles[sampleKey] || demoTitles.podcast;

  // Ensure directories exist
  const dlDir = path.resolve(process.cwd(), 'data', 'downloads');
  const clipsDir = path.resolve(process.cwd(), 'data', 'clips');
  const subsDir = path.resolve(process.cwd(), 'data', 'subtitles');
  fs.mkdirSync(dlDir, { recursive: true });
  fs.mkdirSync(clipsDir, { recursive: true });
  fs.mkdirSync(subsDir, { recursive: true });

  const sampleVideoPath = path.resolve(dlDir, `${jobId}.mp4`);

  // Generate a clean professional studio test video using FFmpeg if not already generated
  if (!fs.existsSync(sampleVideoPath)) {
    console.log(`Generating high quality sample studio video for ${jobId}...`);
    const ffmpegBin = path.resolve(process.cwd(), 'bin', 'ffmpeg');
    const { execSync } = await import('child_process');
    // Generate 52s 1920x1080 rich video with animated frequency wave and clean synth voice audio
    try {
      execSync(
        `"${ffmpegBin}" -y -f lavfi -i testsrc=size=1920x1080:rate=30 -f lavfi -i sine=frequency=440:sample_rate=44100 -t 52 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac -b:a 128k "${sampleVideoPath}"`,
        { stdio: 'ignore' }
      );
    } catch (e) {
      console.error('Failed to create synth video, creating color video:', e);
      execSync(
        `"${ffmpegBin}" -y -f lavfi -i color=c=0x111625:s=1920x1080:d=52 -f lavfi -i anullsrc=r=44100:cl=stereo -t 52 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac "${sampleVideoPath}"`,
        { stdio: 'ignore' }
      );
    }
  }

  // Realistic synchronized word-level transcription
  const sentences = [
    { text: "Most people think that success is about working eighty hours a week.", start: 1.5, dur: 4.0 },
    { text: "But the brutal truth that nobody wants to admit is completely different.", start: 6.0, dur: 3.8 },
    { text: "If you are working on the wrong vehicle, no amount of hard work is going to save you.", start: 10.5, dur: 5.2 },
    { text: "Think about this: someone digging a ditch burns way more energy than a software founder.", start: 16.5, dur: 5.5 },
    { text: "Yet one makes minimum wage, and the other builds a hundred million dollar business.", start: 22.8, dur: 4.8 },
    { text: "The difference is leverage.", start: 28.2, dur: 2.0 },
    { text: "Code, media, capital, and labor.", start: 30.8, dur: 3.2 },
    { text: "If you master just media and code today, you have infinite permissionless scale.", start: 34.6, dur: 5.4 },
    { text: "You can literally sleep while your distribution machine works for you twenty four seven.", start: 40.5, dur: 5.0 },
    { text: "That is the game everyone should be playing in this new AI era.", start: 46.0, dur: 4.5 },
  ];

  const words: any[] = [];
  const utterances: any[] = [];

  for (const s of sentences) {
    const rawWords = s.text.split(' ');
    const wordDur = s.dur / rawWords.length;
    let curTime = s.start;

    for (const w of rawWords) {
      words.push({
        word: w.replace(/[.,?!]/g, ''),
        punctuated_word: w,
        start: parseFloat(curTime.toFixed(2)),
        end: parseFloat((curTime + wordDur * 0.9).toFixed(2)),
        confidence: 0.99,
      });
      curTime += wordDur;
    }

    utterances.push({
      transcript: s.text,
      start: s.start,
      end: parseFloat((s.start + s.dur).toFixed(2)),
      confidence: 0.99,
    });
  }

  const clips = [
    {
      id: 'clip-1',
      title: 'The Brutal Truth About Hard Work',
      hook: 'If you are working on the wrong vehicle, no amount of hard work will save you.',
      start_time: 10.5,
      end_time: 33.5,
      duration: 23.0,
      viral_score: 96,
      virality_reason: 'Curiosity gap hook + counter-intuitive leverage insight. Triggers immediate comment section debate on hustle culture vs smart leverage.',
      hashtags: ['#business', '#mindset', '#success', '#leverage', '#viralshorts'],
      summary: 'Reveals why working 80 hours in the wrong business model keeps people trapped while leverage creates outsized wealth.',
    },
    {
      id: 'clip-2',
      title: 'Infinite Scale in the AI Era',
      hook: 'You can literally sleep while your distribution machine works for you 24/7.',
      start_time: 30.8,
      end_time: 51.5,
      duration: 20.7,
      viral_score: 93,
      virality_reason: 'Aspirational hook with actionable breakdown of code + media as the highest forms of modern permissionless leverage.',
      hashtags: ['#tech', '#entrepreneur', '#ai', '#scale', '#productivity'],
      summary: 'Breaks down how combining media and software produces infinite distribution without permission or capital constraints.',
    }
  ];

  // Pre-render the primary 9:16 clip with Hormozi Gold kinetic subtitles
  const renderKey = `clip-1_9-16_blur_hormozi`;
  const outputFilename = `${jobId}_${renderKey}.mp4`;
  const renderedOutputPath = path.resolve(clipsDir, outputFilename);
  const assPath = path.resolve(subsDir, `${jobId}_${renderKey}.ass`);
  const srtPath = path.resolve(subsDir, `${jobId}_${renderKey}.srt`);

  if (!fs.existsSync(renderedOutputPath)) {
    generateAssSubtitles(words, clips[0].start_time, clips[0].end_time, assPath, {
      aspectRatio: '9:16',
      style: 'hormozi',
      uppercase: true,
      wordsPerPhrase: 3,
    });
    generateSrtSubtitles(words, clips[0].start_time, clips[0].end_time, srtPath);

    await renderClip({
      sourceVideoPath: sampleVideoPath,
      startTime: clips[0].start_time,
      endTime: clips[0].end_time,
      outputVideoPath: renderedOutputPath,
      assSubtitlePath: assPath,
      aspectRatio: '9:16',
      cropMode: 'blur',
    });
  }

  const job = {
    id: jobId,
    url: selectedSample.url,
    status: 'ready' as const,
    progress: 100,
    stageMessage: 'Sample project ready with pre-analyzed viral segments and rendered 9:16 clip!',
    metadata: {
      id: jobId,
      title: selectedSample.title,
      duration: selectedSample.duration,
      thumbnail: 'https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=800&auto=format&fit=crop&q=80',
      uploader: selectedSample.uploader,
      viewCount: 1420500,
      description: 'High-signal discussion analyzing leverage, media algorithms, and modern distribution strategies.',
    },
    transcription: {
      transcript: sentences.map((s) => s.text).join(' '),
      words,
      utterances,
      isDemo: true,
    },
    clips,
    renderedClips: {
      [renderKey]: {
        aspectRatio: '9:16',
        cropMode: 'blur',
        style: 'hormozi',
        videoUrl: `/media/clips/${outputFilename}`,
        srtUrl: `/media/subtitles/${jobId}_${renderKey}.srt`,
        assUrl: `/media/subtitles/${jobId}_${renderKey}.ass`,
        outputPath: renderedOutputPath,
      }
    },
    createdAt: Date.now(),
  };

  // Register into JobManager
  jobManager.updateJob(jobId, job);
  // Also force put into map in case it's new
  (jobManager as any).jobs.set(jobId, job);
  (jobManager as any).persist();

  res.json(job);
});

// Serve frontend build if dist folder exists
const distPath = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api') && !req.path.startsWith('/media')) {
      return res.sendFile(path.join(distPath, 'index.html'));
    }
    next();
  });
}

app.listen(PORT, async () => {
  console.log(`KlipStudio AI Backend running on http://localhost:${PORT}`);
  try {
    const dbActive = await initDb();
    if (dbActive) {
      await initConfigFromDb();
      await jobManager.initFromDb();
    }
  } catch (e) {
    console.warn('DB initialization error:', e);
  }
  initTelegramBot();
});
