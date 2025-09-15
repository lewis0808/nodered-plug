/**
 * 配置持久化管理器
 * 负责保存和恢复Node-RED实例配置
 */

const fs = require('fs-extra');
const path = require('path');

class ConfigPersistence {
    constructor(configPath = null) {
        this.configPath = configPath || path.join(process.cwd(), 'instances', 'manager-config.json');
        this.configDir = path.dirname(this.configPath);
        
        // 确保配置目录存在
        fs.ensureDirSync(this.configDir);
    }

    /**
     * 保存实例配置到文件
     */
    async saveInstances(instances) {
        try {
            // 将Map转换为可序列化的数组
            const instancesArray = Array.from(instances.entries()).map(([name, instance]) => {
                // 排除不可序列化的字段（如进程对象）
                const {process, ...serializableInstance} = instance;
                return {
                    name,
                    ...serializableInstance,
                    status: process ? 'stopped' : instance.status // 重启后默认为停止状态
                };
            });

            const config = {
                version: '1.0.0',
                lastSaved: new Date().toISOString(),
                instances: instancesArray,
                metadata: {
                    total: instancesArray.length,
                    running: instancesArray.filter(i => i.status === 'running').length
                }
            };

            await fs.writeJson(this.configPath, config, { spaces: 2 });
            console.log(`配置已保存到: ${this.configPath}`);
            return true;
        } catch (error) {
            console.error('保存配置失败:', error);
            throw error;
        }
    }

    /**
     * 从文件加载实例配置
     */
    async loadInstances() {
        try {
            if (!await fs.pathExists(this.configPath)) {
                console.log('配置文件不存在，返回空配置');
                return new Map();
            }

            const config = await fs.readJson(this.configPath);
            const instances = new Map();

            if (config.instances && Array.isArray(config.instances)) {
                for (const instanceData of config.instances) {
                    // 验证实例目录是否存在
                    if (await fs.pathExists(instanceData.userDir)) {
                        instances.set(instanceData.name, {
                            ...instanceData,
                            process: null, // 进程引用重启后需要重新建立
                            status: 'stopped' // 重启后默认为停止状态
                        });
                        console.log(`已加载实例: ${instanceData.name}`);
                    } else {
                        console.warn(`实例目录不存在，跳过实例: ${instanceData.name} (${instanceData.userDir})`);
                    }
                }
            }

            console.log(`总共加载了 ${instances.size} 个实例`);
            return instances;
        } catch (error) {
            console.error('加载配置失败:', error);
            throw error;
        }
    }

    /**
     * 创建配置备份
     */
    async createBackup() {
        try {
            if (!await fs.pathExists(this.configPath)) {
                throw new Error('配置文件不存在');
            }

            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const backupPath = this.configPath.replace('.json', `_backup_${timestamp}.json`);
            
            await fs.copy(this.configPath, backupPath);
            console.log(`配置备份已创建: ${backupPath}`);
            return backupPath;
        } catch (error) {
            console.error('创建备份失败:', error);
            throw error;
        }
    }

    /**
     * 恢复配置备份
     */
    async restoreBackup(backupPath) {
        try {
            if (!await fs.pathExists(backupPath)) {
                throw new Error('备份文件不存在');
            }

            await fs.copy(backupPath, this.configPath);
            console.log(`配置已从备份恢复: ${backupPath}`);
            return true;
        } catch (error) {
            console.error('恢复备份失败:', error);
            throw error;
        }
    }

    /**
     * 获取配置文件信息
     */
    async getConfigInfo() {
        try {
            if (!await fs.pathExists(this.configPath)) {
                return null;
            }

            const stats = await fs.stat(this.configPath);
            const config = await fs.readJson(this.configPath);

            return {
                path: this.configPath,
                size: stats.size,
                lastModified: stats.mtime,
                version: config.version,
                lastSaved: config.lastSaved,
                instanceCount: config.instances ? config.instances.length : 0
            };
        } catch (error) {
            console.error('获取配置信息失败:', error);
            throw error;
        }
    }

    /**
     * 清理配置（删除配置文件）
     */
    async clearConfig() {
        try {
            if (await fs.pathExists(this.configPath)) {
                await fs.remove(this.configPath);
                console.log('配置文件已删除');
                return true;
            }
            return false;
        } catch (error) {
            console.error('清理配置失败:', error);
            throw error;
        }
    }

    /**
     * 自动保存功能（定时保存）
     */
    startAutoSave(getInstancesCallback, intervalMs = 30000) {
        if (this.autoSaveInterval) {
            clearInterval(this.autoSaveInterval);
        }

        this.autoSaveInterval = setInterval(async () => {
            try {
                // 通过回调函数获取最新的实例数据
                const instances = getInstancesCallback();
                await this.saveInstances(instances);
                console.log('自动保存配置完成');
            } catch (error) {
                console.error('自动保存失败:', error);
            }
        }, intervalMs);

        console.log(`自动保存已启动，间隔: ${intervalMs}ms`);
    }

    /**
     * 停止自动保存
     */
    stopAutoSave() {
        if (this.autoSaveInterval) {
            clearInterval(this.autoSaveInterval);
            this.autoSaveInterval = null;
            console.log('自动保存已停止');
        }
    }
}

module.exports = ConfigPersistence;