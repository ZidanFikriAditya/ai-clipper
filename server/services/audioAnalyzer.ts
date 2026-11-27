import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { TranscriptionResult } from './deepgram';

export interface AudioHighlightPeak {
  start: number;
  end: number;
  peakDb: number;
  avgDb: number;
  deltaDb: number;
  speechRateWps: number;
  energyScore: number; // 0 - 100
  emotionTag: string;
}

export interface AudioAnalysisResult {
  medianDb: number;
  peaks: AudioHighlightPeak[];
}

const FFMPEG_BIN = fs.existsSync(path.resolve(process.cwd(), 'bin', 'ffmpeg'))
  ? path.resolve(process.cwd(), 'bin', 'ffmpeg')
  : 'ffmpeg';

const EMOTION_CUES_REGEX = /\b(haha+|wkwk+|xixi+|ngakak|kocak|anjir+|anjing|gila+|parah|astaga|ya ampun|omg|what|no way|insane|crazy|bro+|lets go+|buset|waduh|panik|serius|bohong|mati|menang|clutch|wtf)\b|[!?]{2,}/i;

/**
 * Extracts per-second RMS dB energy using FFmpeg astats filter, then fuses with
 * word-level speech rate and laughter/emotion cues from STT transcription.
 */
export async function analyzeAudioEnergyAndEmotion(
  audioPath: string,
  transcription: TranscriptionResult,
  totalDuration: number
): Promise<AudioAnalysisResult> {
  let rmsPerSecond: Array<{ time: number; db: number }> = [];

  if (fs.existsSync(audioPath)) {
    try {
      rmsPerSecond = await extractRmsPerSecond(audioPath);
    } catch (err: any) {
      console.warn(`[audioAnalyzer] FFmpeg RMS extraction failed, using transcript-only energy: ${err.message}`);
    }
  }

  // Compute median dB baseline (ignoring pure silence < -70 dB)
  const validDbs = rmsPerSecond.map((r) => r.db).filter((db) => db > -70 && isFinite(db));
  let medianDb = -25;
  if (validDbs.length > 0) {
    const sorted = [...validDbs].sort((a, b) => a - b);
    medianDb = sorted[Math.floor(sorted.length / 2)];
  }

  const dur = Math.max(10, Math.floor(totalDuration || rmsPerSecond.length || 60));
  const dbMap = new Map<number, number>();
  for (const r of rmsPerSecond) {
    dbMap.set(Math.floor(r.time), r.db);
  }

  // Score 5-second sliding windows (step 2s)
  const windowSize = 5;
  const step = 2;
  const candidates: AudioHighlightPeak[] = [];

  for (let start = 0; start < dur - 2; start += step) {
    const end = Math.min(dur, start + windowSize);
    const windowDbs: number[] = [];
    for (let t = start; t < end; t++) {
      const val = dbMap.get(t);
      if (val !== undefined && val > -70 && isFinite(val)) {
        windowDbs.push(val);
      }
    }

    const avgDb = windowDbs.length > 0
      ? windowDbs.reduce((a, b) => a + b, 0) / windowDbs.length
      : medianDb;
    const peakDb = windowDbs.length > 0 ? Math.max(...windowDbs) : medianDb;
    const deltaDb = peakDb - medianDb;

    // Words in window
    const wordsInWin = (transcription.words || []).filter(
      (w) => w.start >= start && w.start <= end
    );
    const speechRateWps = wordsInWin.length / Math.max(1, end - start);

    // Utterance text in window
    const winText = (transcription.utterances || [])
      .filter((u) => u.end >= start && u.start <= end)
      .map((u) => u.transcript)
      .join(' ');
    const hasEmotionCue = EMOTION_CUES_REGEX.test(winText);

    // Compute normalized energy score (0-100)
    let score = 35;
    if (deltaDb > 0) score += Math.min(35, deltaDb * 3.5);
    if (speechRateWps >= 2.5) score += Math.min(20, (speechRateWps - 2.0) * 8);
    if (hasEmotionCue) score += 18;
    score = Math.min(100, Math.max(0, Math.round(score)));

    if (score >= 58) {
      let emotionTag = 'High Energy';
      if (hasEmotionCue && deltaDb >= 4) emotionTag = 'Laughter / Hype Reaction';
      else if (deltaDb >= 6) emotionTag = 'Loud Peak / Shouting';
      else if (speechRateWps >= 3.5) emotionTag = 'Rapid Excited Speech';
      else if (hasEmotionCue) emotionTag = 'Emotional / Expressive Moment';

      candidates.push({
        start,
        end,
        peakDb: Number(peakDb.toFixed(1)),
        avgDb: Number(avgDb.toFixed(1)),
        deltaDb: Number(deltaDb.toFixed(1)),
        speechRateWps: Number(speechRateWps.toFixed(2)),
        energyScore: score,
        emotionTag,
      });
    }
  }

  // Non-maximum suppression: keep top peaks separated by at least 12 seconds
  candidates.sort((a, b) => b.energyScore - a.energyScore);
  const selectedPeaks: AudioHighlightPeak[] = [];
  for (const c of candidates) {
    const tooClose = selectedPeaks.some((p) => Math.abs(p.start - c.start) < 12);
    if (!tooClose) {
      selectedPeaks.push(c);
    }
    if (selectedPeaks.length >= 15) break;
  }

  selectedPeaks.sort((a, b) => a.start - b.start);

  return {
    medianDb: Number(medianDb.toFixed(1)),
    peaks: selectedPeaks,
  };
}

function extractRmsPerSecond(audioPath: string): Promise<Array<{ time: number; db: number }>> {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG_BIN, [
      '-v', 'error',
      '-i', audioPath,
      '-af', 'asetnsamples=n=16000,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-',
      '-f', 'null',
      '-',
    ]);

    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Audio energy analysis timed out'));
    }, 60_000);

    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0 && stdout.length === 0) {
        return reject(new Error(`FFmpeg astats exited with ${code}: ${stderr.slice(-200)}`));
      }

      const results: Array<{ time: number; db: number }> = [];
      let currentTime = 0;
      const lines = stdout.split('\n');
      for (const line of lines) {
        const ptsMatch = line.match(/pts_time:([0-9.]+)/);
        if (ptsMatch) {
          currentTime = parseFloat(ptsMatch[1]);
        }
        const rmsMatch = line.match(/lavfi\.astats\.Overall\.RMS_level=(-?[0-9.]+|-inf)/);
        if (rmsMatch) {
          const val = rmsMatch[1] === '-inf' ? -100 : parseFloat(rmsMatch[1]);
          results.push({ time: currentTime, db: val });
        }
      }
      resolve(results);
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}
