-- 项目页的「常用网址」：原来写死在前端 common-links.ts，与自建项目同表存放，
-- 以 section 区分（project：自建项目；link：常用网址），可在前台登录后直接编辑。
-- 原来的分类（工作台、开发、服务、网络工具）作为标签保留。
ALTER TABLE projects ADD COLUMN section TEXT NOT NULL DEFAULT 'project';

DROP INDEX IF EXISTS idx_projects_sort;
CREATE INDEX IF NOT EXISTS idx_projects_sort ON projects(section, sort_order, id);

INSERT INTO projects (name, description, url, tags, section, sort_order) VALUES
    ('Cloudflare', '域名、DNS、Workers 与 R2 管理控制台。', 'https://dash.cloudflare.com/', '["服务"]', 'link', 10),
    ('Oracle Cloud 中国', 'Oracle Cloud 中国区账户登录入口。', 'https://www.oracle.com/cn/cloud/sign-in.html', '["服务"]', 'link', 20),
    ('Gemini', 'Google 的 AI 助手与多模态工具。', 'https://gemini.google.com/', '["工作台"]', 'link', 30),
    ('Grok', 'xAI 的对话、搜索和创作助手。', 'https://grok.com/', '["工作台"]', 'link', 40),
    ('ChatGPT', 'OpenAI 的通用 AI 助手。', 'https://chatgpt.com/', '["工作台"]', 'link', 50),
    ('Claude', 'Anthropic 的写作、分析和编程助手。', 'https://claude.ai/', '["工作台"]', 'link', 60),
    ('iLovePDF', '合并、拆分、压缩、转换和编辑 PDF 文件。', 'https://www.ilovepdf.com/', '["工作台"]', 'link', 70),
    ('iLoveIMG', '压缩、调整大小、裁剪和转换图片。', 'https://www.iloveimg.com/', '["工作台"]', 'link', 80),
    ('CloudConvert', '在线转换 PDF、图片、视频和多种文件格式。', 'https://cloudconvert.com/', '["工作台"]', 'link', 90),
    ('Speedtest', '测试当前网络的下载、上传和延迟。', 'https://www.speedtest.net/', '["网络工具"]', 'link', 100),
    ('IPPure', '查询 IP 归属、风险和纯净度信息。', 'https://ippure.com/', '["网络工具"]', 'link', 110),
    ('CleanIP', '交叉查询 IP 信誉、代理和数据中心属性。', 'https://cleanip.io/', '["网络工具"]', 'link', 120),
    ('BrowserLeaks', '检查 DNS、WebRTC 和浏览器隐私泄露。', 'https://browserleaks.com/', '["网络工具"]', 'link', 130),
    ('Z-Library', '电子书检索与阅读入口。', 'https://z-library.sk/', '["工作台"]', 'link', 140),
    ('Yandex', 'Yandex 搜索、图片和其他互联网服务。', 'https://yandex.com/', '["工作台"]', 'link', 150),
    ('DeepL 翻译', '支持文本和文档的机器翻译服务。', 'https://www.deepl.com/translator', '["工作台"]', 'link', 160),
    ('互联网档案馆', '查找公开数字资料和历史网页存档。', 'https://archive.org/', '["工作台"]', 'link', 170),
    ('TopHub', '发现热门产品、技术和互联网趋势。', 'https://tophub.today/', '["工作台"]', 'link', 180),
    ('Go 官方文档', 'Go 语言官方文档、教程和规范。', 'https://go.dev/doc/', '["开发"]', 'link', 190),
    ('Rust 官方文档', 'Rust 语言官方文档与学习手册。', 'https://doc.rust-lang.org/book/', '["开发"]', 'link', 200),
    ('Vue 官方文档', 'Vue.js 官方指南、教程和 API 文档。', 'https://vuejs.org/', '["开发"]', 'link', 210),
    ('React 官方文档', 'React 官方学习教程和 API 参考。', 'https://react.dev/', '["开发"]', 'link', 220),
    ('墨刀', '在线原型设计、流程图和团队协作工具。', 'https://modao.cc/', '["工作台"]', 'link', 230),
    ('BOCE 网站测速', '测试网站 HTTP 访问速度、响应时间和可用性。', 'https://www.boce.com/http', '["网络工具"]', 'link', 240),
    ('DNS Checker', '从多个地区检查域名 DNS 记录是否解析生效。', 'https://dnschecker.org/', '["网络工具"]', 'link', 250),
    ('草料二维码', '生成、解析和管理二维码。', 'https://cli.im/', '["工作台"]', 'link', 260),
    ('IT-Tools', '提供 JSON、时间戳、编码、哈希等常用开发工具。', 'https://it-tools.tech/', '["开发"]', 'link', 270),
    ('VirusTotal', '检测文件、网址、域名和 IP 的安全风险。', 'https://www.virustotal.com/gui/home/upload', '["网络工具"]', 'link', 280),
    ('账号泄露查询', '查询邮箱是否出现在已公开的数据泄露记录中。', 'https://haveibeenpwned.com/', '["网络工具"]', 'link', 290),
    ('Can I Use', '查询 Web 功能在各浏览器中的兼容情况。', 'https://caniuse.com/', '["开发"]', 'link', 300),
    ('Photopea', '在浏览器中编辑 PSD、图片和常见设计文件。', 'https://www.photopea.com/', '["工作台"]', 'link', 310);
