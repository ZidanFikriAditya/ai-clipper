export interface DeepgramWord {
  word: string;
  punctuated_word?: string;
  start: number;
  end: number;
  confidence: number;
}

export interface DeepgramUtterance {
  transcript: string;
  start: number;
  end: number;
  confidence: number;
}

export interface TranscriptionResult {
  transcript: string;
  words: DeepgramWord[];
  utterances: DeepgramUtterance[];
  isDemo?: boolean;
}

export interface ViralClip {
  id: string;
  title: string;
  hook: string;
  hook_summary?: string;
  start_time: number;
  end_time: number;
  duration: number;
  viral_score: number;
  virality_reason: string;
  hashtags: string[];
  summary: string;
}

export interface VideoMetadata {
  id: string;
  title: string;
  duration: number;
  thumbnail: string;
  uploader: string;
  viewCount: number;
  description: string;
}

export type SubtitleStyle =
  | 'hormozi'
  | 'beast'
  | 'tiktok_bounce'
  | 'retro_fire'
  | 'neon_glow'
  | 'lime'
  | 'cyan'
  | 'minimal';

export type FramingLayout =
  | 'standard'
  | 'streamer_split'
  | 'podcast_dynamic'
  | 'podcast_speaker';

export interface RenderedClipInfo {
  aspectRatio: '16:9' | '9:16';
  cropMode: 'blur' | 'center';
  style: SubtitleStyle;
  splitMode?: boolean;
  gameplayCropMode?: 'blur' | 'center';
  framingLayout?: FramingLayout;
  enableWatermark?: boolean;
  enableHookCard?: boolean;
  enableHookVoiceover?: boolean;
  videoUrl: string;
  srtUrl: string;
  assUrl: string;
  outputPath: string;
}

export type TargetClipDuration = '30s' | '60s' | '120s' | 'custom' | 'auto';
export type ProcessingMode = 'clipper' | 'subtitle_only';

export interface ProjectJob {
  id: string;
  url: string;
  sourceType?: 'youtube' | 'upload';
  localFilePath?: string;
  originalFileName?: string;
  mode?: ProcessingMode;
  sourceChannelName?: string;
  language?: string;
  customPrompt?: string;
  targetDuration?: TargetClipDuration;
  customDurationMin?: number;
  customDurationMax?: number;
  status: 'idle' | 'downloading' | 'transcribing' | 'analyzing' | 'ready' | 'rendering' | 'error';
  progress: number;
  stageMessage: string;
  error?: string;
  metadata?: VideoMetadata;
  transcription?: TranscriptionResult;
  clips: ViralClip[];
  renderedClips: Record<string, RenderedClipInfo>;
  autoRender?: boolean;
  autoRenderOptions?: any;
  createdAt: number;
}

export interface AppConfig {
  hasDeepgramKey: boolean;
  hasBedrockCredentials: boolean;
  hasBedrockCloudKey: boolean;
  hasAnthropicKey: boolean;
  hasMinimaxKey?: boolean;
  hasTelegramToken: boolean;
  isPostgresConnected?: boolean;
  minimaxApiUrl?: string;
  minimaxModel?: string;
  enableHybridHighlight?: boolean;
  bedrockApiUrl: string;
  bedrockModel: string;
  awsRegion: string;
  bedrockModelId: string;
  defaultAspectRatio: '16:9' | '9:16';
  defaultCropMode: 'blur' | 'center';
  defaultSubtitleStyle: SubtitleStyle;
  streamerSplitMode?: boolean;
  gameplayCropMode?: 'blur' | 'center';
  watermarkPath?: string;
  watermarkUrl?: string;
  enableWatermark?: boolean;
  enableHookCard?: boolean;
  enableHookVoiceover?: boolean;
  clippingAccountName?: string;
  voiceGender?: 'male' | 'female';
  enableSourceAttribution?: boolean;
}
