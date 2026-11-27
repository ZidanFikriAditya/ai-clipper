import { execFile } from 'child_process';
import path from 'path';
import fs from 'fs';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const FFPROBE_BIN = fs.existsSync(path.resolve(process.cwd(), 'bin', 'ffprobe'))
  ? path.resolve(process.cwd(), 'bin', 'ffprobe')
  : 'ffprobe';

export interface TtsResult {
  audioPath: string;
  duration: number;
}

/**
 * Generate natural Indonesian AI voiceover using free open-source Microsoft Edge Neural TTS
 * Supported voices:
 * - 'id-ID-ArdiNeural' (Male, punchy and clear)
 * - 'id-ID-GadisNeural' (Female, friendly and engaging)
 */
export async function generateIndonesianVoiceover(
  text: string,
  outputPath: string,
  options?: {
    voice?: 'id-ID-ArdiNeural' | 'id-ID-GadisNeural' | string;
    rate?: string; // e.g. "+5%" or "+10%"
  }
): Promise<TtsResult> {
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const voice = options?.voice || 'id-ID-ArdiNeural';
  const cleanText = text.replace(/[\r\n]+/g, ' ').trim();

  const edgeTtsArgs = [
    '--voice', voice,
    '--text', cleanText,
    '--write-media', outputPath,
  ];

  if (options?.rate) {
    edgeTtsArgs.push('--rate', options.rate);
  }

  try {
    await execFileAsync('edge-tts', edgeTtsArgs);
  } catch (err: any) {
    console.error('[TTS] edge-tts CLI execution error:', err.message);
    throw new Error(`Gagal menghasilkan voiceover TTS: ${err.message}`);
  }

  // Probe audio duration using ffprobe
  let duration = 3.5;
  try {
    const { stdout } = await execFileAsync(FFPROBE_BIN, [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      outputPath,
    ]);
    const parsed = parseFloat(stdout.trim());
    if (!isNaN(parsed) && parsed > 0) {
      duration = Math.round(parsed * 100) / 100;
    }
  } catch (probeErr: any) {
    console.warn('[TTS] Failed to probe exact TTS duration, defaulting to 3.5s:', probeErr.message);
  }

  return {
    audioPath: outputPath,
    duration,
  };
}
