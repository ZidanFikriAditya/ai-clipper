import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

export interface SceneSegment {
  start: number;
  end: number;
  duration: number;
}

export interface KeyframeInfo {
  timestamp: number;
  sceneIndex: number;
  imagePath: string;
}

export interface SceneDetectionResult {
  engine: string;
  totalScenes: number;
  scenes: SceneSegment[];
  keyframes: KeyframeInfo[];
}

const SCRIPT_PATH = path.resolve(process.cwd(), 'server', 'services', 'scene_detector.py');
const FFMPEG_BIN = fs.existsSync(path.resolve(process.cwd(), 'bin', 'ffmpeg'))
  ? path.resolve(process.cwd(), 'bin', 'ffmpeg')
  : 'ffmpeg';

/**
 * Runs FFmpeg + PySceneDetect scene boundary detection and extracts keyframe JPEGs
 * prioritizing high-energy audio timestamps.
 */
export async function detectScenesAndKeyframes(
  videoPath: string,
  outputDir: string,
  options?: {
    maxKeyframes?: number;
    priorityTimestamps?: number[];
    durationSec?: number;
  }
): Promise<SceneDetectionResult> {
  const maxKeyframes = options?.maxKeyframes ?? 10;
  const priorityTimestamps = options?.priorityTimestamps ?? [];

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  if (fs.existsSync(SCRIPT_PATH) && fs.existsSync(videoPath)) {
    try {
      const result = await new Promise<SceneDetectionResult>((resolve, reject) => {
        const args = [
          SCRIPT_PATH,
          videoPath,
          outputDir,
          String(maxKeyframes),
          JSON.stringify(priorityTimestamps),
        ];

        const child = spawn('python3', args);
        let stdout = '';
        let stderr = '';

        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          reject(new Error('Scene detection timed out after 120s'));
        }, 120_000);

        child.stdout.on('data', (d) => {
          stdout += d.toString();
        });
        child.stderr.on('data', (d) => {
          stderr += d.toString();
        });

        child.on('close', (code) => {
          clearTimeout(timer);
          if (code !== 0) {
            return reject(new Error(`scene_detector.py exited with ${code}: ${stderr.slice(-300)}`));
          }
          try {
            const parsed = JSON.parse(stdout.trim());
            if (parsed.error) return reject(new Error(parsed.error));
            resolve(parsed);
          } catch (e: any) {
            reject(new Error(`Failed to parse scene_detector output: ${e.message}`));
          }
        });

        child.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

      return result;
    } catch (err: any) {
      console.warn(`[sceneDetector] Python scene detection failed, falling back to FFmpeg keyframes: ${err.message}`);
    }
  }

  // Fallback: extract uniform keyframes via FFmpeg
  const dur = options?.durationSec || 60;
  const keyframes: KeyframeInfo[] = [];
  const sampleTimes = priorityTimestamps.length > 0
    ? priorityTimestamps.slice(0, maxKeyframes)
    : Array.from({ length: Math.min(maxKeyframes, 6) }, (_, i) =>
        Math.round(((i + 0.5) / Math.min(maxKeyframes, 6)) * dur)
      );

  for (let i = 0; i < sampleTimes.length; i++) {
    const t = Math.max(0, Math.min(dur - 0.5, sampleTimes[i]));
    const outPath = path.join(outputDir, `kf_fb_${i}.jpg`);
    const ok = await extractSingleFrameFFmpeg(videoPath, t, outPath);
    if (ok) {
      keyframes.push({ timestamp: t, sceneIndex: i, imagePath: outPath });
    }
  }

  return {
    engine: 'ffmpeg_fallback',
    totalScenes: 1,
    scenes: [{ start: 0, end: dur, duration: dur }],
    keyframes,
  };
}

function extractSingleFrameFFmpeg(videoPath: string, timestamp: number, outPath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(FFMPEG_BIN, [
      '-y',
      '-ss', timestamp.toFixed(2),
      '-i', videoPath,
      '-vframes', '1',
      '-vf', 'scale=512:-2',
      '-q:v', '4',
      outPath,
    ]);
    child.on('close', (code) => resolve(code === 0 && fs.existsSync(outPath)));
    child.on('error', () => resolve(false));
  });
}
