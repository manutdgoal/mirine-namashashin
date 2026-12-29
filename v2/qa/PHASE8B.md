# Phase 8B · 发布前检查

2026-12-29 · 继续使用 /mirine-namashashin/v2/，保留根目录旧版。

## 已核对的范围

- 线上只读检查覆盖 Pages 入口、压缩目录、更新源结构、认证设置、成员和一张公开原图的 SHA-256，以及匿名访问 profiles、favorites、owned_photos、submissions、user_roles、moderation_logs 时无可见行。认证设置允许邮箱注册并要求确认。以上不能替代已登录会员之间的生产权限测试。
- 本地执行 bash qa/check.sh。使用上一轮的隔离 PostgreSQL 迁移、权限与快照恢复测试。新增本地 WebP 样图归档、复制恢复及损坏检测。数据库恢复使用临时库，归档校验用占位文件模拟数据库文件，两者分开验证。
- 390 × 844 Chromium 模拟目录首次 503，第二个分包挂起后连续两次 503。验证首批可见、成功分包仅请求一次、手动恢复后没有占位缩略图。未测真机网速。
- 自动重试仅用于静态目录和缩略图。失败后等待 450 毫秒，最多再试一次。离线及多数客户端错误直接返回。登录、投稿、审核和写入没有自动重放。

## 巡检和故障处理

ops/health.py 仅使用公开发布密钥。定时任务模板为 ops/mirine-health.yml，运行状态以主分支 Actions 的 Mirine V2 health 为准。检查失败时查看失败项和状态码，脚本不打印业务行。更新源只查结构，不判断是否有最新发售。服务恢复后重新运行。若仅新版入口异常，可恢复主分支 a2e1f42 的 v2/index.html 并保留旧资源，再核对入口脚本。无需回滚数据库或改动旧版。

## 私有备份操作说明

当前未接入生产备份主机。仅在私有加密磁盘上执行，勿将输出、凭据或 .partial 目录上传仓库。Python 3.11+，psql、pg_dump、pg_restore 与服务端版本兼容。由私有主机提供指向本项目的 PGSERVICE、数据库凭据及 MIRINE_STORAGE_KEY。备份角色须能读取完整 public 和 storage.objects 清单。先核对项目、可见行数和对象数，避免不完整的受限视图。不要在网页、聊天或公开 CI 中配置私钥。

1. 低峰时运行 python3 ops/backup.py backup /private/mirine，数据库仅导出 public，包含个人数据。图片覆盖 mirine-v1、mirine-pilot、mirine-community，包括待审对象。期间对象清单变化会停止并保留 .partial。数据库和文件不是跨服务原子快照。
2. 在另一块加密磁盘复制完成目录，再运行 python3 ops/backup.py verify /private/mirine/时间戳。校验只能证明文件与生成的清单一致。首次完整备份及恢复成功后再安排周期和保留策略。
3. 恢复演练必须使用独立测试项目。需先另行保障 Auth 用户及原 UUID、角色、存储桶设置和访问策略。public.dump 不含 Auth、Storage 策略、SMTP、密钥及浏览器本地数据。先审阅 pg_restore --list，再在隔离目标恢复，按 manifest.json 的 objects 数组下标与桶名、对象名上传对应文件，抽查原图、私有投稿、收藏归属和审核日志。禁止直接覆盖生产项目。

## 主站切换条件

待完成私有环境全量备份及恢复、真实邮箱注册与找回密码、双账号跨设备同步和真机访问验收。尚未切换主站。
