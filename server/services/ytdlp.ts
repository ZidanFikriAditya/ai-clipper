import { execFile, execFileSync, spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

const YTDLP_BIN = fs.existsSync(path.resolve(process.cwd(), 'bin', 'yt-dlp'))
  ? path.resolve(process.cwd(), 'bin', 'yt-dlp')
  : 'yt-dlp';

export interface VideoMetadata {
  id: string;
  title: string;
  duration: number;
  thumbnail: string;
  uploader: string;
  viewCount: number;
  description: string;
}

function getCommonYtdlArgs(): string[] {
  const nodeBin = fs.existsSync('/usr/local/bin/node') ? '/usr/local/bin/node' : 'node';
  const args = [
    '--js-runtimes', `node:${nodeBin}`,
    '--downloader-args', 'ffmpeg_i:-thread_queue_size 1024',
    '--postprocessor-args', 'ffmpeg_i:-thread_queue_size 1024',
    '--retries', '10',
    '--fragment-retries', '10',
    '--retry-sleep', 'fragment:exp=1:20',
    '--no-check-certificates',
    '--no-warnings',
    '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
  ];

  // Optional cookies support if cookies.txt exists in data directory or root
  const possibleCookieFiles = [
    path.resolve(process.cwd(), 'data', 'cookies.txt'),
    path.resolve('/app/data/cookies.txt'),
    path.resolve(process.cwd(), 'cookies.txt'),
  ];
  const cookiePath = possibleCookieFiles.find(p => fs.existsSync(p));
  if (cookiePath) {
    args.push('--cookies', cookiePath);
  }

  return args;
}

export function getVideoMetadata(url: string): Promise<VideoMetadata> {
  return new Promise((resolve, reject) => {
    // Sanitize URL
    const trimmed = url.trim();
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
      return reject(new Error('Invalid URL format. Must start with http:// or https://'));
    }

    const metaArgs = [
      ...getCommonYtdlArgs(),
      '--dump-json',
      '--no-playlist',
      trimmed
    ];

    execFile(
      YTDLP_BIN,
      metaArgs,
      { maxBuffer: 15 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          console.error('yt-dlp metadata error:', stderr || error.message);
          return reject(new Error(`Failed to fetch video details: ${stderr || error.message}`));
        }
        try {
          const data = JSON.parse(stdout);
          resolve({
            id: data.id || 'unknown',
            title: data.title || 'Untitled Video',
            duration: data.duration || 0,
            thumbnail: data.thumbnail || (data.thumbnails && data.thumbnails[0]?.url) || '',
            uploader: data.uploader || data.channel || 'Unknown Channel',
            viewCount: data.view_count || 0,
            description: data.description || '',
          });
        } catch (e: any) {
          reject(new Error(`Failed to parse video metadata: ${e.message}`));
        }
      }
    );
  });
}

export function downloadVideoAndAudio(
  url: string,
  outputDir: string,
  id: string,
  onProgress?: (progress: number, stage: string) => void
): Promise<{ videoPath: string; audioPath: string }> {
  return new Promise((resolve, reject) => {
    const videoPath = path.resolve(outputDir, `${id}.mp4`);
    const audioPath = path.resolve(outputDir, `${id}.mp3`);

    if (fs.existsSync(videoPath) && fs.existsSync(audioPath)) {
      try {
        const out = execFileSync('ffprobe', [
          '-v', 'error',
          '-select_streams', 'v:0',
          '-show_entries', 'stream=height',
          '-of', 'csv=p=0',
          videoPath
        ]).toString().trim();
        const height = parseInt(out, 10);
        if (height >= 720) {
          onProgress?.(100, `Video & audio cache hit (${height}p HD)`);
          return resolve({ videoPath, audioPath });
        }
        console.log(`[downloadVideoAndAudio] Existing cache is low-res (${height}p). Re-downloading in 1080p Full HD...`);
      } catch (e) {
        onProgress?.(100, 'Video & audio cache hit');
        return resolve({ videoPath, audioPath });
      }
    }

    onProgress?.(10, 'Downloading YouTube stream in 1080p Full HD...');

    // Download video: prefer 1080p / 720p Full HD stream with highest bitrate
    const ytdlArgs = [
      ...getCommonYtdlArgs(),
      '-f', 'bv*[height<=1080]+ba/b[height<=1080]/best',
      '--merge-output-format', 'mp4',
      '--no-playlist',
      '-o', videoPath,
      url.trim()
    ];

    const child = spawn(YTDLP_BIN, ytdlArgs);

    child.stdout.on('data', (data) => {
      const text = data.toString();
      // Parse progress if available
      const match = text.match(/(\d+\.\d+)%/);
      if (match) {
        const percent = Math.min(80, Math.max(10, Math.floor(parseFloat(match[1]) * 0.8)));
        onProgress?.(percent, `Downloading video stream: ${match[1]}%`);
      }
    });

    child.stderr.on('data', (data) => {
      console.log('yt-dlp stderr:', data.toString().trim());
    });

    child.on('close', (code) => {
      if (code !== 0) {
        // Clean up partial files
        try {
          if (fs.existsSync(videoPath)) fs.unlinkSync(videoPath);
          const dir = path.dirname(videoPath);
          const base = path.basename(videoPath, path.extname(videoPath));
          fs.readdirSync(dir).forEach((f) => {
            if (f.startsWith(base) && f.endsWith('.part')) {
              fs.unlinkSync(path.join(dir, f));
            }
          });
        } catch (e) {}
        return reject(new Error(`yt-dlp exited with code ${code}`));
      }

      onProgress?.(85, 'Extracting & compressing audio to lightweight MP3 for Deepgram...');

      // Extract & compress to lightweight 16kHz mono 48kbps MP3 for fast upload to Deepgram
      const ffmpegBin = fs.existsSync(path.resolve(process.cwd(), 'bin', 'ffmpeg'))
        ? path.resolve(process.cwd(), 'bin', 'ffmpeg')
        : 'ffmpeg';

      const ffmpeg = spawn(ffmpegBin, [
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

      ffmpeg.on('close', (fCode) => {
        if (fCode !== 0) {
          return reject(new Error(`FFmpeg audio extraction failed with code ${fCode}`));
        }
        onProgress?.(100, 'Download and audio extraction complete');
        resolve({ videoPath, audioPath });
      });

      ffmpeg.on('error', (err) => {
        reject(new Error(`FFmpeg audio extraction error: ${err.message}`));
      });
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to start yt-dlp: ${err.message}`));
    });
  });
}
