# GitHub 注册与公开活动查询

一个无需构建步骤的静态网页，可批量查询 GitHub 账号的创建时间和最新公开事件时间。时间统一显示为 UTC。

## 使用

在仓库目录启动任意本地静态 HTTP 服务，然后打开服务地址。例如：

```sh
python3 -m http.server 8000
```

访问 `http://localhost:8000`，每行输入一个账号、一个邮箱，或 `邮箱, 账号`。最后一种格式以账号作为查询键。空行会被忽略。

邮箱查询使用 GitHub 用户搜索生成候选，然后读取候选用户的公开资料；只有资料中的公开邮箱与输入地址完全相同才会返回账号。不会查询私有邮箱。没有公开匹配时会明确显示未找到。GitHub 未登录公共 API 有速率限制，限制或其他 API 错误会显示为查询失败。

公开活动时间取 GitHub 用户公开事件 API 返回列表中的最新事件；空列表显示“未返回公开事件”，与活动接口查询失败分别处理。

## Token（可选）

页面可选填写 GitHub Token，以使用更高的 API 速率限制。Token 只留在当前标签页内存中，不写入浏览器存储或站点文件，并且仅随请求发送到 `api.github.com`；刷新页面后需重新填写。不要在共享设备上输入个人 Token。

## 部署到 GitHub Pages

仓库自带 GitHub Actions workflow。将更改推送到 `main` 分支，或在 Actions 页面手动运行 “Deploy static site to GitHub Pages”。首次部署前，在仓库 **Settings → Pages → Build and deployment** 中将 Source 设为 **GitHub Actions**。部署完成后可从 workflow 的部署环境链接打开网页。

## 测试

```sh
node --test
```
