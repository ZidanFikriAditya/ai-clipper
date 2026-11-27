import { AppConfig, ProjectJob, RenderedClipInfo } from '../types';

export async function fetchConfig(): Promise<AppConfig> {
  const res = await fetch('/api/config');
  if (!res.ok) throw new Error('Failed to load settings');
  return res.json();
}

export async function saveConfig(updates: Record<string, any>): Promise<{ success: boolean }> {
  const res = await fetch('/api/config', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
  if (!res.ok) throw new Error('Failed to save settings');
  return res.json();
}

export async function testDeepgramKey(apiKey?: string): Promise<{ success: boolean; message: string }> {
  const res = await fetch('/api/config/test-deepgram', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey }),
  });
  return res.json();
}

export async function testBedrock(creds: {
  bedrockApiUrl?: string;
  bedrockCloudApiKey?: string;
  bedrockModel?: string;
  awsRegion?: string;
  awsAccessKeyId?: string;
  awsSecretAccessKey?: string;
  bedrockModelId?: string;
  anthropicApiKey?: string;
}): Promise<{ success: boolean; message: string }> {
  const res = await fetch('/api/config/test-bedrock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(creds),
  });
  return res.json();
}

export interface CreateJobOptions {
  customPrompt?: string;
  targetDuration?: '30s' | '60s' | '120s' | 'custom' | 'auto';
  customDurationMin?: number;
  customDurationMax?: number;
  mode?: 'clipper' | 'subtitle_only';
  sourceChannelName?: string;
  autoRender?: boolean;
  aspectRatio?: '16:9' | '9:16';
  cropMode?: 'blur' | 'center';
  style?: any;
  splitMode?: boolean;
  gameplayCropMode?: 'blur' | 'center';
  framingLayout?: 'standard' | 'streamer_split' | 'podcast_dynamic' | 'podcast_speaker';
  enableWatermark?: boolean;
  enableHookCard?: boolean;
  enableHookVoiceover?: boolean;
  clippingAccountName?: string;
  sourceCreditText?: string;
}

export async function createJob(
  url: string,
  language = 'auto',
  options?: CreateJobOptions
): Promise<ProjectJob> {
  const res = await fetch('/api/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url,
      language,
      customPrompt: options?.customPrompt,
      targetDuration: options?.targetDuration,
      customDurationMin: options?.customDurationMin,
      customDurationMax: options?.customDurationMax,
      mode: options?.mode,
      sourceChannelName: options?.sourceChannelName,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as any).error || 'Failed to start video processing');
  }
  return res.json();
}

export async function uploadVideoJob(
  file: File,
  language = 'auto',
  options?: CreateJobOptions,
  onUploadProgress?: (progress: number) => void
): Promise<ProjectJob> {
  const formData = new FormData();
  formData.append('video', file);
  formData.append('language', language);
  if (options?.mode) formData.append('mode', options.mode);
  if (options?.sourceChannelName) formData.append('sourceChannelName', options.sourceChannelName);
  if (options?.customPrompt) formData.append('customPrompt', options.customPrompt);
  if (options?.targetDuration) formData.append('targetDuration', options.targetDuration);
  if (options?.customDurationMin !== undefined) formData.append('customDurationMin', options.customDurationMin.toString());
  if (options?.customDurationMax !== undefined) formData.append('customDurationMax', options.customDurationMax.toString());
  if (options?.autoRender !== undefined) formData.append('autoRender', options.autoRender ? 'true' : 'false');
  if (options?.aspectRatio) formData.append('aspectRatio', options.aspectRatio);
  if (options?.cropMode) formData.append('cropMode', options.cropMode);
  if (options?.style) formData.append('style', options.style);
  if (options?.splitMode !== undefined) formData.append('splitMode', options.splitMode ? 'true' : 'false');
  if (options?.gameplayCropMode) formData.append('gameplayCropMode', options.gameplayCropMode);
  if (options?.framingLayout) formData.append('framingLayout', options.framingLayout);
  if (options?.enableWatermark !== undefined) formData.append('enableWatermark', options.enableWatermark ? 'true' : 'false');
  if (options?.enableHookCard !== undefined) formData.append('enableHookCard', options.enableHookCard ? 'true' : 'false');
  if (options?.enableHookVoiceover !== undefined) formData.append('enableHookVoiceover', options.enableHookVoiceover ? 'true' : 'false');
  if (options?.clippingAccountName) formData.append('clippingAccountName', options.clippingAccountName);
  if (options?.sourceCreditText) formData.append('sourceCreditText', options.sourceCreditText);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/jobs/upload');

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onUploadProgress) {
        const percent = Math.round((e.loaded / e.total) * 100);
        onUploadProgress(percent);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch (err) {
          reject(new Error('Invalid response from server'));
        }
      } else {
        try {
          const err = JSON.parse(xhr.responseText);
          reject(new Error(err.error || 'Failed to upload video'));
        } catch {
          reject(new Error(`Upload failed with status ${xhr.status}`));
        }
      }
    };

    xhr.onerror = () => reject(new Error('Network error during file upload'));
    xhr.send(formData);
  });
}

export async function uploadWatermarkLogo(file: File): Promise<{ success: boolean; watermarkPath: string; watermarkUrl: string }> {
  const formData = new FormData();
  formData.append('watermark', file);
  const res = await fetch('/api/config/watermark', {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as any).error || 'Failed to upload watermark');
  }
  return res.json();
}

export async function loadDemoProject(sample = 'podcast'): Promise<ProjectJob> {
  const res = await fetch('/api/jobs/demo', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sample }),
  });
  if (!res.ok) throw new Error('Failed to load demo project');
  return res.json();
}

export async function getJob(id: string): Promise<ProjectJob> {
  const res = await fetch(`/api/jobs/${id}`);
  if (!res.ok) throw new Error('Failed to fetch job details');
  return res.json();
}

export async function renderClip(
  jobId: string,
  clipId: string,
  aspectRatio: '16:9' | '9:16',
  cropMode: 'blur' | 'center' = 'blur',
  style: any = 'hormozi',
  splitMode = false,
  gameplayCropMode: 'blur' | 'center' = 'blur',
  extraOptions?: {
    framingLayout?: 'standard' | 'streamer_split' | 'podcast_dynamic' | 'podcast_speaker';
    enableWatermark?: boolean;
    enableHookCard?: boolean;
    enableHookVoiceover?: boolean;
    clippingAccountName?: string;
    sourceCreditText?: string;
  }
): Promise<{ success: boolean; clip: RenderedClipInfo }> {
  const res = await fetch(`/api/jobs/${jobId}/render`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clipId,
      aspectRatio,
      cropMode,
      style,
      splitMode,
      gameplayCropMode,
      ...extraOptions,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as any).error || 'Failed to render clip');
  }
  return res.json();
}

export async function addCustomClip(
  jobId: string,
  startTime: number,
  endTime: number,
  title?: string
): Promise<{ success: boolean; clip: any }> {
  const res = await fetch(`/api/jobs/${jobId}/custom-clip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ startTime, endTime, title }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as any).error || 'Failed to create custom clip');
  }
  return res.json();
}
