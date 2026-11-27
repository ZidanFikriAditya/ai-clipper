import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface FaceCropResult {
  detected: boolean;
  video_width?: number;
  video_height?: number;
  face?: { x: number; y: number; w: number; h: number };
  crop: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
}

export function detectFaceCrop(
  videoPath: string,
  timestamp: number = 2.0
): Promise<FaceCropResult> {
  return new Promise((resolve) => {
    const candidateScriptPaths = [
      path.resolve(process.cwd(), 'server', 'services', 'face_detector.py'),
      path.resolve(__dirname, '..', 'server', 'services', 'face_detector.py'),
      path.resolve(__dirname, 'face_detector.py'),
      path.resolve('/app/server/services/face_detector.py')
    ];
    const scriptPath = candidateScriptPaths.find(p => fs.existsSync(p));

    const candidateCascades = [
      path.resolve(process.cwd(), 'bin', 'haarcascade_frontalface_default.xml'),
      '/usr/share/opencv4/haarcascades/haarcascade_frontalface_default.xml',
      '/usr/share/opencv/haarcascades/haarcascade_frontalface_default.xml'
    ];
    const cascadePath = candidateCascades.find(p => fs.existsSync(p)) || '';

    const defaultResult: FaceCropResult = {
      detected: false,
      crop: { x: 420, y: 60, w: 1080, h: 640 }
    };

    if (!scriptPath) {
      console.warn('[FaceDetector] Script face_detector.py not found, using fallback crop');
      return resolve(defaultResult);
    }

    const pythonProc = spawn('python3', [
      scriptPath,
      videoPath,
      timestamp.toString(),
      cascadePath
    ]);

    let output = '';

    pythonProc.stdout.on('data', (d) => {
      output += d.toString();
    });

    pythonProc.on('close', (code) => {
      try {
        const json = JSON.parse(output.trim());
        if (json && json.crop) {
          return resolve(json);
        }
      } catch (e) {}
      resolve(defaultResult);
    });

    pythonProc.on('error', () => {
      resolve(defaultResult);
    });
  });
}
