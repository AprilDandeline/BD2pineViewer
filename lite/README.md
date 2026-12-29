# BD2pineViewer Lite 1.5.1

Windows x64 本地 Mod 管理器与 Spine 4.1 / 4.2 预览器。普通使用请解压完整 Lite 包并打开 BD2pineViewer.exe，操作说明见 [使用说明.md](使用说明.md)。

## 快速上手

1. 将完整的 `BD2pineViewer-1.5.1-Lite.zip` 解压到独立的可写目录，运行 `BD2pineViewer.exe`。需要支持 WebGL 的浏览器，推荐 Chrome 或 Edge。
2. 点右上角齿轮选择 Mod 根目录，按服装或分类浏览。点击 Mod 名称进入预览，选择两个版本后点「开始分屏」，也可以按 Ctrl + Enter。
3. 在 EXE 旁替换 `BD2 Characters - Characters.csv` 后按 F5 即可刷新对照表。升级前请备份自行改过的 CSV 和 `Data` 文件夹。

完整发行包提供 206 张服装头像和 189 张封面，其中包括奥利维耶「魔法冬日」、卢班希亚「逾矩圣诞」的头像。图片均为外置 WebP，不包含私人配置、Mod 文件和游戏本体。

## 开发与构建

从源码压缩包解压到新目录，在 Windows x64 和带标准库的 Python 3.13 环境运行。运行源码无需 PyInstaller。构建测试环境为 Python 3.13.1 与 PyInstaller 6.16.0。

```powershell
python main.py
```

开发时如需隔离设置，先把环境变量 BD2_LITE_DATA 指向独立的可写文件夹。服务仅监听回环地址，使用随机端口和临时路径。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-build.txt
.\.venv\Scripts\python.exe -m unittest -v test_library test_external test_desktop
.\.venv\Scripts\python.exe build.py
```

构建会运行测试、验证 HTML 本地引用和 CSV、检查 PyInstaller 内嵌文件、解压发行包并启动其中的 EXE，用一次性测试表验证 F5 对应的刷新接口。安装 Node.js 时还会检查 JavaScript 语法。完成后 dist 下有 Lite、Source 两个 ZIP 及对应的 SHA-256 文件。命令不会安装 Mod、替换用户设置或上传文件。

## 文件布局

| 路径 | 内容 |
| --- | --- |
| main.py、desktop.py、picker.py | 回环服务、Windows 窗口管理、系统文件选择器 |
| library_lite.py、indexer.py | 标记管理、分类、资源验证、增量查重 |
| characters.py、BD2 Characters - Characters.csv | 可替换的角色和服装对照表，CSV 和程序同级 |
| Catalog/metadata.json | 本地中文名、别名、元素与约会编号的补充资料 |
| Catalog/portraits、Catalog/heads | 可选封面和头像，无图时使用文字占位 |
| web/ | 管理器、浏览器适配、原 Viewer 运行库及预览界面 |
| web/viewer/dating/catalog.js | 约会互动规则，与外置角色 CSV 分开 |
| test_*.py、verify_release.py | 单元测试与打包后验证 |

## 从仓库构建

在含 `build.py` 的目录执行上述命令。源码不依赖旧版 Viewer、Studio、游戏安装目录或个人缓存。仓库中的精简源码不含可选图鉴图片。如需带图构建，将完整发行包中的 `Catalog/heads` 和 `Catalog/portraits` 复制到同名目录后再运行构建。第三方项目及素材说明见 [NOTICE.md](NOTICE.md)。
