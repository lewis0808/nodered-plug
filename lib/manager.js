#!/usr/bin/env node

/**
 * Node-RED多实例管理器启动脚本
 * 启动API服务器并提供实例管理功能
 */

const fs = require('fs');
const path = require('path');
const InstanceManagerAPI = require('./api-server');
const NodeRedInstanceManager = require('./instance-manager');

// 加载环境变量配置
function loadConfig() {
    const configPath = path.join(__dirname, '../config.env');
    const config = {};
    
    if (fs.existsSync(configPath)) {
        const content = fs.readFileSync(configPath, 'utf8');
        content.split('\n').forEach(line => {
            line = line.trim();
            if (line && !line.startsWith('#')) {
                const [key, value] = line.split('=');
                if (key && value) {
                    config[key.trim()] = value.trim();
                }
            }
        });
    }
    
    // 默认配置
    return {
        HOST: config.HOST || '0.0.0.0',
        API_PORT: parseInt(config.API_PORT) || 3000,
        BASE_PORT: parseInt(config.BASE_PORT) || 2000,
        INSTANCES_DIR: config.INSTANCES_DIR || './instances',
        AUTO_SAVE_INTERVAL: parseInt(config.AUTO_SAVE_INTERVAL) || 30000
    };
}

async function main() {
    console.log('🚀 启动Node-RED多实例管理器...');

    try {
        // 加载配置
        const config = loadConfig();
        console.log('📋 配置信息:');
        console.log(`   主机地址: ${config.HOST}`);
        console.log(`   API端口: ${config.API_PORT}`);
        console.log(`   基础端口: ${config.BASE_PORT}`);
        console.log(`   实例目录: ${config.INSTANCES_DIR}`);

        // 创建API服务器
        const api = new InstanceManagerAPI({
            host: config.HOST,
            port: config.API_PORT,
            manager: {
                host: config.HOST,
                basePort: config.BASE_PORT,
                baseDir: config.INSTANCES_DIR,
                autoSave: true,
                autoSaveInterval: config.AUTO_SAVE_INTERVAL
            }
        });

        // 启动API服务器
        const server = await api.start();

        // 优雅关闭处理
        const gracefulShutdown = async (signal) => {
            console.log(`\n收到 ${signal} 信号，开始优雅关闭...`);
            
            try {
                // 关闭HTTP服务器
                server.close(() => {
                    console.log('HTTP服务器已关闭');
                });

                // 关闭实例管理器
                await api.manager.shutdown();
                
                console.log('✅ 优雅关闭完成');
                process.exit(0);
            } catch (error) {
                console.error('关闭过程中出错:', error);
                process.exit(1);
            }
        };

        // 监听关闭信号
        process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
        process.on('SIGINT', () => gracefulShutdown('SIGINT'));

        console.log('✅ Node-RED多实例管理器启动成功!');
        console.log(`📝 API文档: http://${config.HOST}:${config.API_PORT}/api/info`);
        console.log(`🎯 管理界面: http://${config.HOST}:${config.API_PORT}`);
        console.log('\n🔧 API使用示例:');
        console.log(`创建实例: POST http://${config.HOST}:${config.API_PORT}/api/instances`);
        console.log('  {"name": "test1", "description": "测试实例1"}');
        console.log(`启动实例: POST http://${config.HOST}:${config.API_PORT}/api/instances/test1/start`);
        console.log(`查看实例: GET http://${config.HOST}:${config.API_PORT}/api/instances`);

    } catch (error) {
        console.error('❌ 启动失败:', error);
        process.exit(1);
    }
}

// 如果直接运行此脚本
if (require.main === module) {
    main().catch(error => {
        console.error('💥 启动过程中发生错误:', error);
        process.exit(1);
    });
}

module.exports = { InstanceManagerAPI, NodeRedInstanceManager };