/**
 * SQLite 持久化管理器
 * 替代 config-persistence.js，将实例配置和 flows 存储到 SQLite 数据库
 */

const path = require('path');
const fs = require('fs-extra');

class DbPersistence {
    constructor(dbPath = null) {
        this.dbPath = dbPath || path.join(process.cwd(), 'instances', 'manager.db');
        this.autoSaveInterval = null;
        fs.ensureDirSync(path.dirname(this.dbPath));

        const Database = require('better-sqlite3');
        this.db = new Database(this.dbPath);
        this.db.pragma('journal_mode = WAL');
        this._initSchema();
        console.log(`SQLite 数据库已连接: ${this.dbPath}`);
    }

    _initSchema() {
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS node_red_instances (
                name        TEXT PRIMARY KEY,
                port        INTEGER NOT NULL,
                description TEXT DEFAULT '',
                user_dir    TEXT NOT NULL,
                flows_json  TEXT DEFAULT '[]',
                status      TEXT DEFAULT 'stopped',
                source_type TEXT DEFAULT 'custom',
                source_id   TEXT DEFAULT NULL,
                creator_id  TEXT DEFAULT NULL,
                log_path    TEXT DEFAULT NULL,
                created_at  TEXT NOT NULL,
                last_started TEXT DEFAULT NULL,
                updated_at  TEXT NOT NULL
            )
        `);
    }

    // ─── 单条保存 ────────────────────────────────────────────────────────────

    saveInstance(name, instance) {
        const stmt = this.db.prepare(`
            INSERT OR REPLACE INTO node_red_instances
                (name, port, description, user_dir, flows_json, status,
                 source_type, source_id, creator_id, log_path,
                 created_at, last_started, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        stmt.run(
            name,
            instance.port,
            instance.description || '',
            instance.userDir,
            instance.flowsJson || '[]',
            instance.status || 'stopped',
            instance.sourceType || 'custom',
            instance.sourceId || null,
            instance.creatorId || null,
            instance.logPath || null,
            instance.createdAt
                ? new Date(instance.createdAt).toISOString()
                : new Date().toISOString(),
            instance.lastStarted
                ? new Date(instance.lastStarted).toISOString()
                : null,
            new Date().toISOString()
        );
    }

    // ─── 批量保存（事务）───────────────────────────────────────────────────────

    async saveInstances(instances) {
        const saveAll = this.db.transaction((map) => {
            for (const [name, instance] of map.entries()) {
                this.saveInstance(name, instance);
            }
        });
        saveAll(instances);
    }

    // ─── 加载所有实例 ─────────────────────────────────────────────────────────

    async loadInstances() {
        const rows = this.db.prepare('SELECT * FROM node_red_instances').all();
        const instances = new Map();

        for (const row of rows) {
            instances.set(row.name, {
                name:        row.name,
                port:        row.port,
                description: row.description,
                userDir:     row.user_dir,
                // settingsPath 和 flowsPath 从 userDir 推导，不存库
                settingsPath: path.join(row.user_dir, 'settings.js'),
                flowsPath:    path.join(row.user_dir, 'flows.json'),
                flowsJson:   row.flows_json || '[]',
                status:      'stopped',  // 重启后始终 stopped
                sourceType:  row.source_type,
                sourceId:    row.source_id,
                creatorId:   row.creator_id,
                logPath:     row.log_path,
                createdAt:   row.created_at,
                lastStarted: row.last_started,
                process:     null,
                logStream:   null,
                fileWatcher: null,
            });
        }

        console.log(`从数据库加载了 ${instances.size} 个实例`);
        return instances;
    }

    // ─── 精确更新 status（高频，避免全行写）──────────────────────────────────

    updateStatus(name, status, lastStarted = null) {
        const stmt = this.db.prepare(`
            UPDATE node_red_instances
            SET status = ?,
                last_started = COALESCE(?, last_started),
                updated_at   = ?
            WHERE name = ?
        `);
        stmt.run(
            status,
            lastStarted ? new Date(lastStarted).toISOString() : null,
            new Date().toISOString(),
            name
        );
    }

    // ─── 精确更新 flows_json（Node-RED 部署后同步）───────────────────────────

    updateFlows(name, flowsJson) {
        const content = typeof flowsJson === 'string'
            ? flowsJson
            : JSON.stringify(flowsJson);
        this.db.prepare(`
            UPDATE node_red_instances
            SET flows_json = ?, updated_at = ?
            WHERE name = ?
        `).run(content, new Date().toISOString(), name);
    }

    // ─── 删除实例 ─────────────────────────────────────────────────────────────

    deleteInstance(name) {
        this.db.prepare('DELETE FROM node_red_instances WHERE name = ?').run(name);
    }

    // ─── 自动保存（定期将内存 Map 同步到 DB）────────────────────────────────

    startAutoSave(getInstancesCallback, intervalMs = 30000) {
        if (this.autoSaveInterval) clearInterval(this.autoSaveInterval);
        this.autoSaveInterval = setInterval(async () => {
            try {
                const instances = getInstancesCallback();
                await this.saveInstances(instances);
            } catch (err) {
                console.error('自动保存失败:', err);
            }
        }, intervalMs);
        console.log(`自动保存已启动，间隔: ${intervalMs}ms`);
    }

    stopAutoSave() {
        if (this.autoSaveInterval) {
            clearInterval(this.autoSaveInterval);
            this.autoSaveInterval = null;
            console.log('自动保存已停止');
        }
    }

    // ─── 兼容旧接口 ──────────────────────────────────────────────────────────

    async getConfigInfo() {
        const total   = this.db.prepare('SELECT COUNT(*) AS c FROM node_red_instances').get().c;
        const running = this.db.prepare(
            "SELECT COUNT(*) AS c FROM node_red_instances WHERE status = 'running'"
        ).get().c;
        return { path: this.dbPath, instanceCount: total, runningCount: running };
    }

    async createBackup() {
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const backupPath = this.dbPath.replace('.db', `_backup_${ts}.db`);
        await this.db.backup(backupPath);
        console.log(`数据库备份已创建: ${backupPath}`);
        return backupPath;
    }

    async restoreBackup(backupPath) {
        if (!await fs.pathExists(backupPath)) throw new Error('备份文件不存在');
        this.db.close();
        await fs.copy(backupPath, this.dbPath);
        const Database = require('better-sqlite3');
        this.db = new Database(this.dbPath);
        this.db.pragma('journal_mode = WAL');
        this._initSchema();
        return true;
    }

    close() {
        this.stopAutoSave();
        this.db.close();
    }
}

module.exports = DbPersistence;
