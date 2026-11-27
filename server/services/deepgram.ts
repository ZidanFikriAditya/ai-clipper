import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

export interface DeepgramWord {
  word: string;
  punctuated_word?: string;
  start: number;
  end: number;
  confidence: number;
  speaker?: number;
}

export interface DeepgramUtterance {
  transcript: string;
  start: number;
  end: number;
  confidence: number;
  speaker?: number;
  words?: DeepgramWord[];
}

export interface TranscriptionResult {
  transcript: string;
  words: DeepgramWord[];
  utterances: DeepgramUtterance[];
  isDemo?: boolean;
}

export interface TranscribeOptions {
  language?: string; // 'auto' | 'id' | 'en' | 'ja' | 'es' | etc.
  model?: string;    // default 'nova-3'
}

export const SUPPORTED_LANGUAGES = [
  { code: 'auto', label: '🌐 Auto Detect (Otomatis)' },
  { code: 'id', label: '🇮🇩 Indonesian (Bahasa Indonesia)' },
  { code: 'en', label: '🇺🇸 English (Inggris)' },
  { code: 'ja', label: '🇯🇵 Japanese (Jepang)' },
  { code: 'es', label: '🇪🇸 Spanish (Spanyol)' },
  { code: 'ko', label: '🇰🇷 Korean (Korea)' },
  { code: 'zh', label: '🇨🇳 Chinese (Mandarin)' },
  { code: 'fr', label: '🇫🇷 French (Prancis)' },
  { code: 'de', label: '🇩🇪 German (Jerman)' },
  { code: 'pt', label: '🇵🇹 Portuguese (Portugis)' },
  { code: 'ar', label: '🇸🇦 Arabic (Arab)' },
];

export async function verifyDeepgramKey(apiKey: string): Promise<{ success: boolean; message: string }> {
  if (!apiKey || apiKey.trim() === '') {
    return { success: false, message: 'Deepgram API key is empty' };
  }
  try {
    const res = await fetch('https://api.deepgram.com/v1/projects', {
      headers: {
        Authorization: `Token ${apiKey.trim()}`,
      },
    });
    if (res.ok) {
      return { success: true, message: 'Deepgram API Key is valid and active!' };
    }
    const errData = await res.json().catch(() => ({}));
    return { success: false, message: (errData as any).err_msg || `Verification failed: HTTP ${res.status}` };
  } catch (err: any) {
    return { success: false, message: `Connection error: ${err.message}` };
  }
}

/**
 * Ensures audio is converted to a highly compressed, lightweight 16kHz mono MP3
 * (typically ~48kbps, < 4MB for 10 minutes) before uploading to Deepgram.
 */
export async function ensureLightweightMp3(
  inputAudioPath: string,
  onProgress?: (progress: number, stage: string) => void
): Promise<string> {
  if (!fs.existsSync(inputAudioPath)) {
    throw new Error(`Input audio file not found: ${inputAudioPath}`);
  }

  const ext = path.extname(inputAudioPath).toLowerCase();
  const stat = fs.statSync(inputAudioPath);

  // If already an mp3 and under 15MB, check if it's already our optimized format
  const isAlreadyOptimized = inputAudioPath.includes('_opt.mp3');
  if (isAlreadyOptimized && stat.size < 25 * 1024 * 1024) {
    return inputAudioPath;
  }

  // Create optimized mp3 alongside original
  const dir = path.dirname(inputAudioPath);
  const baseName = path.basename(inputAudioPath, ext);
  const outputPath = path.join(dir, `${baseName}_opt.mp3`);

  if (fs.existsSync(outputPath)) {
    return outputPath;
  }

  onProgress?.(25, 'Compressing audio with FFmpeg to lightweight 16kHz mono MP3 for Deepgram...');

  const ffmpegBin = fs.existsSync(path.resolve(process.cwd(), 'bin', 'ffmpeg'))
    ? path.resolve(process.cwd(), 'bin', 'ffmpeg')
    : 'ffmpeg';

  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpegBin, [
      '-y',
      '-thread_queue_size', '1024',
      '-i', inputAudioPath,
      '-vn',
      '-ac', '1',
      '-ar', '16000',
      '-c:a', 'libmp3lame',
      '-b:a', '48k',
      outputPath,
    ]);

    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        resolve();
      } else {
        // Fallback to original input if ffmpeg fails
        console.warn(`FFmpeg lightweight MP3 compression exited with code ${code}, falling back to original`);
        resolve();
      }
    });

    child.on('error', (err) => {
      console.warn('FFmpeg compression error, falling back to original:', err);
      resolve();
    });
  });

  return fs.existsSync(outputPath) ? outputPath : inputAudioPath;
}

function buildDeepgramListenUrl(model: string, lang: string): string {
  const url = new URL('https://api.deepgram.com/v1/listen');
  url.searchParams.set('model', model);
  url.searchParams.set('smart_format', 'true');
  url.searchParams.set('utterances', 'true');
  url.searchParams.set('punctuate', 'true');
  url.searchParams.set('words', 'true');
  url.searchParams.set('diarize', 'true');

  if (lang === 'auto' || !lang) {
    url.searchParams.set('detect_language', 'true');
  } else {
    url.searchParams.set('language', lang);
  }

  return url.toString();
}

export async function transcribeAudio(
  audioPath: string,
  apiKey?: string,
  options?: TranscribeOptions,
  onProgress?: (progress: number, stage: string) => void
): Promise<TranscriptionResult> {
  const key = apiKey?.trim();
  const language = (options?.language || 'auto').trim().toLowerCase();
  const requestedModel = (options?.model || 'nova-3').trim();

  // If no Deepgram key is configured, provide an intelligent synchronized demo fallback
  if (!key) {
    onProgress?.(50, `No Deepgram key provided - generating synchronized sample transcript (${language.toUpperCase()})...`);
    await new Promise((r) => setTimeout(r, 1200));
    return generateDemoTranscription(language);
  }

  // Ensure audio is compressed to lightweight MP3 using FFmpeg before uploading
  onProgress?.(25, 'Preparing & compressing audio track for Deepgram STT...');
  const optimizedAudioPath = await ensureLightweightMp3(audioPath, onProgress);
  const audioData = fs.readFileSync(optimizedAudioPath);

  let activeModel = requestedModel;
  let listenUrl = buildDeepgramListenUrl(activeModel, language);

  onProgress?.(35, `Uploading compressed audio to Deepgram ${activeModel} (${language.toUpperCase()})...`);

  let response = await fetch(listenUrl, {
    method: 'POST',
    headers: {
      Authorization: `Token ${key}`,
      'Content-Type': 'audio/mp3',
    },
    body: audioData,
  });

  // Graceful fallback: If Nova-3 returns HTTP 400 (e.g. language not yet supported on Nova-3), fall back to Nova-2
  if (!response.ok && activeModel === 'nova-3') {
    const errText = await response.text();
    console.warn(`Deepgram Nova-3 failed (${response.status}: ${errText}), gracefully falling back to Nova-2 multilingual...`);
    onProgress?.(45, `Language "${language}" falling back to Deepgram Nova-2 Multilingual...`);

    activeModel = 'nova-2';
    listenUrl = buildDeepgramListenUrl(activeModel, language);

    response = await fetch(listenUrl, {
      method: 'POST',
      headers: {
        Authorization: `Token ${key}`,
        'Content-Type': 'audio/mp3',
      },
      body: audioData,
    });
  }

  if (!response.ok) {
    const errText = await response.text();
    console.error('Deepgram API error:', response.status, errText);
    throw new Error(`Deepgram API returned HTTP ${response.status}: ${errText}`);
  }

  onProgress?.(90, 'Processing timestamped words and punctuation...');
  const json: any = await response.json();

  const alt = json.results?.channels?.[0]?.alternatives?.[0];
  if (!alt) {
    throw new Error('No transcription results returned by Deepgram');
  }

  const words: DeepgramWord[] = (alt.words || []).map((w: any) => ({
    word: w.word,
    punctuated_word: w.punctuated_word || w.word,
    start: w.start,
    end: w.end,
    confidence: w.confidence ?? 0.95,
    speaker: typeof w.speaker === 'number' ? w.speaker : undefined,
  }));

  const utterances: DeepgramUtterance[] = (json.results?.utterances || []).map((u: any) => ({
    transcript: u.transcript,
    start: u.start,
    end: u.end,
    confidence: u.confidence ?? 0.95,
    speaker: typeof u.speaker === 'number' ? u.speaker : undefined,
    words: (u.words || []).map((w: any) => ({
      word: w.word,
      punctuated_word: w.punctuated_word || w.word,
      start: w.start,
      end: w.end,
      confidence: w.confidence ?? 0.95,
      speaker: typeof w.speaker === 'number' ? w.speaker : undefined,
    })),
  }));

  return {
    transcript: alt.transcript || '',
    words,
    utterances,
    isDemo: false,
  };
}

function generateDemoTranscription(language = 'auto'): TranscriptionResult {
  const isIndonesian = language === 'id';

  const sentencesEn = [
    { text: "Most people think that success is about working eighty hours a week.", start: 2.0, duration: 4.2 },
    { text: "But the brutal truth that nobody wants to admit is completely different.", start: 6.5, duration: 4.0 },
    { text: "If you are working on the wrong vehicle, no amount of hard work is going to save you.", start: 11.0, duration: 5.5 },
    { text: "Think about this: someone digging a ditch for twelve hours burns way more energy than a software founder.", start: 17.0, duration: 6.2 },
    { text: "Yet one makes minimum wage, and the other builds a hundred million dollar business.", start: 23.5, duration: 5.0 },
    { text: "The difference is leverage.", start: 29.0, duration: 2.2 },
    { text: "Code, media, capital, and labor.", start: 31.5, duration: 3.5 },
    { text: "If you master just media and code today, you have infinite permissionless scale.", start: 35.5, duration: 5.8 },
    { text: "You can literally sleep while your distribution machine works for you twenty four seven.", start: 41.8, duration: 5.4 },
    { text: "That is the game everyone should be playing in this new AI era.", start: 47.8, duration: 4.8 },
  ];

  const sentencesId = [
    { text: "Banyak orang mengira sukses itu cuma soal kerja keras delapan puluh jam seminggu.", start: 2.0, duration: 4.2 },
    { text: "Tapi kenyataan pahit yang jarang disadari orang adalah sebaliknya.", start: 6.5, duration: 4.0 },
    { text: "Kalau kamu berada di kendaraan yang salah, sekeras apapun kamu bekerja hasilnya tetap nihil.", start: 11.0, duration: 5.5 },
    { text: "Coba bayangkan: orang yang menggali parit dua belas jam membakar energi jauh lebih banyak dari founder software.", start: 17.0, duration: 6.2 },
    { text: "Tapi yang satu dapat upah minimum, yang satu lagi membangun bisnis ratusan miliar rupiah.", start: 23.5, duration: 5.0 },
    { text: "Kuncinya cuma satu: leverage atau daya ungkit.", start: 29.0, duration: 2.2 },
    { text: "Media, koding, modal, dan tenaga kerja.", start: 31.5, duration: 3.5 },
    { text: "Kalau kamu kuasai media dan AI sekarang, kamu punya skala tanpa batas.", start: 35.5, duration: 5.8 },
    { text: "Kamu bisa tidur nyenyak sementara mesin distribusi kontenmu bekerja dua puluh empat jam non-stop.", start: 41.8, duration: 5.4 },
    { text: "Inilah game sesungguhnya yang wajib dimainkan di era AI saat ini.", start: 47.8, duration: 4.8 },
  ];

  const sentences = isIndonesian ? sentencesId : sentencesEn;
  const words: DeepgramWord[] = [];
  const utterances: DeepgramUtterance[] = [];

  let currentSpeaker = 0;
  for (let idx = 0; idx < sentences.length; idx++) {
    const s = sentences[idx];
    // Alternate speaker every 2 sentences to simulate podcast dialogue
    if (idx > 0 && idx % 2 === 0) {
      currentSpeaker = currentSpeaker === 0 ? 1 : 0;
    }
    const rawWords = s.text.split(' ');
    const wordDur = s.duration / rawWords.length;
    let curTime = s.start;

    for (const w of rawWords) {
      words.push({
        word: w.replace(/[.,?!]/g, ''),
        punctuated_word: w,
        start: parseFloat(curTime.toFixed(2)),
        end: parseFloat((curTime + wordDur * 0.9).toFixed(2)),
        confidence: 0.98,
        speaker: currentSpeaker,
      });
      curTime += wordDur;
    }

    utterances.push({
      transcript: s.text,
      start: s.start,
      end: parseFloat((s.start + s.duration).toFixed(2)),
      confidence: 0.98,
      speaker: currentSpeaker,
    });
  }

  return {
    transcript: sentences.map((s) => s.text).join(' '),
    words,
    utterances,
    isDemo: true,
  };
}
