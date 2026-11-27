import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { saveDbConfig, getDbConfig } from './db';

dotenv.config();

export interface AppConfig {
  deepgramApiKey?: string;
  awsRegion?: string;
  awsAccessKeyId?: string;
  awsSecretAccessKey?: string;
  bedrockModelId?: string;
  bedrockApiUrl?: string;
  bedrockCloudApiKey?: string;
  bedrockModel?: string;
  anthropicApiKey?: string;
  minimaxApiKey?: string;
  minimaxApiUrl?: string;
  minimaxModel?: string;
  enableHybridHighlight?: boolean;
  telegramBotToken?: string;
  telegramAllowedUsers?: string;
  defaultAspectRatio?: '16:9' | '9:16';
  defaultCropMode?: 'blur' | 'center';
  defaultSubtitleStyle?: string;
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

const SETTINGS_FILE = path.resolve(process.cwd(), 'data', 'settings.json');

const DEFAULT_CONFIG: AppConfig = {
  deepgramApiKey: process.env.DEEPGRAM_API_KEY || '',
  awsRegion: process.env.AWS_REGION || 'us-east-1',
  awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
  awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  bedrockModelId: process.env.BEDROCK_MODEL_ID || 'anthropic.claude-3-5-sonnet-20241022-v2:0',
  bedrockApiUrl: process.env.BEDROCK_API_URL || 'https://api.bedrock.com.de/v1/messages',
  bedrockCloudApiKey: process.env.BEDROCK_CLOUD_API_KEY || '',
  bedrockModel: process.env.BEDROCK_MODEL || 'claude-sonnet-5-5',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',
  minimaxApiKey: process.env.MINIMAX_API_KEY || '',
  minimaxApiUrl: process.env.MINIMAX_API_URL || 'https://api.minimax.io/v1/chat/completions',
  minimaxModel: process.env.MINIMAX_MODEL || 'MiniMax-Text-01',
  enableHybridHighlight: true,
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  telegramAllowedUsers: process.env.TELEGRAM_ALLOWED_USERS || '',
  defaultAspectRatio: '9:16',
  defaultCropMode: 'blur',
  defaultSubtitleStyle: 'hormozi',
  streamerSplitMode: false,
  gameplayCropMode: 'blur',
  watermarkPath: '',
  watermarkUrl: '',
  enableWatermark: false,
  enableHookCard: true,
  enableHookVoiceover: true,
  clippingAccountName: '@klipstudio_id',
  voiceGender: 'male',
  enableSourceAttribution: true,
};

let cachedConfig: AppConfig | null = null;

export async function initConfigFromDb() {
  try {
    const dbConfig = await getDbConfig();
    if (dbConfig && Object.keys(dbConfig).length > 0) {
      cachedConfig = { ...DEFAULT_CONFIG, ...dbConfig };
      // Sync to local disk for fast cold read
      const dir = path.dirname(SETTINGS_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(cachedConfig, null, 2), 'utf-8');
      console.log('📦 Loaded and cached app settings from PostgreSQL');
    }
  } catch (e) {
    console.warn('Failed to load initial config from DB:', e);
  }
}

export function getConfig(): AppConfig {
  if (cachedConfig) return { ...cachedConfig };

  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const data = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
      cachedConfig = { ...DEFAULT_CONFIG, ...data };
      return { ...cachedConfig };
    }
  } catch (err) {
    console.error('Error reading settings.json:', err);
  }
  return { ...DEFAULT_CONFIG };
}

export function saveConfig(updates: Partial<AppConfig>): AppConfig {
  const current = getConfig();
  const updated = { ...current, ...updates };
  cachedConfig = updated;

  try {
    const dir = path.dirname(SETTINGS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(updated, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error saving settings.json:', err);
  }

  // Persist to PostgreSQL asynchronously
  saveDbConfig(updated).catch((e) => console.warn('Async DB config save error:', e));

  return updated;
}
