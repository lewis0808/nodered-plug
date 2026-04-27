/**
 * Node-RED 实例管理器
 * 实例元数据和 flows 均持久化到 SQLite，instances/ 目录为运行时缓存
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs-extra');
const watch = require('node-watch');
const DbPersistence = require('./db-persistence');

class NodeRedInstanceManager {
    constructor(options = {}) {
        this.instances = new Map();
        this.host = options.host || '0.0.0.0';
        this.basePort = options.basePort || 2000;
        this.baseDir = options.baseDir || path.join(process.cwd(), 'instances');
        this.nodeRedPath = options.nodeRedPath
            || path.join(__dirname, '../packages/node_modules/node-red/red.js');
        this.logsDir = options.logsDir || path.join(this.baseDir, 'logs');

        const dbPath = options.dbPath
            || path.join(this.baseDir, 'manager.db');
        this.persistence = new DbPersistence(dbPath);

        fs.ensureDirSync(this.baseDir);
        fs.ensureDirSync(this.logsDir);

        if (options.autoSave !== false) {
            this.persistence.startAutoSave(
                () => this.instances,
                options.autoSaveInterval
            );
        }

        this.loadInstances().then(() => {
            console.log('实例配置加载完成');
        }).catch(err => {
            console.error('初始化时加载实例失败:', err);
        });
    }

    // ─── 日志 ─────────────────────────────────────────────────────────────────

    getLogFilePath(name) {
        const date = new Date().toISOString().split('T')[0];
        return path.join(this.logsDir, `${name}_${date}.log`);
    }

    createLogStream(name) {
        const logPath = this.getLogFilePath(name);
        const logStream = fs.createWriteStream(logPath, { flags: 'a' });
        const header = `\n${'='.repeat(80)}\n实例: ${name}\n启动时间: ${new Date().toISOString()}\n${'='.repeat(80)}\n`;
        logStream.write(header);
        return { logStream, logPath };
    }

    // ─── flows.json 文件监听 → 同步回 DB ─────────────────────────────────────

    _startFlowsWatcher(name) {
        const instance = this.instances.get(name);
        if (!instance) return;

        if (instance.fileWatcher) {
            instance.fileWatcher.close();
            instance.fileWatcher = null;
        }

        if (!fs.existsSync(instance.flowsPath)) return;

        let debounceTimer = null;
        instance.fileWatcher = watch(instance.flowsPath, { persistent: false }, (evt) => {
            if (evt !== 'update') return;
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(async () => {
                try {
                    const content = await fs.readFile(instance.flowsPath, 'utf8');
                    // 验证 JSON 合法
                    JSON.parse(content);
                    instance.flowsJson = content;
                    this.persistence.updateFlows(name, content);
                    console.log(`[${name}] flows 已同步到数据库`);
                } catch (err) {
                    // 文件写入中途读到不完整 JSON，忽略
                }
            }, 500);
        });
    }

    _stopFlowsWatcher(name) {
        const instance = this.instances.get(name);
        if (instance && instance.fileWatcher) {
            instance.fileWatcher.close();
            instance.fileWatcher = null;
        }
    }

    // ─── 创建实例 ─────────────────────────────────────────────────────────────

    async createInstance(config) {
        const {
            name,
            port = this.getNextAvailablePort(),
            description = '',
            sourceType = 'custom',
            sourceId = null,
            creatorId = null,
        } = config;

        if (this.instances.has(name)) {
            throw new Error(`实例 ${name} 已存在`);
        }

        const instanceDir = path.join(this.baseDir, name);
        await fs.ensureDir(instanceDir);

        const settingsPath = path.join(instanceDir, 'settings.js');
        const flowsPath    = path.join(instanceDir, 'flows.json');

        await fs.writeFile(settingsPath, this.generateSettings(name, port, instanceDir));
        if (!await fs.pathExists(flowsPath)) {
            await fs.writeJson(flowsPath, []);
        }

        const instance = {
            name,
            port,
            description,
            userDir:      instanceDir,
            settingsPath,
            flowsPath,
            flowsJson:   '[]',
            status:      'stopped',
            sourceType,
            sourceId,
            creatorId,
            process:     null,
            logStream:   null,
            fileWatcher: null,
            logPath:     null,
            createdAt:   new Date().toISOString(),
            lastStarted: null,
        };

        this.instances.set(name, instance);
        this.persistence.saveInstance(name, instance);
        return instance;
    }

    // ─── 启动实例 ─────────────────────────────────────────────────────────────

    async startInstance(name) {
        const instance = this.instances.get(name);
        if (!instance) throw new Error(`实例 ${name} 不存在`);
        if (instance.status === 'running') throw new Error(`实例 ${name} 已经在运行中`);

        // 确保工作目录存在
        await fs.ensureDir(instance.userDir);

        // 从 DB 恢复 settings.js（每次启动重新生成，确保配置最新）
        await fs.writeFile(
            instance.settingsPath,
            this.generateSettings(name, instance.port, instance.userDir)
        );

        // 从 DB 恢复 flows.json（DB 是唯一真值）
        try {
            const flows = JSON.parse(instance.flowsJson || '[]');
            await fs.writeJson(instance.flowsPath, flows, { spaces: 2 });
        } catch {
            await fs.writeJson(instance.flowsPath, []);
        }

        const { logStream, logPath } = this.createLogStream(name);
        instance.logStream = logStream;
        instance.logPath   = logPath;

        return new Promise((resolve, reject) => {
            const nodeCmd = process.platform === 'win32' ? 'node.exe' : 'node';
            const child = spawn(nodeCmd, [this.nodeRedPath, '--settings', instance.settingsPath], {
                cwd:   process.cwd(),
                stdio: ['ignore', 'pipe', 'pipe'],
                shell: process.platform === 'win32',
            });

            let hasResolved = false;
            let hasDeployed = false;

            child.stdout.on('data', (data) => {
                const output = data.toString();
                console.log(`[${name}] ${output}`);
                if (instance.logStream) {
                    instance.logStream.write(`[${new Date().toISOString()}] [STDOUT] ${output}`);
                }

                if (!hasResolved && (output.includes('Server now running at') || output.includes('Started flows'))) {
                    hasResolved = true;
                    instance.status      = 'running';
                    instance.lastStarted = new Date().toISOString();
                    this.persistence.updateStatus(name, 'running', instance.lastStarted);

                    // 启动 flows 文件监听，部署时自动同步回 DB
                    this._startFlowsWatcher(name);

                    if (!hasDeployed && output.includes('Server now running at')) {
                        hasDeployed = true;
                        setTimeout(async () => {
                            try {
                                await this.deployFlows(name);
                                console.log(`[${name}] 流程自动部署完成`);
                            } catch (err) {
                                console.error(`[${name}] 流程自动部署失败:`, err.message);
                            }
                        }, 2000);
                    }

                    resolve(instance);
                }
            });

            child.stderr.on('data', (data) => {
                const output = data.toString();
                console.error(`[${name}] Error: ${output}`);
                if (instance.logStream) {
                    instance.logStream.write(`[${new Date().toISOString()}] [STDERR] ${output}`);
                }
            });

            child.on('close', (code) => {
                console.log(`[${name}] 进程退出，代码: ${code}`);
                if (instance.logStream) {
                    instance.logStream.write(`[${new Date().toISOString()}] [SYSTEM] 进程退出，代码: ${code}\n`);
                    instance.logStream.end();
                    instance.logStream = null;
                }
                this._stopFlowsWatcher(name);
                instance.status  = 'stopped';
                instance.process = null;
                this.persistence.updateStatus(name, 'stopped');
            });

            child.on('error', (err) => {
                console.error(`[${name}] 启动失败:`, err);
                if (instance.logStream) {
                    instance.logStream.write(`[${new Date().toISOString()}] [ERROR] ${err.message}\n`);
                    instance.logStream.end();
                    instance.logStream = null;
                }
                this._stopFlowsWatcher(name);
                instance.status  = 'error';
                instance.process = null;
                this.persistence.updateStatus(name, 'error');
                reject(err);
            });

            instance.process = child;
            instance.status  = 'starting';
            this.persistence.updateStatus(name, 'starting');

            setTimeout(() => {
                if (instance.status === 'starting') {
                    instance.status = 'error';
                    this.persistence.updateStatus(name, 'error');
                    reject(new Error(`实例 ${name} 启动超时`));
                }
            }, 30000);
        });
    }

    // ─── 停止实例 ─────────────────────────────────────────────────────────────

    async stopInstance(name) {
        const instance = this.instances.get(name);
        if (!instance) throw new Error(`实例 ${name} 不存在`);
        if (instance.status !== 'running') throw new Error(`实例 ${name} 未在运行`);

        this._stopFlowsWatcher(name);

        return new Promise((resolve, reject) => {
            if (!instance.process || !instance.process.pid) {
                instance.status = 'stopped';
                this.persistence.updateStatus(name, 'stopped');
                return resolve(instance);
            }

            const cleanup = () => {
                if (instance.logStream) {
                    instance.logStream.write(`[${new Date().toISOString()}] [SYSTEM] 实例已停止\n`);
                    instance.logStream.end();
                    instance.logStream = null;
                }
                instance.status  = 'stopped';
                instance.process = null;
                this.persistence.updateStatus(name, 'stopped');
                resolve(instance);
            };

            if (process.platform === 'win32') {
                const { exec } = require('child_process');
                exec(`taskkill /F /T /PID ${instance.process.pid}`, () => cleanup());
                return;
            }

            let closed = false;
            const timeout = setTimeout(() => {
                if (!closed) {
                    closed = true;
                    try { instance.process.kill('SIGKILL'); } catch {}
                    cleanup();
                }
            }, 3000);

            instance.process.once('close', () => {
                if (!closed) {
                    closed = true;
                    clearTimeout(timeout);
                    cleanup();
                }
            });

            try {
                instance.process.kill('SIGTERM');
            } catch {
                if (!closed) {
                    closed = true;
                    clearTimeout(timeout);
                    cleanup();
                }
            }
        });
    }

    // ─── 删除实例 ─────────────────────────────────────────────────────────────

    async deleteInstance(name, deleteFiles = false) {
        const instance = this.instances.get(name);
        if (!instance) throw new Error(`实例 ${name} 不存在`);

        if (instance.status === 'running') await this.stopInstance(name);

        this._stopFlowsWatcher(name);
        this.instances.delete(name);
        this.persistence.deleteInstance(name);

        if (deleteFiles && instance.userDir) {
            await fs.remove(instance.userDir);
        }
        return true;
    }

    // ─── 查询 ─────────────────────────────────────────────────────────────────

    getInstance(name) {
        return this.instances.get(name);
    }

    getAllInstances() {
        return Array.from(this.instances.values());
    }

    async checkInstanceStatus(name) {
        const instance = this.instances.get(name);
        if (!instance) return null;
        if (instance.process && instance.status === 'running') {
            try { process.kill(instance.process.pid, 0); }
            catch { instance.status = 'stopped'; instance.process = null; }
        }
        return instance;
    }

    // ─── flows 读写 ───────────────────────────────────────────────────────────

    async getInstanceFlows(name) {
        const instance = this.instances.get(name);
        if (!instance) throw new Error(`实例 ${name} 不存在`);
        try { return JSON.parse(instance.flowsJson || '[]'); }
        catch { return []; }
    }

    async updateInstanceFlows(name, flows) {
        const instance = this.instances.get(name);
        if (!instance) throw new Error(`实例 ${name} 不存在`);

        const content = JSON.stringify(flows, null, 2);
        instance.flowsJson = JSON.stringify(flows);  // 紧凑存内存
        // 同步写磁盘和 DB
        await fs.writeFile(instance.flowsPath, content);
        this.persistence.updateFlows(name, instance.flowsJson);
        return true;
    }

    // ─── 从运行中的 Node-RED 拉取并保存 flows ────────────────────────────────

    async saveFlows(name) {
        const instance = this.instances.get(name);
        if (!instance) throw new Error(`实例 ${name} 不存在`);
        if (instance.status !== 'running') throw new Error(`实例 ${name} 未在运行`);

        const http = require('http');
        const flows = await new Promise((resolve, reject) => {
            const req = http.request({
                hostname: this.host === '0.0.0.0' ? '127.0.0.1' : this.host,
                port:     instance.port,
                path:     '/flows',
                method:   'GET',
                headers:  { 'Accept': 'application/json' },
            }, (res) => {
                let body = '';
                res.on('data', chunk => body += chunk);
                res.on('end', () => {
                    if (res.statusCode === 200) {
                        try { resolve(JSON.parse(body)); }
                        catch (e) { reject(new Error('解析 flows 失败')); }
                    } else {
                        reject(new Error(`获取 flows 失败: ${res.statusCode}`));
                    }
                });
            });
            req.on('error', reject);
            req.end();
        });

        await this.updateInstanceFlows(name, flows);
        console.log(`[${name}] flows 已保存，共 ${flows.length} 个节点`);
        return flows.length;
    }

    // ─── 部署流程到运行中的 Node-RED ─────────────────────────────────────────

    async deployFlows(name) {
        const instance = this.instances.get(name);
        if (!instance) throw new Error(`实例 ${name} 不存在`);
        if (instance.status !== 'running') throw new Error(`实例 ${name} 未在运行`);

        const http = require('http');
        let flows;
        try { flows = JSON.parse(instance.flowsJson || '[]'); }
        catch { flows = []; }

        return new Promise((resolve, reject) => {
            const data = JSON.stringify(flows);
            const req = http.request({
                hostname: this.host === '0.0.0.0' ? '127.0.0.1' : this.host,
                port:     instance.port,
                path:     '/flows',
                method:   'POST',
                headers: {
                    'Content-Type':               'application/json',
                    'Node-RED-Deployment-Type':   'full',
                    'Content-Length':             Buffer.byteLength(data),
                },
            }, (res) => {
                res.resume();
                res.on('end', () => {
                    if (res.statusCode === 200 || res.statusCode === 204) {
                        console.log(`[${name}] 流程部署成功`);
                        resolve(true);
                    } else {
                        reject(new Error(`部署失败: ${res.statusCode}`));
                    }
                });
            });
            req.on('error', reject);
            req.write(data);
            req.end();
        });
    }

    // ─── 端口分配 ─────────────────────────────────────────────────────────────

    getNextAvailablePort() {
        const used = new Set(Array.from(this.instances.values()).map(i => i.port));
        let port = this.basePort;
        while (used.has(port)) port++;
        return port;
    }

    // ─── 生成 settings.js ────────────────────────────────────────────────────

    generateSettings(name, port, userDir) {
        const absDir = path.resolve(userDir).replace(/\\/g, '\\\\');
        return `/**
 * Node-RED 实例配置: ${name}
 * 端口: ${port}
 */
module.exports = {
    uiHost: '${this.host}',
    uiPort: ${port},
    userDir: '${absDir}',
    flowFile: 'flows.json',
    credentialSecret: false,
    httpAdminRoot: '/',
    httpNodeRoot: '/',
    logging: {
        console: { level: 'info', metrics: false, audit: false }
    },
    editorTheme: {
        page:   { title: '${name}' },
        header: { title: '低代码开发平台 - ${name}' },
        tours:  false,
        projects: { enabled: false }
    },
    functionGlobalContext: {
        instanceName: '${name}',
        instancePort: ${port}
    },
    debugMaxLength: 1000,
    runtimeState: { enabled: false, ui: false }
};`;
    }

    // ─── 加载实例 ─────────────────────────────────────────────────────────────

    async loadInstances() {
        try {
            this.instances = await this.persistence.loadInstances();
            console.log(`已加载 ${this.instances.size} 个实例配置`);
        } catch (err) {
            console.error('加载实例配置失败:', err);
            this.instances = new Map();
        }
    }

    // ─── 兼容旧接口 ──────────────────────────────────────────────────────────

    async saveInstances() {
        await this.persistence.saveInstances(this.instances);
    }

    async updateInstanceConfig(name, updates) {
        const instance = this.instances.get(name);
        if (!instance) throw new Error(`实例 ${name} 不存在`);
        Object.assign(instance, updates);
        if (updates.port) {
            await fs.writeFile(
                instance.settingsPath,
                this.generateSettings(name, instance.port, instance.userDir)
            );
        }
        this.persistence.saveInstance(name, instance);
        return instance;
    }

    async createBackup() { return await this.persistence.createBackup(); }
    async restoreBackup(backupPath) {
        const ok = await this.persistence.restoreBackup(backupPath);
        if (ok) await this.loadInstances();
        return ok;
    }
    async getConfigInfo() { return await this.persistence.getConfigInfo(); }

    // ─── 日志 API ─────────────────────────────────────────────────────────────

    async getInstanceLogs(name) {
        const instance = this.instances.get(name);
        if (!instance) throw new Error(`实例 ${name} 不存在`);
        try {
            const files = await fs.readdir(this.logsDir);
            const logFiles = files.filter(f => f.startsWith(`${name}_`) && f.endsWith('.log'));
            const result = [];
            for (const file of logFiles) {
                const fp = path.join(this.logsDir, file);
                const st = await fs.stat(fp);
                result.push({ name: file, path: fp, size: st.size, modified: st.mtime });
            }
            return result.sort((a, b) => b.modified - a.modified);
        } catch { return []; }
    }

    async readInstanceLog(name, logFileName = null, lines = 100) {
        const instance = this.instances.get(name);
        if (!instance) throw new Error(`实例 ${name} 不存在`);
        let logPath;
        if (logFileName) {
            logPath = path.join(this.logsDir, logFileName);
        } else {
            const logs = await this.getInstanceLogs(name);
            if (!logs.length) return { content: '', totalLines: 0 };
            logPath = logs[0].path;
        }
        if (!await fs.pathExists(logPath)) throw new Error(`日志文件不存在: ${logPath}`);
        const content  = await fs.readFile(logPath, 'utf8');
        const allLines = content.split('\n');
        return {
            content:        allLines.slice(-lines).join('\n'),
            totalLines:     allLines.length,
            requestedLines: lines,
            logPath,
        };
    }

    async cleanOldLogs(name = null, keepDays = 7) {
        const cutoff = Date.now() - keepDays * 86400000;
        const files  = await fs.readdir(this.logsDir);
        let deleted  = 0;
        for (const file of files) {
            if (!file.endsWith('.log')) continue;
            if (name && !file.startsWith(`${name}_`)) continue;
            const fp = path.join(this.logsDir, file);
            const st = await fs.stat(fp);
            if (st.mtime.getTime() < cutoff) { await fs.remove(fp); deleted++; }
        }
        return { deletedCount: deleted, keepDays };
    }

    // ─── 关闭 ─────────────────────────────────────────────────────────────────

    async shutdown() {
        this.persistence.stopAutoSave();
        for (const instance of this.instances.values()) {
            if (instance.status === 'running') {
                try { await this.stopInstance(instance.name); }
                catch (err) { console.error(`停止实例 ${instance.name} 失败:`, err); }
            }
        }
        await this.persistence.saveInstances(this.instances);
        this.persistence.close();
        console.log('Instance Manager 已关闭');
    }
}

module.exports = NodeRedInstanceManager;
