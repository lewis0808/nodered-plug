#!/usr/bin/env node

/**
 * Node-RED多实例管理器启动脚本
 * 启动API服务器并提供实例管理功能
 */

const InstanceManagerAPI = require('./api-server');
const NodeRedInstanceManager = require('./instance-manager');

async function main() {
    console.log('🚀 启动Node-RED多实例管理器...');

    try {
        // 创建API服务器
        const api = new InstanceManagerAPI({
            port: 3000,
            manager: {
                basePort: 2000,
                baseDir: './instances',
                autoSave: true,
                autoSaveInterval: 30000 // 30秒自动保存一次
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
        console.log(`📝 API文档: http://localhost:3000/api/info`);
        console.log(`🎯 管理界面: http://localhost:3000`);
        console.log('\n🔧 API使用示例:');
        console.log('创建实例: POST http://localhost:3000/api/instances');
        console.log('  {"name": "test1", "description": "测试实例1"}');
        console.log('启动实例: POST http://localhost:3000/api/instances/test1/start');
        console.log('查看实例: GET http://localhost:3000/api/instances');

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