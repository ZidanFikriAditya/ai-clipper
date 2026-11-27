import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';

export interface LayoutCropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PodcastSegment {
  start: number;
  end: number;
  type: 'single_face' | 'two_grid' | 'three_grid' | 'four_grid' | 'five_grid' | 'standard';
  faces_count: number;
  crops: LayoutCropBox[];
}

export interface PodcastLayoutResult {
  video_width: number;
  video_height: number;
  mode: string;
  segments: PodcastSegment[];
}

export async function detectPodcastLayout(
  videoPath: string,
  startTime: number,
  endTime: number,
  mode: 'podcast_dynamic' | 'podcast_speaker' = 'podcast_dynamic',
  diarizationData?: any
): Promise<PodcastLayoutResult> {
  const candidateScriptPaths = [
    path.resolve(process.cwd(), 'server', 'services', 'podcast_layout.py'),
    path.resolve('/app/server/services/podcast_layout.py'),
  ];
  const scriptPath = candidateScriptPaths.find(p => fs.existsSync(p));
  
  const fallbackResult: PodcastLayoutResult = {
    video_width: 1920,
    video_height: 1080,
    mode,
    segments: [
      {
        start: startTime,
        end: endTime,
        type: 'standard',
        faces_count: 0,
        crops: [{ x: 420, y: 0, w: 608, h: 1080 }],
      },
    ],
  };

  if (!fs.existsSync(scriptPath)) {
    console.warn(`[PodcastLayout] Script not found at ${scriptPath}, using fallback`);
    return fallbackResult;
  }

  let diarizationJsonPath = '';
  if (diarizationData) {
    try {
      const tmpDir = path.resolve(process.cwd(), 'data', 'temp');
      if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
      diarizationJsonPath = path.join(tmpDir, `diarize_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.json`);
      fs.writeFileSync(diarizationJsonPath, JSON.stringify(diarizationData));
    } catch (e) {
      console.warn('[PodcastLayout] Failed to write temp diarization JSON:', e);
    }
  }

  return new Promise((resolve) => {
    const args = [
      scriptPath,
      videoPath,
      startTime.toString(),
      endTime.toString(),
      mode,
    ];
    if (diarizationJsonPath) {
      args.push(diarizationJsonPath);
    }

    const pyProc = spawn('python3', args);
    let stdout = '';
    let stderr = '';

    pyProc.stdout.on('data', (d) => {
      stdout += d.toString();
    });

    pyProc.stderr.on('data', (d) => {
      stderr += d.toString();
    });

    pyProc.on('close', (code) => {
      if (diarizationJsonPath && fs.existsSync(diarizationJsonPath)) {
        try { fs.unlinkSync(diarizationJsonPath); } catch (e) {}
      }

      if (code !== 0) {
        console.warn(`[PodcastLayout] Python exited with code ${code}: ${stderr}`);
        return resolve(fallbackResult);
      }

      try {
        const json = JSON.parse(stdout.trim());
        if (json && Array.isArray(json.segments) && json.segments.length > 0) {
          return resolve(json);
        }
      } catch (err) {
        console.warn('[PodcastLayout] Failed to parse Python stdout JSON:', err, stdout);
      }
      return resolve(fallbackResult);
    });

    pyProc.on('error', (err) => {
      console.warn('[PodcastLayout] Spawn error:', err);
      if (diarizationJsonPath && fs.existsSync(diarizationJsonPath)) {
        try { fs.unlinkSync(diarizationJsonPath); } catch (e) {}
      }
      return resolve(fallbackResult);
    });
  });
}
