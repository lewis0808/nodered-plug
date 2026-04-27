/**
 * Node-RED多实例管理API服务器
 * 提供RESTful API来管理多个Node-RED实例
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const NodeRedInstanceManager = require('./instance-manager');

class InstanceManagerAPI {
    constructor(options = {}) {
        this.app = express();
        this.host = options.host || '0.0.0.0';
        this.port = options.port || 3000;
        this.manager = new NodeRedInstanceManager(options.manager || {});

        this.setupMiddleware();
        this.setupRoutes();
        this.setupErrorHandling();
    }

    setupMiddleware() {
        // 启用CORS
        this.app.use(cors());

        // 解析JSON请求体
        this.app.use(express.json());

        // 静态文件服务
        this.app.use(express.static(path.join(__dirname, '../public')));

        // 用户信息中间件
        this.app.use((req, res, next) => {
            // 从请求头中提取用户信息
            req.userId = req.headers['x-user-id'];
            req.username = req.headers['x-username'];
            next();
        });

        // 请求日志
        this.app.use((req, res, next) => {
            const userInfo = req.userId ? ` [User: ${req.username}]` : '';
            console.log(`${new Date().toISOString()} ${req.method} ${req.path}${userInfo}`);
            next();
        });
    }

    setupRoutes() {
        const router = express.Router();

        // 获取所有实例
        router.get('/instances', async (req, res) => {
            try {
                const instances = this.manager.getAllInstances();
                res.json({
                    success: true,
                    data: instances,
                    total: instances.length
                });
            } catch (error) {
                res.status(500).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 获取单个实例
        router.get('/instances/:name', async (req, res) => {
            try {
                const instance = await this.manager.checkInstanceStatus(req.params.name);
                if (!instance) {
                    return res.status(404).json({
                        success: false,
                        error: '实例不存在'
                    });
                }
                res.json({
                    success: true,
                    data: instance
                });
            } catch (error) {
                res.status(500).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 创建实例
        router.post('/instances', async (req, res) => {
            try {
                const { name, port, description, sourceType, sourceId, creatorId } = req.body;

                if (!name) {
                    return res.status(400).json({
                        success: false,
                        error: '实例名称不能为空'
                    });
                }

                const instance = await this.manager.createInstance({
                    name,
                    port,
                    description,
                    sourceType,
                    sourceId,
                    creatorId,
                });

                res.status(201).json({
                    success: true,
                    data: instance,
                    message: '实例创建成功'
                });
            } catch (error) {
                res.status(400).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 启动实例
        router.post('/instances/:name/start', async (req, res) => {
            try {
                const instance = await this.manager.startInstance(req.params.name);
                res.json({
                    success: true,
                    data: instance,
                    message: '实例启动成功'
                });
            } catch (error) {
                res.status(400).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 停止实例
        router.post('/instances/:name/stop', async (req, res) => {
            try {
                const instance = await this.manager.stopInstance(req.params.name);
                res.json({
                    success: true,
                    data: instance,
                    message: '实例停止成功'
                });
            } catch (error) {
                res.status(400).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 重启实例
        router.post('/instances/:name/restart', async (req, res) => {
            try {
                await this.manager.stopInstance(req.params.name);
                // 等待一下确保完全停止
                await new Promise(resolve => setTimeout(resolve, 2000));
                const instance = await this.manager.startInstance(req.params.name);
                res.json({
                    success: true,
                    data: instance,
                    message: '实例重启成功'
                });
            } catch (error) {
                res.status(400).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 更新实例配置
        router.put('/instances/:name', async (req, res) => {
            try {
                const updates = req.body;
                const instance = await this.manager.updateInstanceConfig(req.params.name, updates);
                res.json({
                    success: true,
                    data: instance,
                    message: '实例配置更新成功'
                });
            } catch (error) {
                res.status(400).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 删除实例
        router.delete('/instances/:name', async (req, res) => {
            try {
                const deleteFiles = req.query.deleteFiles === 'true';
                await this.manager.deleteInstance(req.params.name, deleteFiles);
                res.json({
                    success: true,
                    message: '实例删除成功'
                });
            } catch (error) {
                res.status(400).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 获取实例流程
        router.get('/instances/:name/flows', async (req, res) => {
            try {
                const flows = await this.manager.getInstanceFlows(req.params.name);
                res.json({
                    success: true,
                    data: flows
                });
            } catch (error) {
                res.status(400).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 更新实例流程
        router.put('/instances/:name/flows', async (req, res) => {
            try {
                const flows = req.body.flows || req.body;
                await this.manager.updateInstanceFlows(req.params.name, flows);
                res.json({
                    success: true,
                    message: '流程更新成功'
                });
            } catch (error) {
                res.status(400).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 保存编辑器当前 flows 到 DB
        router.post('/instances/:name/save', async (req, res) => {
            try {
                const count = await this.manager.saveFlows(req.params.name);
                res.json({
                    success: true,
                    message: '流程保存成功',
                    data: { nodeCount: count }
                });
            } catch (error) {
                res.status(400).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 部署实例流程
        router.post('/instances/:name/deploy', async (req, res) => {
            try {
                await this.manager.deployFlows(req.params.name);
                res.json({
                    success: true,
                    message: '流程部署成功'
                });
            } catch (error) {
                res.status(400).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 获取实例日志文件列表
        router.get('/instances/:name/logs', async (req, res) => {
            try {
                const logs = await this.manager.getInstanceLogs(req.params.name);
                res.json({
                    success: true,
                    data: logs,
                    total: logs.length
                });
            } catch (error) {
                res.status(500).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 读取实例日志内容
        router.get('/instances/:name/logs/content', async (req, res) => {
            try {
                const { fileName, lines } = req.query;
                const logData = await this.manager.readInstanceLog(
                    req.params.name,
                    fileName || null,
                    parseInt(lines) || 100
                );
                res.json({
                    success: true,
                    data: logData
                });
            } catch (error) {
                res.status(500).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 清理旧日志
        router.post('/instances/:name/logs/clean', async (req, res) => {
            try {
                const { keepDays } = req.body;
                const result = await this.manager.cleanOldLogs(
                    req.params.name,
                    keepDays || 7
                );
                res.json({
                    success: true,
                    data: result,
                    message: `已删除 ${result.deletedCount} 个旧日志文件`
                });
            } catch (error) {
                res.status(500).json({
                    success: false,
                    error: error.message
                });
            }
        });

        // 健康检查
        router.get('/health', (req, res) => {
            res.json({
                success: true,
                message: 'Instance Manager API 运行正常',
                timestamp: new Date().toISOString(),
                instances: this.manager.getAllInstances().length
            });
        });

        // API信息
        router.get('/info', (req, res) => {
            res.json({
                success: true,
                data: {
                    name: 'Node-RED Instance Manager API',
                    version: '1.0.0',
                    endpoints: {
                        'GET /api/instances': '获取所有实例',
                        'POST /api/instances': '创建实例',
                        'GET /api/instances/:name': '获取单个实例',
                        'PUT /api/instances/:name': '更新实例',
                        'DELETE /api/instances/:name': '删除实例',
                        'POST /api/instances/:name/start': '启动实例',
                        'POST /api/instances/:name/stop': '停止实例',
                        'POST /api/instances/:name/restart': '重启实例',
                        'GET /api/instances/:name/flows': '获取实例流程',
                        'PUT /api/instances/:name/flows': '更新实例流程',
                        'POST /api/instances/:name/save': '保存编辑器当前 flows 到 DB',
                        'POST /api/instances/:name/deploy': '部署实例流程（DB → 运行实例）',
                        'GET /api/instances/:name/logs': '获取实例日志文件列表',
                        'GET /api/instances/:name/logs/content': '读取实例日志内容(参数: fileName, lines)',
                        'POST /api/instances/:name/logs/clean': '清理旧日志文件(参数: keepDays)'
                    }
                }
            });
        });

        this.app.use('/api', router);

        // 根路径重定向到管理面板
        this.app.get('/', (req, res) => {
            res.sendFile(path.join(__dirname, '../public/index.html'));
        });
    }

    setupErrorHandling() {
        // 404处理
        this.app.use((req, res) => {
            res.status(404).json({
                success: false,
                error: '接口不存在'
            });
        });

        // 全局错误处理
        this.app.use((error, req, res, next) => {
            console.error('API Error:', error);
            res.status(500).json({
                success: false,
                error: '服务器内部错误'
            });
        });
    }

    start() {
        return new Promise((resolve) => {
            const server = this.app.listen(this.port, this.host, () => {
                resolve(server);
            });
        });
    }
}

module.exports = InstanceManagerAPI;