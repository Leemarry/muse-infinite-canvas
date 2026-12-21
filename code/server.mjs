// Muse无限画布 · 零依赖静态服务器
// 用法：node server.mjs [端口，默认 5173]
// 也可以不启服务器，直接用浏览器打开 index.html（file:// 可用）。
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)));
const port = Number(process.argv[2]) || 5173;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';
    // 防目录穿越：规范化后必须仍在站点根目录内
    const filePath = normalize(join(root, pathname));
    if (filePath !== root && !filePath.startsWith(root + sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('禁止访问：路径超出站点目录');
      return;
    }
    const info = await stat(filePath).catch(() => null);
    if (!info || !info.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('找不到文件：' + pathname);
      return;
    }
    const data = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    /* 模型/库文件长期缓存，二次打开导演台不再重复下载 733KB */
    const longCache = pathname.startsWith('/assets/') || pathname.startsWith('/vendor/');
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': longCache ? 'public, max-age=604800, immutable' : 'no-cache',
    };
    let body = data;
    if (/\bgzip\b/.test(req.headers['accept-encoding'] || '') && ['.js', '.mjs', '.css', '.html', '.json', '.glb'].includes(ext)) {
      body = gzipSync(data);
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('服务器出错：' + err.message);
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`端口 ${port} 已被占用，换一个端口试试：node server.mjs ${port + 1}`);
  } else {
    console.error('启动失败：' + err.message);
  }
  process.exit(1);
});

server.listen(port, () => {
  console.log('Muse无限画布已启动（零依赖静态服务器）');
  console.log(`本机访问：http://localhost:${port}/`);
  console.log('手机访问：把 localhost 换成这台电脑的局域网 IP，端口相同。');
  console.log('按 Ctrl+C 停止。也可以不启服务器，直接打开 index.html。');
});
