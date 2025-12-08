/**
 * Node-RED实例管理器
 * 用于创建、启动、停止和管理多个Node-RED实例
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs-extra');
const ConfigPersistence = require('./config-persistence');

class NodeRedInstanceManager {
    constructor(options = {}) {
        this.instances = new Map(); // 存储实例信息
        this.host = options.host || '0.0.0.0';
        this.basePort = options.basePort || 2000;
        this.baseDir = options.baseDir || path.join(process.cwd(), 'instances');
        this.nodeRedPath = options.nodeRedPath || path.join(__dirname, '../packages/node_modules/node-red/red.js');
        this.logsDir = options.logsDir || path.join(this.baseDir, 'logs'); // 日志目录

        // 配置持久化
        this.persistence = new ConfigPersistence(options.configPath);

        // 确保实例目录和日志目录存在
        fs.ensureDirSync(this.baseDir);
        fs.ensureDirSync(this.logsDir);

        // 启动自动保存
        if (options.autoSave !== false) {
            this.persistence.startAutoSave(() => this.instances, options.autoSaveInterval);
        }

        // 异步加载实例配置
        this.loadInstances().then(() => {
            console.log('实例配置加载完成');
        }).catch(error => {
            console.error('初始化时加载实例失败:', error);
        });
    }

    /**
     * 创建日志文件路径
     */
    getLogFilePath(name) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
        return path.join(this.logsDir, `${name}_${timestamp}.log`);
    }

    /**
     * 创建日志写入流
     */
    createLogStream(name) {
        const logPath = this.getLogFilePath(name);
        const logStream = fs.createWriteStream(logPath, { flags: 'a' });

        // 写入日志头部
        const header = `\n${'='.repeat(80)}\n实例: ${name}\n启动时间: ${new Date().toISOString()}\n${'='.repeat(80)}\n`;
        logStream.write(header);

        return { logStream, logPath };
    }

    /**
     * 创建新的Node-RED实例
     */
    async createInstance(config) {
        const {
            name,
            port = this.getNextAvailablePort(),
            description = '',
            userDir = null
        } = config;

        if (this.instances.has(name)) {
            throw new Error(`实例 ${name} 已存在`);
        }

        // 创建实例目录
        const instanceDir = userDir || path.join(this.baseDir, name);
        await fs.ensureDir(instanceDir);

        // 生成settings.js配置文件
        const settings = this.generateSettings(name, port, instanceDir);
        const settingsPath = path.join(instanceDir, 'settings.js');
        await fs.writeFile(settingsPath, settings);

        // 创建空的flows.json
        const flowsPath = path.join(instanceDir, 'flows.json');
        if (!await fs.pathExists(flowsPath)) {
            await fs.writeJson(flowsPath, []);
        }

        // 存储实例信息
        const instance = {
            name,
            port,
            description,
            userDir: instanceDir,
            settingsPath,
            flowsPath,
            status: 'stopped',
            process: null,
            logStream: null,  // 日志写入流
            logPath: null,    // 当前日志文件路径
            createdAt: new Date(),
            lastStarted: null
        };

        this.instances.set(name, instance);

        // 保存配置
        await this.saveInstances();

        return instance;
    }

    /**
     * 启动Node-RED实例
     */
    async startInstance(name) {
        const instance = this.instances.get(name);
        if (!instance) {
            throw new Error(`实例 ${name} 不存在`);
        }

        if (instance.status === 'running') {
            throw new Error(`实例 ${name} 已经在运行中`);
        }

        // 确保实例目录存在
        try {
            await fs.ensureDir(instance.userDir);
        } catch (error) {
            console.error(`创建实例目录失败: ${error.message}`);
        }

        console.log(`正在启动实例 ${name}，无需安装依赖...`);

        // 创建日志写入流
        const { logStream, logPath } = this.createLogStream(name);
        instance.logStream = logStream;
        instance.logPath = logPath;
        console.log(`日志文件: ${logPath}`);

        return new Promise((resolve, reject) => {
            try {
                // 启动Node-RED进程
                // Windows环境下需要使用node.exe
                const nodeCommand = process.platform === 'win32' ? 'node.exe' : 'node';
                const child = spawn(nodeCommand, [
                    this.nodeRedPath,
                    '--settings', instance.settingsPath
                ], {
                    cwd: process.cwd(),
                    stdio: ['ignore', 'pipe', 'pipe'],
                    shell: process.platform === 'win32' // Windows下需要shell
                });

                // 标记是否已经部署过
                let hasDeployed = false;
                let hasResolved = false;

                // 监听进程输出
                child.stdout.on('data', (data) => {
                    const output = data.toString();
                    const timestamp = new Date().toISOString();
                    const logLine = `[${timestamp}] [STDOUT] ${output}`;

                    // 同时输出到控制台和日志文件
                    console.log(`[${name}] ${output}`);
                    if (instance.logStream) {
                        instance.logStream.write(logLine);
                    }

                    // 检测启动成功
                    if (!hasResolved && (output.includes('Server now running at') || output.includes('Started flows'))) {
                        hasResolved = true;
                        instance.status = 'running';
                        instance.lastStarted = new Date();
                        // 立即保存状态更新
                        this.saveInstances();
                        
                        // 只在首次启动成功时自动部署一次
                        if (!hasDeployed && output.includes('Server now running at')) {
                            hasDeployed = true;
                            // 延迟2秒自动部署流程，确保服务完全启动
                            setTimeout(async () => {
                                try {
                                    console.log(`[${name}] 首次启动，正在自动部署流程...`);
                                    await this.deployFlows(name);
                                    console.log(`[${name}] 流程自动部署完成`);
                                } catch (error) {
                                    console.error(`[${name}] 流程自动部署失败:`, error.message);
                                }
                            }, 2000);
                        }
                        
                        resolve(instance);
                    }
                });

                child.stderr.on('data', (data) => {
                    const output = data.toString();
                    const timestamp = new Date().toISOString();
                    const logLine = `[${timestamp}] [STDERR] ${output}`;

                    // 同时输出到控制台和日志文件
                    console.error(`[${name}] Error: ${output}`);
                    if (instance.logStream) {
                        instance.logStream.write(logLine);
                    }
                });

                child.on('close', (code) => {
                    const timestamp = new Date().toISOString();
                    const logLine = `[${timestamp}] [SYSTEM] 进程退出，代码: ${code}\n`;

                    console.log(`[${name}] 进程退出，代码: ${code}`);
                    if (instance.logStream) {
                        instance.logStream.write(logLine);
                        instance.logStream.end(); // 关闭日志流
                        instance.logStream = null;
                    }

                    instance.status = 'stopped';
                    instance.process = null;
                    // 立即保存状态更新
                    this.saveInstances();
                });

                child.on('error', (error) => {
                    const timestamp = new Date().toISOString();
                    const logLine = `[${timestamp}] [ERROR] 启动失败: ${error.message}\n`;

                    console.error(`[${name}] 启动失败:`, error);
                    if (instance.logStream) {
                        instance.logStream.write(logLine);
                        instance.logStream.end();
                        instance.logStream = null;
                    }

                    instance.status = 'error';
                    instance.process = null;
                    // 立即保存状态更新
                    this.saveInstances();
                    reject(error);
                });

                // 存储进程引用
                instance.process = child;
                instance.status = 'starting';
                // 立即保存状态更新
                this.saveInstances();

                // 设置启动超时
                setTimeout(() => {
                    if (instance.status === 'starting') {
                        instance.status = 'error';
                        // 立即保存状态更新
                        this.saveInstances();
                        reject(new Error(`实例 ${name} 启动超时`));
                    }
                }, 30000);

            } catch (error) {
                reject(error);
            }
        });
    }

    /**
     * 停止Node-RED实例
     */
    async stopInstance(name) {
        const instance = this.instances.get(name);
        if (!instance) {
            throw new Error(`实例 ${name} 不存在`);
        }

        if (instance.status !== 'running') {
            throw new Error(`实例 ${name} 未在运行`);
        }

        return new Promise((resolve, reject) => {
            if (instance.process && instance.process.pid) {
                console.log(`正在停止实例 ${name} (PID: ${instance.process.pid})...`);
                
                // Windows环境下直接使用taskkill强制终止进程树
                if (process.platform === 'win32') {
                    const { exec } = require('child_process');
                    
                    // 使用taskkill /F (强制) /T (终止进程树) /PID
                    const command = `taskkill /F /T /PID ${instance.process.pid}`;
                    console.log(`执行命令: ${command}`);
                    
                    exec(command, (error, stdout) => {
                        if (error && !error.message.includes('not found')) {
                            console.error(`终止进程失败: ${error.message}`);
                        } else {
                            console.log(`进程已终止: ${stdout}`);
                        }

                        // 关闭日志流
                        if (instance.logStream) {
                            const timestamp = new Date().toISOString();
                            instance.logStream.write(`[${timestamp}] [SYSTEM] 实例已停止\n`);
                            instance.logStream.end();
                            instance.logStream = null;
                        }

                        // 无论成功与否，都标记为已停止
                        instance.status = 'stopped';
                        instance.process = null;
                        this.saveInstances();
                        resolve(instance);
                    });
                } else {
                    // Unix/Linux/Mac系统
                    let closed = false;
                    
                    const timeout = setTimeout(() => {
                        if (!closed) {
                            console.log(`强制终止实例 ${name}...`);
                            try {
                                instance.process.kill('SIGKILL');
                            } catch (e) {
                                console.error(`强制终止失败: ${e.message}`);
                            }
                            closed = true;

                            // 关闭日志流
                            if (instance.logStream) {
                                const timestamp = new Date().toISOString();
                                instance.logStream.write(`[${timestamp}] [SYSTEM] 实例已强制停止\n`);
                                instance.logStream.end();
                                instance.logStream = null;
                            }

                            instance.status = 'stopped';
                            instance.process = null;
                            this.saveInstances();
                            resolve(instance);
                        }
                    }, 3000);

                    instance.process.on('close', () => {
                        if (!closed) {
                            closed = true;
                            clearTimeout(timeout);

                            // 关闭日志流
                            if (instance.logStream) {
                                const timestamp = new Date().toISOString();
                                instance.logStream.write(`[${timestamp}] [SYSTEM] 实例已停止\n`);
                                instance.logStream.end();
                                instance.logStream = null;
                            }

                            instance.status = 'stopped';
                            instance.process = null;
                            this.saveInstances();
                            resolve(instance);
                        }
                    });
                    
                    instance.process.on('error', (err) => {
                        console.error(`进程错误: ${err.message}`);
                    });
                    
                    // 尝试优雅停止
                    try {
                        instance.process.kill('SIGTERM');
                    } catch (e) {
                        console.error(`发送SIGTERM失败: ${e.message}`);
                        // 直接强制终止
                        if (!closed) {
                            closed = true;
                            clearTimeout(timeout);
                            try {
                                instance.process.kill('SIGKILL');
                            } catch (e2) {
                                console.error(`强制终止也失败: ${e2.message}`);
                            }

                            // 关闭日志流
                            if (instance.logStream) {
                                const timestamp = new Date().toISOString();
                                instance.logStream.write(`[${timestamp}] [SYSTEM] 实例已停止\n`);
                                instance.logStream.end();
                                instance.logStream = null;
                            }

                            instance.status = 'stopped';
                            instance.process = null;
                            this.saveInstances();
                            resolve(instance);
                        }
                    }
                }
            } else {
                console.log(`实例 ${name} 没有活动进程`);
                instance.status = 'stopped';
                this.saveInstances();
                resolve(instance);
            }
        });
    }

    /**
     * 删除实例
     */
    async deleteInstance(name, deleteFiles = false) {
        const instance = this.instances.get(name);
        if (!instance) {
            throw new Error(`实例 ${name} 不存在`);
        }

        // 如果实例正在运行，先停止
        if (instance.status === 'running') {
            await this.stopInstance(name);
        }

        // 删除实例记录
        this.instances.delete(name);

        // 保存配置
        await this.saveInstances();

        // 可选择删除文件
        if (deleteFiles && instance.userDir) {
            await fs.remove(instance.userDir);
        }

        return true;
    }

    /**
     * 获取实例信息
     */
    getInstance(name) {
        return this.instances.get(name);
    }

    /**
     * 获取所有实例
     */
    getAllInstances() {
        return Array.from(this.instances.values());
    }

    /**
     * 检查实例状态
     */
    async checkInstanceStatus(name) {
        const instance = this.instances.get(name);
        if (!instance) {
            return null;
        }

        // 检查进程是否还活着
        if (instance.process && instance.status === 'running') {
            try {
                process.kill(instance.process.pid, 0);
            } catch (e) {
                // 进程已死
                instance.status = 'stopped';
                instance.process = null;
            }
        }

        return instance;
    }

    /**
     * 获取下一个可用端口
     */
    getNextAvailablePort() {
        const usedPorts = Array.from(this.instances.values()).map(i => i.port);
        let port = this.basePort;
        while (usedPorts.includes(port)) {
            port++;
        }
        return port;
    }

    /**
     * 生成Node-RED配置文件
     */
    generateSettings(name, port, userDir) {
        const absoluteUserDir = path.resolve(userDir);
        // Windows路径需要转义反斜杠
        const escapedUserDir = absoluteUserDir.replace(/\\/g, '\\\\');
        return `/**
 * Node-RED实例配置: ${name}
 * 主机: ${this.host}
 * 端口: ${port}
 * 用户目录: ${absoluteUserDir}
 */

module.exports = {
    uiHost: '${this.host}',
    uiPort: ${port},
    userDir: '${escapedUserDir}',
    flowFile: 'flows.json',
    credentialSecret: false,
    
    httpAdminRoot: '/',
    httpNodeRoot: '/',
    
    ui: { path: "ui" },
    
    logging: {
        console: {
            level: "info",
            metrics: false,
            audit: false
        }
    },
    
    exportGlobalContextKeys: false,
    
    editorTheme: {
        page: {
            title: "${name}",
            favicon: "/absolute/path/to/theme/icon",
            css: "/absolute/path/to/custom/css/file"
        },
        header: {
            title: "低代码开发平台-${name}",
            image: "/absolute/path/to/header/image", 
            url: "http://nodered.org"
        },
        deployButton: {
            type: "simple",
            label: "Save",
            icon: "/absolute/path/to/deploy/button/image"
        },
        menu: { 
            "menu-item-help": {
                label: "Node-RED website",
                url: "http://nodered.org"
            }
        },
        userMenu: false,
        login: {
            image: "/absolute/path/to/login/page/big/image"
        },
        tours: false,  // 关闭欢迎引导和tours
        projects: {
            enabled: false
        },
        codeEditor: {
            lib: "ace",
            options: {}
        }
    },
    
    functionGlobalContext: {
        instanceName: '${name}',
        instancePort: ${port}
    },
    
    debugMaxLength: 1000,
    mqttReconnectTime: 15000,
    serialReconnectTime: 15000,
    
    // 禁用通知和更新检查
    runtimeState: {
        enabled: false,
        ui: false
    }
};`;
    }

    /**
     * 更新实例配置
     */
    async updateInstanceConfig(name, updates) {
        const instance = this.instances.get(name);
        if (!instance) {
            throw new Error(`实例 ${name} 不存在`);
        }

        // 更新实例信息
        Object.assign(instance, updates);

        // 如果更新了端口，需要重新生成配置文件
        if (updates.port && updates.port !== instance.port) {
            const settings = this.generateSettings(name, updates.port, instance.userDir);
            await fs.writeFile(instance.settingsPath, settings);
            instance.port = updates.port;
        }

        return instance;
    }

    /**
     * 获取实例流程
     */
    async getInstanceFlows(name) {
        const instance = this.instances.get(name);
        if (!instance) {
            throw new Error(`实例 ${name} 不存在`);
        }

        try {
            return await fs.readJson(instance.flowsPath);
        } catch (error) {
            return [];
        }
    }

    /**
     * 更新实例流程
     */
    async updateInstanceFlows(name, flows) {
        const instance = this.instances.get(name);
        if (!instance) {
            throw new Error(`实例 ${name} 不存在`);
        }

        await fs.writeJson(instance.flowsPath, flows, { spaces: 2 });
        return true;
    }

    /**
     * 部署流程到Node-RED实例
     */
    async deployFlows(name) {
        const instance = this.instances.get(name);
        if (!instance) {
            throw new Error(`实例 ${name} 不存在`);
        }

        if (instance.status !== 'running') {
            throw new Error(`实例 ${name} 未在运行`);
        }

        const http = require('http');
        const flowsContent = await fs.readJson(instance.flowsPath);
        
        return new Promise((resolve, reject) => {
            const data = JSON.stringify(flowsContent);
            
            const options = {
                hostname: this.host,
                port: instance.port,
                path: '/flows',
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Node-RED-Deployment-Type': 'full',
                    'Content-Length': Buffer.byteLength(data)
                }
            };
            
            const req = http.request(options, (res) => {
                let responseData = '';
                
                res.on('data', (chunk) => {
                    responseData += chunk;
                });
                
                res.on('end', () => {
                    if (res.statusCode === 200 || res.statusCode === 204) {
                        console.log(`[${name}] 流程部署成功`);
                        resolve(true);
                    } else {
                        console.error(`[${name}] 流程部署失败: ${res.statusCode}`);
                        reject(new Error(`部署失败: ${res.statusCode}`));
                    }
                });
            });
            
            req.on('error', (error) => {
                console.error(`[${name}] 流程部署错误:`, error);
                reject(error);
            });
            
            req.write(data);
            req.end();
        });
    }

    /**
     * 加载保存的实例配置
     */
    async loadInstances() {
        try {
            const savedInstances = await this.persistence.loadInstances();
            this.instances = savedInstances;

            // 如果没有保存的配置，尝试扫描现有实例目录
            if (this.instances.size === 0) {
                await this.scanExistingInstances();
            }

            console.log(`已加载 ${this.instances.size} 个实例配置`);
        } catch (error) {
            console.error('加载实例配置失败:', error);
            // 如果加载失败，尝试扫描现有实例
            await this.scanExistingInstances();
            // 初始化为空的Map
            if (!this.instances) {
                this.instances = new Map();
            }
        }
    }

    /**
     * 扫描现有实例目录并重建配置
     */
    async scanExistingInstances() {
        try {
            console.log('扫描现有实例目录...');
            const items = await fs.readdir(this.baseDir);

            for (const item of items) {
                // 跳过配置文件和非目录项
                if (item === 'manager-config.json' || item.startsWith('.')) {
                    continue;
                }

                const instanceDir = path.join(this.baseDir, item);
                const stat = await fs.stat(instanceDir);

                if (stat.isDirectory()) {
                    const settingsPath = path.join(instanceDir, 'settings.js');
                    const flowsPath = path.join(instanceDir, 'flows.json');

                    // 检查是否是有效的Node-RED实例目录
                    if (await fs.pathExists(settingsPath) && await fs.pathExists(flowsPath)) {
                        // 尝试从settings.js读取端口配置
                        let port = this.getNextAvailablePort();
                        try {
                            const settingsContent = await fs.readFile(settingsPath, 'utf8');
                            const portMatch = settingsContent.match(/uiPort:\s*(\d+)/);
                            if (portMatch) {
                                port = parseInt(portMatch[1]);
                            }
                        } catch (error) {
                            console.warn(`无法读取 ${item} 的端口配置，使用默认端口`);
                        }

                        // 重建实例配置
                        const instance = {
                            name: item,
                            port: port,
                            description: `已存在的实例 (扫描发现)`,
                            userDir: instanceDir,
                            settingsPath: settingsPath,
                            flowsPath: flowsPath,
                            status: 'stopped',
                            process: null,
                            createdAt: stat.birthtime || stat.ctime,
                            lastStarted: null
                        };

                        this.instances.set(item, instance);
                        console.log(`发现现有实例: ${item} (端口: ${port})`);
                    }
                }
            }

            // 保存重建的配置
            if (this.instances.size > 0) {
                await this.saveInstances();
                console.log(`重建并保存了 ${this.instances.size} 个实例的配置`);
            }

        } catch (error) {
            console.error('扫描现有实例失败:', error);
        }
    }

    /**
     * 保存当前实例配置
     */
    async saveInstances() {
        try {
            await this.persistence.saveInstances(this.instances);
        } catch (error) {
            console.error('保存实例配置失败:', error);
        }
    }

    /**
     * 创建配置备份
     */
    async createBackup() {
        return await this.persistence.createBackup();
    }

    /**
     * 恢复配置备份
     */
    async restoreBackup(backupPath) {
        const result = await this.persistence.restoreBackup(backupPath);
        if (result) {
            await this.loadInstances();
        }
        return result;
    }

    /**
     * 获取配置信息
     */
    async getConfigInfo() {
        return await this.persistence.getConfigInfo();
    }

    /**
     * 获取实例日志文件列表
     */
    async getInstanceLogs(name) {
        const instance = this.instances.get(name);
        if (!instance) {
            throw new Error(`实例 ${name} 不存在`);
        }

        try {
            const files = await fs.readdir(this.logsDir);
            const logFiles = files
                .filter(file => file.startsWith(`${name}_`) && file.endsWith('.log'))
                .map(file => ({
                    name: file,
                    path: path.join(this.logsDir, file),
                    size: 0,
                    created: null
                }));

            // 获取文件详细信息
            for (const logFile of logFiles) {
                try {
                    const stats = await fs.stat(logFile.path);
                    logFile.size = stats.size;
                    logFile.created = stats.birthtime || stats.ctime;
                    logFile.modified = stats.mtime;
                } catch (error) {
                    console.error(`获取日志文件信息失败: ${error.message}`);
                }
            }

            // 按创建时间倒序排列
            logFiles.sort((a, b) => b.created - a.created);

            return logFiles;
        } catch (error) {
            console.error('读取日志目录失败:', error);
            return [];
        }
    }

    /**
     * 读取实例日志文件内容
     * @param {string} name - 实例名称
     * @param {string} logFileName - 日志文件名(可选,默认最新的)
     * @param {number} lines - 读取最后N行(可选,默认100行)
     */
    async readInstanceLog(name, logFileName = null, lines = 100) {
        const instance = this.instances.get(name);
        if (!instance) {
            throw new Error(`实例 ${name} 不存在`);
        }

        try {
            let logPath;

            if (logFileName) {
                // 读取指定日志文件
                logPath = path.join(this.logsDir, logFileName);
            } else {
                // 读取最新的日志文件
                const logFiles = await this.getInstanceLogs(name);
                if (logFiles.length === 0) {
                    return { content: '', totalLines: 0 };
                }
                logPath = logFiles[0].path;
            }

            // 检查文件是否存在
            if (!await fs.pathExists(logPath)) {
                throw new Error(`日志文件不存在: ${logPath}`);
            }

            // 读取文件内容
            const content = await fs.readFile(logPath, 'utf8');
            const allLines = content.split('\n');
            const totalLines = allLines.length;

            // 获取最后N行
            const lastLines = allLines.slice(-lines).join('\n');

            return {
                content: lastLines,
                totalLines: totalLines,
                requestedLines: lines,
                logPath: logPath
            };
        } catch (error) {
            console.error('读取日志文件失败:', error);
            throw error;
        }
    }

    /**
     * 清理旧日志文件
     * @param {string} name - 实例名称(可选,清理指定实例的日志)
     * @param {number} keepDays - 保留最近N天的日志(默认7天)
     */
    async cleanOldLogs(name = null, keepDays = 7) {
        try {
            const files = await fs.readdir(this.logsDir);
            const cutoffTime = Date.now() - (keepDays * 24 * 60 * 60 * 1000);
            let deletedCount = 0;

            for (const file of files) {
                if (!file.endsWith('.log')) continue;

                // 如果指定了实例名,只清理该实例的日志
                if (name && !file.startsWith(`${name}_`)) continue;

                const filePath = path.join(this.logsDir, file);
                const stats = await fs.stat(filePath);

                if (stats.mtime.getTime() < cutoffTime) {
                    await fs.remove(filePath);
                    deletedCount++;
                    console.log(`已删除旧日志: ${file}`);
                }
            }

            return { deletedCount, keepDays };
        } catch (error) {
            console.error('清理日志失败:', error);
            throw error;
        }
    }


    /**
     * 停止管理器（清理资源）
     */
    async shutdown() {
        // 停止自动保存
        this.persistence.stopAutoSave();

        // 停止所有运行中的实例
        const runningInstances = Array.from(this.instances.values())
            .filter(instance => instance.status === 'running');

        for (const instance of runningInstances) {
            try {
                await this.stopInstance(instance.name);
                console.log(`已停止实例: ${instance.name}`);
            } catch (error) {
                console.error(`停止实例 ${instance.name} 失败:`, error);
            }
        }

        // 最后保存一次配置
        await this.saveInstances();

        console.log('Instance Manager 已关闭');
    }
}

module.exports = NodeRedInstanceManager;