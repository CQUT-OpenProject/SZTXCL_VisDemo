软件工程数字图像处理（王华秋）实验4

要求：
用微信小程序或者App程序实现图像处理的一个示例，比如：图像分割、图像识别、图像匹配等等。要能方便下载和正常运行。

# 图像工坊 (ImageWorkshop)

基于 **React + TypeScript + MDUI (Material Design 3) + Tauri v2** 构建的跨平台轻量图像编辑器（支持 Web / Windows / Android）。

## 功能特性
- **图像处理示例（纯前端 Canvas 实时算法）**：主体分割（支持透明背景 PNG）、Sobel 边缘检测、显著目标识别、关键角点特征匹配
- **快速打码**：框选打码、涂抹打码、高斯模糊、一键智能打码
- **快速批注**：矩形框、指向箭头、颜色与线宽调节、橡皮擦与图层管理
- **简易钢笔**：圆珠钢笔、荧光笔、虚线笔平滑手绘曲线
- **响应式 MDUI 界面**：宽屏桌面端三栏布局 + 窄屏移动端底部导航栏 + 右上角动态 UI 主题色与深色模式切换

## GitHub Actions 自动发版
推送三段式语义标签（如 `v1.0.0`）自动触发 `.github/workflows/release-publish.yml`，构建 Windows 安装包/便携版与签名 Android APK 并发布至 GitHub Release。

### Android 正式签名所需 Secrets
在 GitHub 仓库 `Settings -> Secrets and variables -> Actions` 中配置：
- `ANDROID_KEYSTORE_BASE64`：`.jks` / `.keystore` 文件的 Base64 编码
- `ANDROID_KEYSTORE_PASSWORD`：Keystore 密码
- `ANDROID_KEY_ALIAS`：Key Alias
- `ANDROID_KEY_PASSWORD`：Key 密码
