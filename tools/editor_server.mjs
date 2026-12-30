#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// 本地声明式场景编辑器。仅监听本机，不读取客户端资源。
import http from 'node:http';
import {compileScene} from './lib/scene_compiler.mjs';
import {evaluateScenes} from './scene_eval.mjs';
import {retryScenes} from './scene_retry.mjs';
import {repairScene} from './scene_repair.mjs';

export function renderEditor() {
    return `<!doctype html><meta charset="utf-8"><title>Mahjong Scene Editor</title>
<style>body{font:14px system-ui;margin:24px;max-width:1100px}textarea{width:100%;height:420px;font:13px monospace}button{margin:8px 8px 8px 0;padding:8px 14px}pre{background:#f4f4f4;padding:12px;white-space:pre-wrap}</style>
<h1>声明式牌谱场景编辑器</h1><textarea id="scene">{"version":1,"actions":[{"op":"exhaustive"}]}</textarea><br>
<button onclick="run('/api/compile')">编译并回读</button><button onclick="run('/api/repair')">自动修复并重试</button><pre id="out"></pre>
<script>async function run(url){let out=document.querySelector('#out');try{let scene=JSON.parse(document.querySelector('#scene').value);let r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(scene)});out.textContent=JSON.stringify(await r.json(),null,2)}catch(e){out.textContent=String(e)}}</script>`;
}

async function body(request) {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function createEditorServer({port = 0, host = '127.0.0.1'} = {}) {
    const server = http.createServer(async (request, response) => {
        try {
            if (request.method === 'GET' && request.url === '/') {
                response.writeHead(200, {'content-type': 'text/html; charset=utf-8'});
                response.end(renderEditor());
                return;
            }
            if (request.method === 'POST' && ['/api/compile', '/api/repair'].includes(request.url)) {
                const scene = await body(request);
                const result = request.url === '/api/repair' ? repairScene(scene) : compileScene(scene);
                response.writeHead(200, {'content-type': 'application/json; charset=utf-8'});
                response.end(JSON.stringify({ok: true, result}));
                return;
            }
            response.writeHead(404); response.end('not found');
        } catch (error) {
            response.writeHead(400, {'content-type': 'application/json; charset=utf-8'});
            response.end(JSON.stringify({ok: false, error: error.toJSON?.() ?? {message: error.message}}));
        }
    });
    return {server, listen: () => new Promise(resolve => server.listen(port, host, () => resolve(server.address())))};
}

if (import.meta.url === `file://${process.argv[1]}`) {
    const {listen} = createEditorServer({port: Number(process.env.PORT ?? 4317)});
    listen().then(address => console.log(`scene editor listening on http://${address.address}:${address.port}`));
}
