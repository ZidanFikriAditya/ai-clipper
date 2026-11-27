import { spawn, execFileSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import type { PodcastLayoutResult } from './podcast_layout.js';

const FFMPEG_BIN = fs.existsSync(path.resolve(process.cwd(), 'bin', 'ffmpeg'))
  ? path.resolve(process.cwd(), 'bin', 'ffmpeg')
  : 'ffmpeg';

const FFPROBE_BIN = fs.existsSync(path.resolve(process.cwd(), 'bin', 'ffprobe'))
  ? path.resolve(process.cwd(), 'bin', 'ffprobe')
  : 'ffprobe';

export interface RenderClipOptions {
  sourceVideoPath: string;
  startTime: number;
  endTime: number;
  outputVideoPath: string;
  assSubtitlePath?: string;
  aspectRatio: '16:9' | '9:16';
  cropMode?: 'blur' | 'center';
  splitMode?: boolean;
  gameplayCropMode?: 'blur' | 'center';
  framingLayout?: 'standard' | 'streamer_split' | 'podcast_dynamic' | 'podcast_speaker';
  podcastLayout?: PodcastLayoutResult;
  faceCrop?: { x: number; y: number; w: number; h: number };
  watermarkPath?: string;
  hookCardPath?: string;
  hookVoiceoverPath?: string;
  hookDuration?: number;
  sourceCreditText?: string;
  onProgress?: (progress: number, stage: string) => void;
}

function buildPodcastSegmentFilter(
  seg: any,
  inputVLabel: string,
  outputVLabel: string,
  filterParts: string[],
  idx: number
) {
  const type = seg.type;
  const crops = seg.crops || [];

  if (type === 'single_face') {
    const c = crops[0] || { x: 420, y: 0, w: 608, h: 1080 };
    filterParts.push(`${inputVLabel}crop=${c.w}:${c.h}:${c.x}:${c.y},scale=1080:1920:flags=lanczos,setsar=1[${outputVLabel}]`);
  } else if (type === 'two_grid') {
    const c1 = crops[0] || { x: 0, y: 0, w: 1215, h: 1080 };
    const c2 = crops[1] || { x: 705, y: 0, w: 1215, h: 1080 };
    filterParts.push(`${inputVLabel}split=2[v_top_raw_${idx}][v_bot_raw_${idx}]`);
    filterParts.push(`[v_top_raw_${idx}]crop=${c1.w}:${c1.h}:${c1.x}:${c1.y},scale=1080:960:flags=lanczos[v_top_${idx}]`);
    filterParts.push(`[v_bot_raw_${idx}]crop=${c2.w}:${c2.h}:${c2.x}:${c2.y},scale=1080:960:flags=lanczos[v_bot_${idx}]`);
    filterParts.push(`[v_top_${idx}][v_bot_${idx}]vstack,drawbox=x=0:y=958:w=1080:h=4:color=0xF59E0B@0.8:t=fill,setsar=1[${outputVLabel}]`);
  } else if (type === 'three_grid') {
    const c1 = crops[0] || { x: 352, y: 0, w: 1215, h: 1080 };
    const c2 = crops[1] || { x: 0, y: 0, w: 608, h: 1080 };
    const c3 = crops[2] || { x: 1296, y: 0, w: 608, h: 1080 };
    filterParts.push(`${inputVLabel}split=3[v_t_raw_${idx}][v_bl_raw_${idx}][v_br_raw_${idx}]`);
    filterParts.push(`[v_t_raw_${idx}]crop=${c1.w}:${c1.h}:${c1.x}:${c1.y},scale=1080:960:flags=lanczos[v_t_${idx}]`);
    filterParts.push(`[v_bl_raw_${idx}]crop=${c2.w}:${c2.h}:${c2.x}:${c2.y},scale=540:960:flags=lanczos[v_bl_${idx}]`);
    filterParts.push(`[v_br_raw_${idx}]crop=${c3.w}:${c3.h}:${c3.x}:${c3.y},scale=540:960:flags=lanczos[v_br_${idx}]`);
    filterParts.push(`[v_bl_${idx}][v_br_${idx}]hstack,drawbox=x=538:y=0:w=4:h=960:color=0xF59E0B@0.8:t=fill[v_b_${idx}]`);
    filterParts.push(`[v_t_${idx}][v_b_${idx}]vstack,drawbox=x=0:y=958:w=1080:h=4:color=0xF59E0B@0.8:t=fill,setsar=1[${outputVLabel}]`);
  } else if (type === 'four_grid') {
    const c1 = crops[0] || { x: 0, y: 0, w: 608, h: 1080 };
    const c2 = crops[1] || { x: 400, y: 0, w: 608, h: 1080 };
    const c3 = crops[2] || { x: 900, y: 0, w: 608, h: 1080 };
    const c4 = crops[3] || { x: 1312, y: 0, w: 608, h: 1080 };
    filterParts.push(`${inputVLabel}split=4[v1_raw_${idx}][v2_raw_${idx}][v3_raw_${idx}][v4_raw_${idx}]`);
    filterParts.push(`[v1_raw_${idx}]crop=${c1.w}:${c1.h}:${c1.x}:${c1.y},scale=540:960:flags=lanczos[v1_${idx}]`);
    filterParts.push(`[v2_raw_${idx}]crop=${c2.w}:${c2.h}:${c2.x}:${c2.y},scale=540:960:flags=lanczos[v2_${idx}]`);
    filterParts.push(`[v3_raw_${idx}]crop=${c3.w}:${c3.h}:${c3.x}:${c3.y},scale=540:960:flags=lanczos[v3_${idx}]`);
    filterParts.push(`[v4_raw_${idx}]crop=${c4.w}:${c4.h}:${c4.x}:${c4.y},scale=540:960:flags=lanczos[v4_${idx}]`);
    filterParts.push(`[v1_${idx}][v2_${idx}]hstack,drawbox=x=538:y=0:w=4:h=960:color=0xF59E0B@0.8:t=fill[v_row1_${idx}]`);
    filterParts.push(`[v3_${idx}][v4_${idx}]hstack,drawbox=x=538:y=0:w=4:h=960:color=0xF59E0B@0.8:t=fill[v_row2_${idx}]`);
    filterParts.push(`[v_row1_${idx}][v_row2_${idx}]vstack,drawbox=x=0:y=958:w=1080:h=4:color=0xF59E0B@0.8:t=fill,setsar=1[${outputVLabel}]`);
  } else if (type === 'five_grid') {
    const c1 = crops[0] || { x: 0, y: 0, w: 608, h: 1080 };
    const c2 = crops[1] || { x: 500, y: 0, w: 608, h: 1080 };
    const c3 = crops[2] || { x: 0, y: 0, w: 400, h: 1080 };
    const c4 = crops[3] || { x: 600, y: 0, w: 400, h: 1080 };
    const c5 = crops[4] || { x: 1200, y: 0, w: 400, h: 1080 };
    filterParts.push(`${inputVLabel}split=5[v1_raw_${idx}][v2_raw_${idx}][v3_raw_${idx}][v4_raw_${idx}][v5_raw_${idx}]`);
    filterParts.push(`[v1_raw_${idx}]crop=${c1.w}:${c1.h}:${c1.x}:${c1.y},scale=540:960:flags=lanczos[v1_${idx}]`);
    filterParts.push(`[v2_raw_${idx}]crop=${c2.w}:${c2.h}:${c2.x}:${c2.y},scale=540:960:flags=lanczos[v2_${idx}]`);
    filterParts.push(`[v3_raw_${idx}]crop=${c3.w}:${c3.h}:${c3.x}:${c3.y},scale=360:960:flags=lanczos[v3_${idx}]`);
    filterParts.push(`[v4_raw_${idx}]crop=${c4.w}:${c4.h}:${c4.x}:${c4.y},scale=360:960:flags=lanczos[v4_${idx}]`);
    filterParts.push(`[v5_raw_${idx}]crop=${c5.w}:${c5.h}:${c5.x}:${c5.y},scale=360:960:flags=lanczos[v5_${idx}]`);
    filterParts.push(`[v1_${idx}][v2_${idx}]hstack,drawbox=x=538:y=0:w=4:h=960:color=0xF59E0B@0.8:t=fill[v_row1_${idx}]`);
    filterParts.push(`[v3_${idx}][v4_${idx}][v5_${idx}]hstack=inputs=3,drawbox=x=358:y=0:w=4:h=960:color=0xF59E0B@0.8:t=fill,drawbox=x=718:y=0:w=4:h=960:color=0xF59E0B@0.8:t=fill[v_row2_${idx}]`);
    filterParts.push(`[v_row1_${idx}][v_row2_${idx}]vstack,drawbox=x=0:y=958:w=1080:h=4:color=0xF59E0B@0.8:t=fill,setsar=1[${outputVLabel}]`);
  } else {
    // standard center
    const c = crops[0] || { x: 420, y: 0, w: 608, h: 1080 };
    filterParts.push(`${inputVLabel}crop=${c.w}:${c.h}:${c.x}:${c.y},scale=1080:1920:flags=lanczos,setsar=1[${outputVLabel}]`);
  }
}

export async function renderClip(options: RenderClipOptions): Promise<{ outputPath: string }> {
  const {
    sourceVideoPath,
    startTime,
    endTime,
    outputVideoPath,
    assSubtitlePath,
    aspectRatio,
    cropMode = 'blur',
    splitMode = false,
    gameplayCropMode = 'blur',
    framingLayout = 'standard',
    podcastLayout,
    faceCrop,
    watermarkPath,
    hookCardPath,
    hookVoiceoverPath,
    hookDuration = 3.5,
    sourceCreditText,
    onProgress,
  } = options;

  // Probe source video duration to guard against out-of-bound seek timestamps
  const probed = await probeVideoMetadata(sourceVideoPath);
  const videoDuration = probed.duration || 0;

  // Safety clamp: ensure startTime and endTime strictly stay within actual file duration
  let validStartTime = Math.max(0, startTime);
  if (videoDuration > 0 && validStartTime >= videoDuration - 1) {
    console.warn(`[renderClip] Warning: Requested startTime (${startTime}) exceeds video duration (${videoDuration}). Clamping to safe range.`);
    validStartTime = Math.max(0, videoDuration - Math.min(endTime - startTime, 30));
  }
  const rawDuration = Math.max(1, endTime - startTime);
  const validEndTime = videoDuration > 0
    ? Math.min(videoDuration, Math.max(validStartTime + 1, validStartTime + rawDuration))
    : Math.max(validStartTime + 1, endTime);
  const duration = Math.max(1, validEndTime - validStartTime);

  const dir = path.dirname(outputVideoPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  onProgress?.(5, 'Configuring video filters, overlays, and kinetic subtitles...');

  // Escape path for ffmpeg filter: escape colons and backslashes
  const escapedAssPath = assSubtitlePath && fs.existsSync(assSubtitlePath)
    ? assSubtitlePath.replace(/\\/g, '/').replace(/:/g, '\\:')
    : '';

  const isVertical = aspectRatio === '9:16';
  const filterParts: string[] = [];
  const extraInputArgs: string[] = [];
  let nextInputIdx = 1;

  // Calculate safe bounding duration for looped inputs so they can never run away into infinite loops
  const maxLoopDuration = (duration + (hookVoiceoverPath ? Math.max(1.0, hookDuration || 3.0) : 0) + 1).toFixed(2);

  // Track dynamic input indices with bounded durations
  let hookCardInputIdx = -1;
  if (hookCardPath && fs.existsSync(hookCardPath)) {
    hookCardInputIdx = nextInputIdx++;
    extraInputArgs.push('-thread_queue_size', '512', '-framerate', '25', '-loop', '1', '-t', maxLoopDuration, '-i', hookCardPath);
  }

  let watermarkInputIdx = -1;
  if (watermarkPath && fs.existsSync(watermarkPath)) {
    watermarkInputIdx = nextInputIdx++;
    extraInputArgs.push('-thread_queue_size', '512', '-framerate', '25', '-loop', '1', '-t', maxLoopDuration, '-i', watermarkPath);
  }

  let voiceoverInputIdx = -1;
  if (hookVoiceoverPath && fs.existsSync(hookVoiceoverPath)) {
    voiceoverInputIdx = nextInputIdx++;
    extraInputArgs.push('-thread_queue_size', '512', '-i', hookVoiceoverPath);
  }

  return new Promise((resolve, reject) => {
    // --- STEP 1: Base Canvas / Crop / Split ---
    let currentVLabel = 'base_v';
    let currentALabel = '0:a';

    if (isVertical) {
      if ((framingLayout === 'podcast_dynamic' || framingLayout === 'podcast_speaker') && podcastLayout && podcastLayout.segments && podcastLayout.segments.length > 0) {
        // Multi-segment dynamic framing for Podcast Multi-Grid and Active Speaker Tracking
        const validSegs = podcastLayout.segments
          .map((s, idx) => {
            const relStart = Math.max(0, Math.min(duration, s.start - startTime));
            const relEnd = Math.max(0, Math.min(duration, s.end - startTime));
            return { ...s, relStart, relEnd, dur: relEnd - relStart, segIdx: idx };
          })
          .filter(s => s.dur >= 0.2);

        if (validSegs.length === 0) {
          // Fallback to center
          filterParts.push(`[0:v]scale=-1:1920,crop=1080:1920:(in_w-1080)/2:0,setsar=1[${currentVLabel}]`);
        } else if (validSegs.length === 1) {
          // Single segment spanning the entire clip
          buildPodcastSegmentFilter(validSegs[0], '[0:v]', currentVLabel, filterParts, 0);
        } else {
          // Multi-segment with camera angle cuts
          const concatInputs: string[] = [];
          validSegs.forEach((s, i) => {
            const vRaw = `v_raw_${i}`;
            const aSeg = `a_seg_${i}`;
            const vSeg = `v_seg_${i}`;

            filterParts.push(`[0:v]trim=start=${s.relStart.toFixed(2)}:end=${s.relEnd.toFixed(2)},setpts=PTS-STARTPTS[${vRaw}]`);
            filterParts.push(`[0:a]atrim=start=${s.relStart.toFixed(2)}:end=${s.relEnd.toFixed(2)},asetpts=PTS-STARTPTS[${aSeg}]`);

            buildPodcastSegmentFilter(s, `[${vRaw}]`, vSeg, filterParts, i);
            concatInputs.push(`[${vSeg}][${aSeg}]`);
          });

          filterParts.push(`${concatInputs.join('')}concat=n=${validSegs.length}:v=1:a=1[${currentVLabel}][base_a]`);
          currentALabel = 'base_a';
        }
      } else if (splitMode || framingLayout === 'streamer_split') {
        // Streamer / Gamer Split: 1/3 Facecam + 2/3 Gameplay
        const fc = faceCrop || { x: 420, y: 60, w: 1080, h: 640 };
        if (gameplayCropMode === 'center') {
          filterParts.push(`[0:v]crop=${fc.w}:${fc.h}:${fc.x}:${fc.y},scale=1080:640:flags=lanczos[face_cam]`);
          filterParts.push(`[0:v]scale=-1:1280:flags=lanczos,crop=1080:1280:(in_w-1080)/2:0[gameplay]`);
          filterParts.push(`[face_cam][gameplay]vstack,drawbox=x=0:y=638:w=1080:h=4:color=0xF59E0B@0.8:t=fill,setsar=1[${currentVLabel}]`);
        } else {
          filterParts.push(`[0:v]crop=${fc.w}:${fc.h}:${fc.x}:${fc.y},scale=1080:640:flags=lanczos[face_cam]`);
          filterParts.push(`[0:v]scale=1080:1280:force_original_aspect_ratio=increase,crop=1080:1280,boxblur=20:2,eq=brightness=-0.15[g_bg]`);
          filterParts.push(`[0:v]scale=1080:-2:flags=lanczos[g_fg]`);
          filterParts.push(`[g_bg][g_fg]overlay=(W-w)/2:(H-h)/2[gameplay]`);
          filterParts.push(`[face_cam][gameplay]vstack,drawbox=x=0:y=638:w=1080:h=4:color=0xF59E0B@0.8:t=fill,setsar=1[${currentVLabel}]`);
        }
      } else if (cropMode === 'blur') {
        // Smart Blurred Background Stack
        filterParts.push(`[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:2,eq=brightness=-0.15[bg]`);
        filterParts.push(`[0:v]scale=1080:-2:flags=lanczos[fg]`);
        filterParts.push(`[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1[${currentVLabel}]`);
      } else {
        // Smart Center Crop
        filterParts.push(`[0:v]scale=-1:1920:flags=lanczos,crop=1080:1920:(in_w-1080)/2:0,setsar=1[${currentVLabel}]`);
      }
    } else {
      // 16:9 Landscape
      filterParts.push(`[0:v]scale=1920:1080:flags=lanczos:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1[${currentVLabel}]`);
    }

    // --- STEP 1.5: Video Pause / Freeze & Audio Delay during Voiceover ---
    const hasVoiceover = (voiceoverInputIdx !== -1);
    const freezeDuration = hasVoiceover ? Math.max(1.0, hookDuration || 3.0) : 0;

    if (freezeDuration > 0) {
      // Freeze the first video frame during the voiceover intro
      const frozenVLabel = 'v_frozen_intro';
      filterParts.push(`[${currentVLabel}]tpad=start_duration=${freezeDuration.toFixed(2)}:start_mode=clone[${frozenVLabel}]`);
      currentVLabel = frozenVLabel;

      // Delay original video audio by freezeDuration so it starts when video unfreezes
      const delayedALabel = 'a_delayed_intro';
      const delayMs = Math.round(freezeDuration * 1000);
      filterParts.push(`[${currentALabel}]adelay=delays=${delayMs}:all=1[${delayedALabel}]`);
      currentALabel = delayedALabel;
    }

    // --- STEP 2: Retro Window Hook Card Overlay ---
    if (hookCardInputIdx !== -1) {
      const nextVLabel = 'with_hook';
      // Hook card is visible while the video is paused for voiceover, then disappears
      const cardDuration = freezeDuration > 0 ? freezeDuration : Math.max(1.5, Math.min(hookDuration, duration - 0.5));
      filterParts.push(`[${currentVLabel}][${hookCardInputIdx}:v]overlay=0:0:enable='between(t,0,${cardDuration.toFixed(2)})'[${nextVLabel}]`);
      currentVLabel = nextVLabel;
    }

    // --- STEP 3: Static Watermark Logo (Bottom-Left, Berseberangan dengan Source) ---
    if (watermarkInputIdx !== -1) {
      const scaledWMLabel = 'wm_scaled';
      const wmWidth = isVertical ? 135 : 150;
      filterParts.push(`[${watermarkInputIdx}:v]scale=${wmWidth}:-1[${scaledWMLabel}]`);

      const nextVLabel = 'with_wm';
      const safeMarginBottom = isVertical ? 70 : 45;
      const marginX = isVertical ? 35 : 40;
      // Posisi statis di pojok kiri bawah (lebih ke bawah dan ukuran proporsional lebih kecil)
      filterParts.push(`[${currentVLabel}][${scaledWMLabel}]overlay=x=${marginX}:y=H-h-${safeMarginBottom}[${nextVLabel}]`);
      currentVLabel = nextVLabel;
    }

    // --- STEP 4: Source Video Attribution Badge ---
    if (sourceCreditText && sourceCreditText.trim()) {
      const cleanCredit = sourceCreditText
        .trim()
        .replace(/'/g, "\\'")
        .replace(/:/g, '\\:')
        .replace(/%/g, '\\%');
      const nextVLabel = 'with_credit';
      const creditBadge = `drawtext=text='${cleanCredit}':fontcolor=white:fontsize=${isVertical ? 24 : 20}:box=1:boxcolor=black@0.6:boxborderw=8:x=w-tw-40:y=70`;
      filterParts.push(`[${currentVLabel}]${creditBadge}[${nextVLabel}]`);
      currentVLabel = nextVLabel;
    }

    // --- STEP 5: Burn Kinetic ASS Subtitles ---
    if (escapedAssPath) {
      const nextVLabel = 'with_subtitles';
      filterParts.push(`[${currentVLabel}]ass='${escapedAssPath}'[${nextVLabel}]`);
      currentVLabel = nextVLabel;
    }

    // --- STEP 6: Audio Mixing with Voiceover ---
    let audioMapArgs: string[] = ['-map', currentALabel === '0:a' ? '0:a?' : `[${currentALabel}]`];
    if (voiceoverInputIdx !== -1) {
      filterParts.push(`[${voiceoverInputIdx}:a]volume=1.25[vo_a]`);
      filterParts.push(`[${currentALabel}][vo_a]amix=inputs=2:duration=first:dropout_transition=0[a_out]`);
      audioMapArgs = ['-map', '[a_out]'];
    }

    const videoFilterString = filterParts.join(';');

    const totalOutputDuration = duration + freezeDuration;

    const maxThreads = Math.min(4, os.cpus()?.length || 4).toString();

    const ffmpegArgs = [
      '-y',
      '-threads', maxThreads,
      '-thread_queue_size', '1024',
      '-ss', validStartTime.toFixed(2),
      '-i', sourceVideoPath,
      ...extraInputArgs,
      '-t', totalOutputDuration.toFixed(2),
      '-filter_complex', videoFilterString,
      '-map', `[${currentVLabel}]`,
      ...audioMapArgs,
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '19',
      '-maxrate', '8M',
      '-bufsize', '16M',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-ar', '44100',
      '-movflags', '+faststart',
      outputVideoPath
    ];

    console.log(`Starting FFmpeg render: ${FFMPEG_BIN} ${ffmpegArgs.join(' ')}`);

    const child = spawn(FFMPEG_BIN, ffmpegArgs);
    let stderrLog = '';

    child.stderr.on('data', (data) => {
      const text = data.toString();
      stderrLog += text;
      if (stderrLog.length > 5000) {
        stderrLog = stderrLog.slice(-5000);
      }
      const timeMatch = text.match(/time=(\d{2}):(\d{2}):(\d{2}\.\d{2})/);
      if (timeMatch) {
        const hours = parseFloat(timeMatch[1]);
        const mins = parseFloat(timeMatch[2]);
        const secs = parseFloat(timeMatch[3]);
        const curSec = hours * 3600 + mins * 60 + secs;
        const pct = Math.min(98, Math.max(10, Math.floor((curSec / duration) * 90) + 10));
        onProgress?.(pct, `Rendering clip & burning subtitles (${pct}%)...`);
      }
    });

    child.on('close', (code) => {
      if (code !== 0) {
        console.error(`[renderClip] FFmpeg error output: ${stderrLog.slice(-1000)}`);
        return reject(new Error(`FFmpeg exited with error code ${code}: ${stderrLog.slice(-300).trim()}`));
      }
      onProgress?.(100, 'Render complete. Final MP4 ready for publish!');
      resolve({ outputPath: outputVideoPath });
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to start FFmpeg: ${err.message}`));
    });
  });
}

export function probeVideoMetadata(videoPath: string): Promise<{ duration: number; width: number; height: number }> {
  return new Promise((resolve) => {
    try {
      const out = execFileSync(FFPROBE_BIN, [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height,duration:format=duration',
        '-of', 'json',
        videoPath
      ]).toString();
      const data = JSON.parse(out);
      const dur = parseFloat(data.format?.duration || data.streams?.[0]?.duration || '0');
      const w = parseInt(data.streams?.[0]?.width || '1920', 10);
      const h = parseInt(data.streams?.[0]?.height || '1080', 10);
      resolve({ duration: Math.max(1, Math.floor(dur)), width: w, height: h });
    } catch (e) {
      resolve({ duration: 60, width: 1920, height: 1080 });
    }
  });
}

export function extractAudioMp3(
  videoPath: string,
  audioPath: string,
  onProgress?: (progress: number, stage: string) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    onProgress?.(50, 'Extracting & compressing audio to 16kHz mono MP3 for Deepgram Nova-3...');
    const dir = path.dirname(audioPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const child = spawn(FFMPEG_BIN, [
      '-y',
      '-thread_queue_size', '1024',
      '-i', videoPath,
      '-vn',
      '-ac', '1',
      '-ar', '16000',
      '-c:a', 'libmp3lame',
      '-b:a', '48k',
      audioPath
    ]);

    child.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(`FFmpeg audio extraction failed with code ${code}`));
      }
      onProgress?.(100, 'Audio extraction complete');
      resolve(audioPath);
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to run FFmpeg for audio extraction: ${err.message}`));
    });
  });
}

export function generateThumbnail(
  videoPath: string,
  thumbnailPath: string,
  timeSeconds = 1.0
): Promise<string> {
  return new Promise((resolve) => {
    const dir = path.dirname(thumbnailPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const child = spawn(FFMPEG_BIN, [
      '-y',
      '-thread_queue_size', '1024',
      '-ss', timeSeconds.toString(),
      '-i', videoPath,
      '-vframes', '1',
      '-q:v', '2',
      thumbnailPath
    ]);

    child.on('close', () => resolve(thumbnailPath));
    child.on('error', () => resolve(''));
  });
}
