import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import { useAuthStore } from '@/features/auth/hooks/useAuthStore';

export interface HifzLog {
  id: string;
  user_id: string;
  date: string; // YYYY-MM-DD
  task_type: 'izhar' | 'review' | 'memorization';
  eighths_amount: number;
  range_string?: string;
  for_date?: string;
  created_at?: string;
  updated_at?: string;
  deleted_at?: string;
  sync_status?: 'synced' | 'pending_upload' | 'pending_delete';
}

class DBServiceNative {
  private dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

  private getUid(): string {
    const uid = useAuthStore.getState().user?.id;
    if (!uid) {
      console.warn('[DatabaseService] Warning: SQLite operation executed without an active auth session!');
      return 'anonymous_fallback';
    }
    return uid;
  }

  private getDb(): Promise<SQLite.SQLiteDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = (async () => {
        try {
          const db = await SQLite.openDatabaseAsync('murajaa.db');

          // Check if hifz_log exists and uses INTEGER for id (needs UUID migration)
          let needsUUIDMigration = false;
          try {
            const tableInfo = await db.getAllAsync<{ name: string; type: string }>('PRAGMA table_info(hifz_log)');
            const idCol = tableInfo.find(c => c.name === 'id');
            needsUUIDMigration = !!(idCol && idCol.type.toUpperCase().includes('INT'));
          } catch (e) {
            // Table might not exist yet
          }

          if (needsUUIDMigration) {
            console.log('[UUID Migration] Starting local DB migration...');
            const activeUid = useAuthStore.getState().user?.id || 'legacy_user';
            
            // 1. Create temporary table with UUID primary key and user_id
            await db.execAsync(`
              CREATE TABLE IF NOT EXISTS hifz_log_uuid (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                date TEXT NOT NULL,
                task_type TEXT NOT NULL,
                eighths_amount INTEGER NOT NULL,
                range_string TEXT,
                for_date TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                deleted_at DATETIME,
                sync_status TEXT DEFAULT 'pending_upload'
              );
            `);
            
            // 2. Fetch all old records
            const oldLogs = await db.getAllAsync<any>('SELECT * FROM hifz_log');
            
            // 3. Re-insert with random UUIDs and current user_id
            for (const log of oldLogs) {
              const uuid = Crypto.randomUUID();
              await db.runAsync(
                'INSERT INTO hifz_log_uuid (id, user_id, date, task_type, eighths_amount, range_string, for_date, created_at, updated_at, deleted_at, sync_status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [
                  uuid,
                  activeUid,
                  log.date, 
                  log.task_type, 
                  log.eighths_amount, 
                  log.range_string || null, 
                  log.for_date || null, 
                  log.created_at,
                  new Date().toISOString(), // updated_at
                  null,                     // deleted_at
                  'pending_upload'          // sync_status
                ]
              );
            }

            // 4. Safely swap tables
            await db.execAsync(`
              DROP TABLE hifz_log;
              ALTER TABLE hifz_log_uuid RENAME TO hifz_log;
            `);
            
            console.log('[UUID Migration] Completed successfully!');
          } else {
            // Standard initialization for new users or already migrated users
            await db.execAsync(`
              CREATE TABLE IF NOT EXISTS hifz_log (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                date TEXT NOT NULL,
                task_type TEXT NOT NULL,
                eighths_amount INTEGER NOT NULL,
                range_string TEXT,
                for_date TEXT,
                created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                deleted_at DATETIME,
                sync_status TEXT DEFAULT 'pending_upload'
              );
            `);

            // Apply existing additive schema migrations
            try {
              await db.execAsync(`ALTER TABLE hifz_log ADD COLUMN range_string TEXT;`);
            } catch (e) {}

            try {
              await db.execAsync(`ALTER TABLE hifz_log ADD COLUMN for_date TEXT;`);
              await db.execAsync(`UPDATE hifz_log SET for_date = date WHERE for_date IS NULL;`);
            } catch (e) {
              try {
                await db.execAsync(`UPDATE hifz_log SET for_date = date WHERE for_date IS NULL;`);
              } catch (e2) {}
            }
            
            // Multi-tenant migration: Add user_id to legacy tables
            try {
              await db.execAsync(`ALTER TABLE hifz_log ADD COLUMN user_id TEXT;`);
              const activeUid = useAuthStore.getState().user?.id || 'legacy_user';
              await db.execAsync(`UPDATE hifz_log SET user_id = '${activeUid}' WHERE user_id IS NULL;`);
              // Mark the column NOT NULL if possible, but SQLite ALTER TABLE doesn't support adding NOT NULL easily without default.
            } catch (e) {
              try {
                // If column exists, just backfill any nulls
                const activeUid = useAuthStore.getState().user?.id || 'legacy_user';
                await db.execAsync(`UPDATE hifz_log SET user_id = '${activeUid}' WHERE user_id IS NULL;`);
              } catch (e2) {}
            }
            
            // Phase 3 Sync Migrations
            try { await db.execAsync(`ALTER TABLE hifz_log ADD COLUMN updated_at DATETIME;`); } catch(e) {}
            try { await db.execAsync(`ALTER TABLE hifz_log ADD COLUMN deleted_at DATETIME;`); } catch(e) {}
            try { await db.execAsync(`ALTER TABLE hifz_log ADD COLUMN sync_status TEXT DEFAULT 'pending_upload';`); } catch(e) {}
            
            // Ensure any existing rows have proper sync metadata
            try {
              await db.execAsync(`UPDATE hifz_log SET sync_status = 'pending_upload' WHERE sync_status IS NULL;`);
              await db.execAsync(`UPDATE hifz_log SET updated_at = CURRENT_TIMESTAMP WHERE updated_at IS NULL;`);
            } catch(e) {}
          }

          return db;
        } catch (error) {
          console.error('SQLite init error:', error);
          throw error;
        }
      })();
    }
    return this.dbPromise;
  }

  async initDb(): Promise<void> {
    // Explicitly await the setup to ensure it finishes during startup
    await this.getDb();
  }

  async addLog(date: string, taskType: 'izhar' | 'review' | 'memorization', eighthsAmount: number, rangeString?: string, forDate?: string): Promise<void> {
    try {
      const db = await this.getDb();
      const actualForDate = forDate || date;
      const uuid = Crypto.randomUUID();
      const uid = this.getUid();
      const now = new Date().toISOString();
      await db.runAsync(
        'INSERT INTO hifz_log (id, user_id, date, task_type, eighths_amount, range_string, for_date, updated_at, sync_status) VALUES ($id, $uid, $date, $task, $amount, $range, $forDate, $updatedAt, $sync)',
        { $id: uuid, $uid: uid, $date: date, $task: taskType, $amount: eighthsAmount, $range: rangeString || null, $forDate: actualForDate, $updatedAt: now, $sync: 'pending_upload' }
      );
      
      console.log(`\n[CREATE TRACE] addLog physically inserted row into SQLite:`);
      console.log(`[CREATE TRACE] row id: ${uuid}`);
      console.log(`[CREATE TRACE] task_type: ${taskType}`);
      console.log(`[CREATE TRACE] for_date: ${actualForDate}`);
      console.log(`[CREATE TRACE] sync_status: 'pending_upload'\n`);
    } catch (error) {
      console.error('SQLite insert error:', error);
    }
  }

  async getLogsForDate(date: string): Promise<HifzLog[]> {
    try {
      const db = await this.getDb();
      const uid = this.getUid();
      const rows = await db.getAllAsync<HifzLog>(
        'SELECT * FROM hifz_log WHERE for_date = $date AND user_id = $uid AND deleted_at IS NULL ORDER BY created_at DESC',
        { $date: date, $uid: uid }
      );
      console.log(`\n[QUERY TRACE] getLogsForDate('${date}') returned ${rows.length} rows for UID ${uid}.`);
      if (rows.length > 0) {
        console.log(`[QUERY TRACE] Rows:`, rows.map(r => `[id:${r.id}, date:${r.date}, for_date:${r.for_date}, type:${r.task_type}, deleted_at:${r.deleted_at}]`));
      }
      return rows;
    } catch (error) {
      console.error('SQLite select error:', error);
      return [];
    }
  }

  async getAllLogs(): Promise<HifzLog[]> {
    try {
      const db = await this.getDb();
      const uid = this.getUid();

      // --- FORENSIC TRACE ---
      const absoluteAll = await db.getAllAsync<HifzLog>('SELECT * FROM hifz_log');
      console.log(`\n[FORENSIC TRACE] Absolute total rows in hifz_log (no filters): ${absoluteAll.length}`);
      absoluteAll.forEach(r => {
        console.log(`[FORENSIC ROW] id:${r.id}, uid:${r.user_id}, date:${r.date}, for_date:${r.for_date}, type:${r.task_type}, del:${r.deleted_at}, sync:${r.sync_status}`);
      });
      // ----------------------

      const rows = await db.getAllAsync<HifzLog>(
        'SELECT * FROM hifz_log WHERE user_id = $uid AND deleted_at IS NULL ORDER BY date DESC, created_at DESC',
        { $uid: uid }
      );
      console.log(`\n[QUERY TRACE] getAllLogs() returned ${rows.length} rows for UID ${uid}.`);
      if (rows.length > 0) {
        console.log(`[QUERY TRACE] First 5 Rows:`, rows.slice(0, 5).map(r => `[id:${r.id}, date:${r.date}, for_date:${r.for_date}, type:${r.task_type}, deleted_at:${r.deleted_at}]`));
      }
      return rows;
    } catch (error) {
      console.error('SQLite select all error:', error);
      return [];
    }
  }

  async removeLog(forDate: string, taskType: 'izhar' | 'review' | 'memorization'): Promise<void> {
    try {
      const db = await this.getDb();
      const uid = this.getUid();
      const now = new Date().toISOString();
      
      console.log(`\n[DELETE TRACE] Caller invoked DatabaseService.removeLog for for_date: ${forDate}, taskType: ${taskType}`);
      
      const rowsToSoftDelete = await db.getAllAsync<HifzLog>(
        'SELECT id FROM hifz_log WHERE for_date = $forDate AND task_type = $task AND user_id = $uid AND deleted_at IS NULL',
        { $forDate: forDate, $task: taskType, $uid: uid }
      );

      if (rowsToSoftDelete.length > 0) {
        console.log(`[DELETE TRACE] Soft-deleting rows with IDs: ${rowsToSoftDelete.map(r => r.id).join(', ')}`);
      } else {
        console.log(`[DELETE TRACE] No active rows found matching for_date: ${forDate}, taskType: ${taskType}`);
      }

      await db.runAsync(
        'UPDATE hifz_log SET deleted_at = $now, updated_at = $now, sync_status = $sync WHERE for_date = $forDate AND task_type = $task AND user_id = $uid AND deleted_at IS NULL',
        { $now: now, $sync: 'pending_upload', $forDate: forDate, $task: taskType, $uid: uid }
      );
    } catch (error) {
      console.error('SQLite delete error:', error);
    }
  }

  // --- Sync Engine Helpers ---

  async getPendingUploads(): Promise<HifzLog[]> {
    try {
      const db = await this.getDb();
      const uid = this.getUid();
      console.log(`\n[SYNC TRACE] DatabaseService.getPendingUploads() invoked for UID: ${uid}`);

      // Diagnostic: fetch all rows for this user regardless of status
      const totalLogs = await db.getAllAsync<HifzLog>(
        "SELECT * FROM hifz_log WHERE user_id = $uid",
        { $uid: uid }
      );
      console.log(`[SYNC TRACE] Total local hifz_log rows for this user: ${totalLogs.length}`);

      // Fetch pending uploads
      const pending = await db.getAllAsync<HifzLog>(
        "SELECT * FROM hifz_log WHERE user_id = $uid AND sync_status = 'pending_upload'",
        { $uid: uid }
      );
      
      console.log(`[SYNC TRACE] Found ${pending.length} rows explicitly marked 'pending_upload'`);
      if (pending.length > 0) {
        console.log(`[SYNC TRACE] Pending IDs:`, pending.map(r => r.id));
      }
      return pending;
    } catch (error) {
      console.error('[SYNC TRACE] SQLite getPendingUploads error:', error);
      return [];
    }
  }

  async markAsSynced(records: { id: string, updated_at: string }[]): Promise<void> {
    if (!records.length) return;
    try {
      const db = await this.getDb();
      for (const record of records) {
        await db.runAsync(
          `UPDATE hifz_log SET sync_status = 'synced' WHERE id = ? AND updated_at = ?`,
          [record.id, record.updated_at]
        );
      }
    } catch (error) {
      console.error('SQLite markAsSynced error:', error);
    }
  }

  async getLogById(id: string): Promise<HifzLog | null> {
    try {
      const db = await this.getDb();
      const result = await db.getAllAsync<HifzLog>('SELECT * FROM hifz_log WHERE id = ?', [id]);
      return result.length > 0 ? result[0] : null;
    } catch (error) {
      console.error('SQLite getLogById error:', error);
      return null;
    }
  }

  async mergeCloudLogs(cloudLogs: HifzLog[]): Promise<void> {
    if (!cloudLogs.length) return;
    console.log(`\n[SYNC TRACE] mergeCloudLogs starting for ${cloudLogs.length} logs...`);
    let inserted = 0;
    let updated = 0;
    let ignored = 0;

    try {
      const db = await this.getDb();
      // SQLite withTransactionAsync or iterative runAsync
      for (const cloudLog of cloudLogs) {
        const localLog = await this.getLogById(cloudLog.id!);

        if (!localLog) {
          // 1. Insert new row
          await db.runAsync(
            `INSERT INTO hifz_log (id, user_id, date, task_type, eighths_amount, range_string, for_date, created_at, updated_at, deleted_at, sync_status) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              cloudLog.id, cloudLog.user_id, cloudLog.date, cloudLog.task_type, cloudLog.eighths_amount, 
              cloudLog.range_string || null, cloudLog.for_date || null, cloudLog.created_at || null, 
              cloudLog.updated_at || null, cloudLog.deleted_at || null, 'synced'
            ]
          );
          inserted++;
        } else {
          // 2. Conflict Resolution (Last-Write-Wins)
          const localTime = new Date(localLog.updated_at || 0).getTime();
          const cloudTime = new Date(cloudLog.updated_at || 0).getTime();

          if (cloudTime > localTime) {
            // Cloud version is newer, overwrite local
            await db.runAsync(
              `UPDATE hifz_log SET 
                 date = ?, task_type = ?, eighths_amount = ?, range_string = ?, for_date = ?, 
                 updated_at = ?, deleted_at = ?, sync_status = 'synced' 
               WHERE id = ?`,
              [
                cloudLog.date, cloudLog.task_type, cloudLog.eighths_amount, cloudLog.range_string || null, cloudLog.for_date || null, 
                cloudLog.updated_at || null, cloudLog.deleted_at || null, cloudLog.id
              ]
            );
            updated++;
          } else {
            // Else: local version is newer (or equal), ignore cloud row. 
            // The local pending_upload flag will push the newer version upward eventually.
            ignored++;
          }
        }
      }
      console.log(`[SYNC TRACE] mergeCloudLogs complete! Inserted: ${inserted}, Updated: ${updated}, Ignored: ${ignored}`);

      // Count total rows post-merge
      const uid = this.getUid();
      const allRows = await db.getAllAsync<HifzLog>("SELECT * FROM hifz_log WHERE user_id = $uid", { $uid: uid });
      console.log(`[SYNC TRACE] Post-merge check: Total local hifz_log rows for UID ${uid} is now ${allRows.length}\n`);
    } catch (error) {
      console.error('SQLite mergeCloudLogs error:', error);
    }
  }
}

export const DatabaseService = new DBServiceNative();
