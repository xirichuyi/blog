-- 自建项目列表：原来写死在前端 projects.json，改为可在前台登录后直接编辑。
-- url 以 / 开头表示站内页面，否则为外部链接；tags 为 JSON 字符串数组。
CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_projects_sort ON projects(sort_order, id);

INSERT INTO projects (name, description, url, tags, sort_order) VALUES
    ('GitBook 转 EPUB', '输入 GitBook 或 bookdown 地址，生成适合离线阅读的 EPUB 电子书。', '/tools/gitbook2epub', '["工具", "在线"]', 10),
    ('邮件阅读器 · IMAP', '读取常见 IMAP 邮箱的最近邮件，凭据只在本次使用中有效，不会保存。', '/tools/mailbox', '["工具", "在线"]', 20),
    ('2FA 密钥与验证码', '从二维码提取 2FA 密钥，或输入密钥生成 TOTP 动态验证码；全部在浏览器本地处理。', '/tools/2fa', '["工具", "在线"]', 30),
    ('量化收益 · Barter', '查看自托管 BTC 做市程序的只读收益曲线和表现快照。', '/tools/quant', '["量化", "实时"]', 40),
    ('见微 · 微信账单分析', '导入微信 Excel 账单，查看收支统计与消费报告，账单数据在浏览器本地处理。', 'https://bill.chuyi.uk/', '["工具", "在线"]', 50),
    ('代理节点', '面向授权设备的代理节点与连接状态页面。', 'https://zhoumaosen.top/proxy', '["代理"]', 60),
    ('Jamie-Node · 订阅管理', '管理订阅与兑换卡密。', 'https://sub.chuyi.uk/', '["服务", "在线"]', 70),
    ('USDTPay · 支付网关', '非托管多链 USDT 支付网关，支持钱包直结算、签名回调和 REST API。', 'https://pay.chuyi.uk/', '["工具", "在线"]', 80),
    ('Sub2API · AI 网关', '统一路由和管理多个 AI 服务商的请求。', 'https://sub2api.chuyi.uk', '["工具", "AI"]', 90),
    ('商城', '浏览和购买站点提供的商品与服务。', 'https://shop.chuyi.uk/', '["服务", "在线"]', 100),
    ('Chrome', '通过网页访问自建的 Chrome 浏览器环境。', 'https://chrome-1.chuyi.uk/vnc.html?autoconnect=1&resize=scale', '["工具", "在线"]', 110),
    ('OCI Pilot · 甲骨文云控制面板', '集中管理多个甲骨文云账号，查看实例状态和免费额度用量。', 'https://oci.chuyi.uk/', '["云服务", "运维"]', 120);
