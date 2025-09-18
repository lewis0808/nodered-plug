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
        
        // 配置持久化
        this.persistence = new ConfigPersistence(options.configPath);
        
        // 确保实例目录存在
        fs.ensureDirSync(this.baseDir);
        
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

        // 创建package.json
        const packageJsonPath = path.join(instanceDir, 'package.json');
        if (!await fs.pathExists(packageJsonPath)) {
            // 构建本地OPC UA包的路径
            const opcuaPackagePath = path.join(this.baseDir, 'node-red-contrib-iiot-opcua-4.1.2.tgz');
            const relativePath = path.relative(instanceDir, opcuaPackagePath);
            
            const packageJson = {
                "name": "node-red-project",
                "description": "A Node-RED Project",
                "version": "0.0.1",
                "private": true,
                "dependencies": {
                    "node-red-contrib-iiot-opcua": `file:${relativePath}`
                }
            };
            await fs.writeJson(packageJsonPath, packageJson, { spaces: 4 });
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

        // 检查是否需要安装依赖
        const needsInstall = await this.checkDependenciesNeedInstall(instance.userDir);
        
        if (needsInstall) {
            try {
                console.log(`正在为实例 ${name} 安装依赖...`);
                await this.installDependencies(instance.userDir);
                console.log(`实例 ${name} 依赖安装完成`);
            } catch (error) {
                console.error(`实例 ${name} 依赖安装失败:`, error);
                throw new Error(`依赖安装失败: ${error.message}`);
            }
        } else {
            console.log(`实例 ${name} 依赖已存在且最新，跳过安装`);
        }

        return new Promise((resolve, reject) => {
            try {
                // 启动Node-RED进程
                const child = spawn('node', [
                    this.nodeRedPath,
                    '--settings', instance.settingsPath
                ], {
                    cwd: process.cwd(),
                    stdio: ['ignore', 'pipe', 'pipe']
                });

                // 监听进程输出
                child.stdout.on('data', (data) => {
                    const output = data.toString();
                    console.log(`[${name}] ${output}`);
                    
                    // 检测启动成功
                    if (output.includes('Server now running at') || output.includes('Started flows')) {
                        instance.status = 'running';
                        instance.lastStarted = new Date();
                        // 立即保存状态更新
                        this.saveInstances();
                        resolve(instance);
                    }
                });

                child.stderr.on('data', (data) => {
                    console.error(`[${name}] Error: ${data}`);
                });

                child.on('close', (code) => {
                    console.log(`[${name}] 进程退出，代码: ${code}`);
                    instance.status = 'stopped';
                    instance.process = null;
                    // 立即保存状态更新
                    this.saveInstances();
                });

                child.on('error', (error) => {
                    console.error(`[${name}] 启动失败:`, error);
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
            if (instance.process) {
                instance.process.on('close', () => {
                    instance.status = 'stopped';
                    instance.process = null;
                    // 立即保存状态更新
                    this.saveInstances();
                    resolve(instance);
                });

                // 优雅停止
                instance.process.kill('SIGTERM');
                
                // 如果10秒后还没停止，强制终止
                setTimeout(() => {
                    if (instance.process) {
                        instance.process.kill('SIGKILL');
                    }
                }, 10000);
            } else {
                instance.status = 'stopped';
                // 立即保存状态更新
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
        return `/**
 * Node-RED实例配置: ${name}
 * 主机: ${this.host}
 * 端口: ${port}
 * 用户目录: ${absoluteUserDir}
 */

module.exports = {
    uiHost: '${this.host}',
    uiPort: ${port},
    userDir: '${absoluteUserDir}',
    flowFile: 'flows.json',
    credentialSecret: false,
    
    httpAdminRoot: '/',
    httpNodeRoot: '/api',
    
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
     * 检查是否需要安装依赖
     */
    async checkDependenciesNeedInstall(instanceDir) {
        const nodeModulesPath = path.join(instanceDir, 'node_modules');
        const opcuaPath = path.join(nodeModulesPath, 'node-red-contrib-iiot-opcua');
        const packageJsonPath = path.join(instanceDir, 'package.json');
        const packageLockPath = path.join(instanceDir, 'package-lock.json');
        
        // 如果 node_modules 不存在，需要安装
        if (!await fs.pathExists(nodeModulesPath)) {
            console.log('node_modules 不存在，需要安装依赖');
            return true;
        }
        
        // 如果 OPC UA 包不存在，需要安装
        if (!await fs.pathExists(opcuaPath)) {
            console.log('OPC UA 包不存在，需要安装依赖');
            return true;
        }
        
        // 如果 package.json 比 package-lock.json 新，需要重新安装
        if (await fs.pathExists(packageJsonPath) && await fs.pathExists(packageLockPath)) {
            const packageJsonStat = await fs.stat(packageJsonPath);
            const packageLockStat = await fs.stat(packageLockPath);
            
            if (packageJsonStat.mtime > packageLockStat.mtime) {
                console.log('package.json 已更新，需要重新安装依赖');
                return true;
            }
        }
        
        // 如果 package-lock.json 不存在，需要安装
        if (!await fs.pathExists(packageLockPath)) {
            console.log('package-lock.json 不存在，需要安装依赖');
            return true;
        }
        
        return false;
    }

    /**
     * 查找可复用的node_modules目录
     */
    async findReusableNodeModules() {
        try {
            const items = await fs.readdir(this.baseDir);
            
            for (const item of items) {
                if (item === 'manager-config.json' || item.startsWith('.')) {
                    continue;
                }
                
                const instanceDir = path.join(this.baseDir, item);
                const stat = await fs.stat(instanceDir);
                
                if (stat.isDirectory()) {
                    const nodeModulesPath = path.join(instanceDir, 'node_modules');
                    const opcuaPath = path.join(nodeModulesPath, 'node-red-contrib-iiot-opcua');
                    
                    // 检查是否有完整的node_modules和OPC UA包
                    if (await fs.pathExists(nodeModulesPath) && await fs.pathExists(opcuaPath)) {
                        console.log(`找到可复用的node_modules: ${item}`);
                        return nodeModulesPath;
                    }
                }
            }
        } catch (error) {
            console.warn('查找可复用node_modules失败:', error);
        }
        
        return null;
    }

    /**
     * 创建node_modules符号链接
     */
    async createNodeModulesSymlink(instanceDir, sourceNodeModules) {
        const targetNodeModules = path.join(instanceDir, 'node_modules');
        
        try {
            // 如果目标已存在，先删除
            if (await fs.pathExists(targetNodeModules)) {
                await fs.remove(targetNodeModules);
            }
            
            // 创建符号链接
            await fs.ensureSymlink(sourceNodeModules, targetNodeModules);
            console.log(`✅ 已创建node_modules符号链接: ${targetNodeModules} -> ${sourceNodeModules}`);
            return true;
        } catch (error) {
            console.error('创建符号链接失败:', error);
            return false;
        }
    }

    /**
     * 安装实例依赖包
     */
    async installDependencies(instanceDir) {
        // 首先尝试使用符号链接复用现有的node_modules
        const reusableNodeModules = await this.findReusableNodeModules();
        
        if (reusableNodeModules) {
            console.log('使用符号链接复用现有依赖，跳过npm安装...');
            const symlinkSuccess = await this.createNodeModulesSymlink(instanceDir, reusableNodeModules);
            
            if (symlinkSuccess) {
                // 复制package-lock.json以确保一致性
                const sourcePackageLock = path.join(path.dirname(reusableNodeModules), 'package-lock.json');
                const targetPackageLock = path.join(instanceDir, 'package-lock.json');
                
                if (await fs.pathExists(sourcePackageLock)) {
                    await fs.copy(sourcePackageLock, targetPackageLock);
                    console.log('已复制package-lock.json');
                }
                
                return Promise.resolve();
            } else {
                console.log('符号链接创建失败，回退到npm安装...');
            }
        }
        
        // 回退到传统的npm安装
        return new Promise((resolve, reject) => {
            console.log(`正在为实例安装依赖包...`);
            
            const npm = spawn('npm', ['install'], {
                cwd: instanceDir,
                stdio: ['ignore', 'pipe', 'pipe']
            });

            let output = '';
            let errorOutput = '';

            npm.stdout.on('data', (data) => {
                const text = data.toString();
                output += text;
                console.log(`[npm install] ${text.trim()}`);
            });

            npm.stderr.on('data', (data) => {
                const text = data.toString();
                errorOutput += text;
                console.warn(`[npm install] ${text.trim()}`);
            });

            npm.on('close', (code) => {
                if (code === 0) {
                    console.log(`实例依赖包安装完成`);
                    resolve();
                } else {
                    console.error(`依赖包安装失败，退出代码: ${code}`);
                    console.error(`错误输出: ${errorOutput}`);
                    reject(new Error(`依赖包安装失败: ${errorOutput}`));
                }
            });

            npm.on('error', (error) => {
                console.error(`启动npm install失败:`, error);
                reject(error);
            });
        });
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