import pg from 'pg';
import fs from 'fs';
import path from 'path';

const { Pool } = pg;

let pool: pg.Pool | null = null;
let isConnected = false;

export function getDbPool(): pg.Pool | null {
  if (pool) return pool;

  const dbUrl = process.env.DATABASE_URL?.trim() ||
    `postgresql://${process.env.POSTGRES_USER || 'klipstudio'}:${process.env.POSTGRES_PASSWORD || 'klipstudio_secret_2026'}@${process.env.POSTGRES_HOST || 'localhost'}:${process.env.POSTGRES_PORT || 5432}/${process.env.POSTGRES_DB || 'klipstudio_db'}`;

  try {
    pool = new Pool({
      connectionString: dbUrl,
      connectionTimeoutMillis: 15000,
      idleTimeoutMillis: 30000,
      max: 20,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
    });

    pool.on('error', (err) => {
      console.warn('PostgreSQL idle client error (will auto-reconnect):', err.message);
    });

    return pool;
  } catch (err: any) {
    console.warn('Failed to initialize PostgreSQL pool:', err.message);
    return null;
  }
}

export async function initDb(): Promise<boolean> {
  const p = getDbPool();
  if (!p) return false;

  try {
    const client = await p.connect();
    isConnected = true;
    console.log('✅ Connected to PostgreSQL database!');

    // Create settings table
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key VARCHAR(100) PRIMARY KEY,
        value JSONB NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);

    // Create projects/jobs table
    await client.query(`
      CREATE TABLE IF NOT EXISTS project_jobs (
        id VARCHAR(100) PRIMARY KEY,
        url TEXT NOT NULL,
        language VARCHAR(50) DEFAULT 'auto',
        status VARCHAR(50) NOT NULL,
        progress INT DEFAULT 0,
        stage_message TEXT,
        error TEXT,
        metadata JSONB,
        transcription JSONB,
        clips JSONB DEFAULT '[]'::jsonb,
        rendered_clips JSONB DEFAULT '{}'::jsonb,
        custom_prompt TEXT,
        target_duration VARCHAR(50),
        custom_duration_min INT,
        custom_duration_max INT,
        source_type VARCHAR(50) DEFAULT 'youtube',
        local_file_path TEXT,
        original_file_name TEXT,
        created_at BIGINT NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
      ALTER TABLE project_jobs ADD COLUMN IF NOT EXISTS custom_prompt TEXT;
      ALTER TABLE project_jobs ADD COLUMN IF NOT EXISTS target_duration VARCHAR(50);
      ALTER TABLE project_jobs ADD COLUMN IF NOT EXISTS custom_duration_min INT;
      ALTER TABLE project_jobs ADD COLUMN IF NOT EXISTS custom_duration_max INT;
      ALTER TABLE project_jobs ADD COLUMN IF NOT EXISTS source_type VARCHAR(50) DEFAULT 'youtube';
      ALTER TABLE project_jobs ADD COLUMN IF NOT EXISTS local_file_path TEXT;
      ALTER TABLE project_jobs ADD COLUMN IF NOT EXISTS original_file_name TEXT;
      ALTER TABLE project_jobs ADD COLUMN IF NOT EXISTS mode VARCHAR(50) DEFAULT 'clipper';
      ALTER TABLE project_jobs ADD COLUMN IF NOT EXISTS source_channel_name TEXT;
    `);

    client.release();

    // Auto-migrate from existing local disk files if PostgreSQL tables are empty
    await migrateLocalDataIfEmpty();

    return true;
  } catch (err: any) {
    console.warn(`PostgreSQL unavailable (${err.message}). Running in hybrid disk-storage mode.`);
    isConnected = false;
    return false;
  }
}

export function isDbActive(): boolean {
  return isConnected;
}

export async function saveDbConfig(config: Record<string, any>): Promise<void> {
  const p = getDbPool();
  if (!p || !isConnected) return;

  try {
    await p.query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('main_config', $1, NOW())
       ON CONFLICT (key) DO UPDATE
       SET value = $1, updated_at = NOW()`,
      [JSON.stringify(config)]
    );
  } catch (err: any) {
    console.warn('Failed to save config to PostgreSQL:', err.message);
  }
}

export async function getDbConfig(): Promise<Record<string, any> | null> {
  const p = getDbPool();
  if (!p || !isConnected) return null;

  try {
    const res = await p.query(`SELECT value FROM app_settings WHERE key = 'main_config' LIMIT 1`);
    if (res.rows.length > 0) {
      return res.rows[0].value;
    }
  } catch (err: any) {
    console.warn('Failed to load config from PostgreSQL:', err.message);
  }
  return null;
}

export async function upsertDbJob(job: any): Promise<void> {
  const p = getDbPool();
  if (!p) return;

  const queryText = `INSERT INTO project_jobs (
    id, url, language, status, progress, stage_message, error,
    metadata, transcription, clips, rendered_clips,
    custom_prompt, target_duration, custom_duration_min, custom_duration_max,
    source_type, local_file_path, original_file_name, mode, source_channel_name,
    created_at, updated_at
  ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, NOW())
  ON CONFLICT (id) DO UPDATE SET
    url = EXCLUDED.url,
    language = EXCLUDED.language,
    status = EXCLUDED.status,
    progress = EXCLUDED.progress,
    stage_message = EXCLUDED.stage_message,
    error = EXCLUDED.error,
    metadata = EXCLUDED.metadata,
    transcription = EXCLUDED.transcription,
    clips = EXCLUDED.clips,
    rendered_clips = EXCLUDED.rendered_clips,
    custom_prompt = EXCLUDED.custom_prompt,
    target_duration = EXCLUDED.target_duration,
    custom_duration_min = EXCLUDED.custom_duration_min,
    custom_duration_max = EXCLUDED.custom_duration_max,
    source_type = EXCLUDED.source_type,
    local_file_path = EXCLUDED.local_file_path,
    original_file_name = EXCLUDED.original_file_name,
    mode = EXCLUDED.mode,
    source_channel_name = EXCLUDED.source_channel_name,
    updated_at = NOW()`;

  const values = [
    job.id,
    job.url,
    job.language || 'auto',
    job.status,
    job.progress || 0,
    job.stageMessage || '',
    job.error || null,
    job.metadata ? JSON.stringify(job.metadata) : null,
    job.transcription ? JSON.stringify(job.transcription) : null,
    JSON.stringify(job.clips || []),
    JSON.stringify(job.renderedClips || {}),
    job.customPrompt || null,
    job.targetDuration || null,
    job.customDurationMin || null,
    job.customDurationMax || null,
    job.sourceType || 'youtube',
    job.localFilePath || null,
    job.originalFileName || null,
    job.mode || 'clipper',
    job.sourceChannelName || null,
    job.createdAt || Date.now(),
  ];

  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await p.query(queryText, values);
      isConnected = true;
      return;
    } catch (err: any) {
      if (attempt === 1 && (err.message.includes('timeout') || err.message.includes('Connection terminated') || err.message.includes('closed'))) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      console.warn(`Failed to upsert job ${job.id} to PostgreSQL (attempt ${attempt}):`, err.message);
    }
  }
}

export async function getAllDbJobs(): Promise<any[]> {
  const p = getDbPool();
  if (!p || !isConnected) return [];

  try {
    const res = await p.query(`SELECT * FROM project_jobs ORDER BY created_at DESC`);
    return res.rows.map((row) => ({
      id: row.id,
      url: row.url,
      language: row.language,
      status: row.status,
      progress: row.progress,
      stageMessage: row.stage_message,
      error: row.error,
      metadata: row.metadata,
      transcription: row.transcription,
      clips: row.clips,
      renderedClips: row.rendered_clips,
      customPrompt: row.custom_prompt,
      targetDuration: row.target_duration,
      customDurationMin: row.custom_duration_min,
      customDurationMax: row.custom_duration_max,
      sourceType: row.source_type || 'youtube',
      localFilePath: row.local_file_path,
      originalFileName: row.original_file_name,
      mode: row.mode || 'clipper',
      sourceChannelName: row.source_channel_name,
      createdAt: Number(row.created_at),
    }));
  } catch (err: any) {
    console.warn('Failed to load jobs from PostgreSQL:', err.message);
    return [];
  }
}

export async function getDbJob(id: string): Promise<any | null> {
  const p = getDbPool();
  if (!p || !isConnected) return null;

  try {
    const res = await p.query(`SELECT * FROM project_jobs WHERE id = $1 LIMIT 1`, [id]);
    if (res.rows.length === 0) return null;
    const row = res.rows[0];
    return {
      id: row.id,
      url: row.url,
      language: row.language,
      status: row.status,
      progress: row.progress,
      stageMessage: row.stage_message,
      error: row.error,
      metadata: row.metadata,
      transcription: row.transcription,
      clips: row.clips,
      renderedClips: row.rendered_clips,
      customPrompt: row.custom_prompt,
      targetDuration: row.target_duration,
      customDurationMin: row.custom_duration_min,
      customDurationMax: row.custom_duration_max,
      sourceType: row.source_type || 'youtube',
      localFilePath: row.local_file_path,
      originalFileName: row.original_file_name,
      mode: row.mode || 'clipper',
      sourceChannelName: row.source_channel_name,
      createdAt: Number(row.created_at),
    };
  } catch (err: any) {
    console.warn(`Failed to load job ${id} from PostgreSQL:`, err.message);
    return null;
  }
}

async function migrateLocalDataIfEmpty() {
  const p = getDbPool();
  if (!p) return;

  const dataDir = path.resolve(process.cwd(), 'data');

  // Migrate config
  try {
    const cfgCheck = await p.query(`SELECT COUNT(*) FROM app_settings`);
    if (parseInt(cfgCheck.rows[0].count, 10) === 0) {
      const cfgFile = path.join(dataDir, 'config.json');
      if (fs.existsSync(cfgFile)) {
        const raw = JSON.parse(fs.readFileSync(cfgFile, 'utf-8'));
        await saveDbConfig(raw);
        console.log('📦 Migrated existing config.json to PostgreSQL!');
      }
    }
  } catch (e) {}

  // Migrate jobs
  try {
    const jobsCheck = await p.query(`SELECT COUNT(*) FROM project_jobs`);
    if (parseInt(jobsCheck.rows[0].count, 10) === 0) {
      const projFile = path.join(dataDir, 'projects.json');
      if (fs.existsSync(projFile)) {
        const raw = JSON.parse(fs.readFileSync(projFile, 'utf-8'));
        if (Array.isArray(raw)) {
          for (const j of raw) {
            await upsertDbJob(j);
          }
          console.log(`📦 Migrated ${raw.length} existing project(s) to PostgreSQL!`);
        }
      }
    }
  } catch (e) {}
}
