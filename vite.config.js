import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import fs from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { serverAuthAndProgressPlugin } from './server/viteAuthPlugin.js';

/**
 * serverSideAiProxy — keeps the AI API key strictly on the server side.
 * Browser calls POST /api/ai/chat without any API key or provider details.
 */
function serverSideAiProxy(env) {
  const mount = (server) => {
    server.middlewares.use('/api/ai/chat', async (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: { message: 'Method not allowed' } }));
        return;
      }

      const apiKey = env.NVIDIA_API_KEY || process.env.NVIDIA_API_KEY || '';
      const baseUrl = (env.AI_BASE_URL || process.env.AI_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
      const model = env.AI_MODEL || process.env.AI_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b';

      if (!apiKey) {
        res.statusCode = 503;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: { message: 'AI service is not configured yet.' } }));
        return;
      }

      try {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const raw = Buffer.concat(chunks).toString('utf8');
        const payload = JSON.parse(raw || '{}');

        const upstreamBody = {
          model,
          messages: Array.isArray(payload.messages) ? payload.messages : [],
          temperature: typeof payload.temperature === 'number' ? payload.temperature : 0.6,
          top_p: typeof payload.top_p === 'number' ? payload.top_p : 0.95,
          max_tokens: typeof payload.max_tokens === 'number' ? payload.max_tokens : 1024,
          parallel_tool_calls: true,
          stream: false
        };

        if (Array.isArray(payload.tools) && payload.tools.length > 0) {
          upstreamBody.tools = payload.tools;
          upstreamBody.tool_choice = payload.tool_choice || 'auto';
        }
        if (model.includes('nemotron')) {
          upstreamBody.chat_template_kwargs = { enable_thinking: false };
        }

        const upstream = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify(upstreamBody)
        });

        const text = await upstream.text();
        res.statusCode = upstream.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(text);
      } catch {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: { message: 'AI service request failed.' } }));
      }
    });
  };

  return {
    name: 'server-side-ai-proxy',
    configureServer: mount,
    configurePreviewServer: mount
  };
}

/**
 * copyStaticDirs — copies vanilla JS workspace assets into dist/ at build time.
 * This keeps the workspace JS, CSS, vendor, and fonts available at their
 * expected paths (/js/, /css/, /vendor/, /fonts/) so the React WorkspaceApp
 * shell can load them via dynamic <script> injection.
 */
function copyStaticDirs() {
  return {
    name: 'copy-static-dirs',
    closeBundle() {
      const rootDir = fileURLToPath(new URL('.', import.meta.url));
      const distDir = resolve(rootDir, 'dist');

      const copyDir = (src, dest) => {
        if (!fs.existsSync(src)) return;
        fs.mkdirSync(dest, { recursive: true });
        for (const item of fs.readdirSync(src)) {
          const sPath = resolve(src, item);
          const dPath = resolve(dest, item);
          if (fs.statSync(sPath).isDirectory()) {
            copyDir(sPath, dPath);
          } else {
            fs.copyFileSync(sPath, dPath);
          }
        }
      };

      // Workspace JS modules
      copyDir(resolve(rootDir, 'js'), resolve(distDir, 'js'));
      // Workspace CSS (fonts, styles, accessibility, animations)
      copyDir(resolve(rootDir, 'css'), resolve(distDir, 'css'));
      // Vendored parsers (pdf.js, mammoth)
      copyDir(resolve(rootDir, 'vendor'), resolve(distDir, 'vendor'));

      // Service worker (must be at root scope)
      const swSrc = resolve(rootDir, 'sw.js');
      if (fs.existsSync(swSrc)) {
        fs.copyFileSync(swSrc, resolve(distDir, 'sw.js'));
      }

      // Keep app.html in dist for the E2E test that navigates to /app.html
      // (The test will be updated to use /app, but we keep it for safety)
      const appHtmlSrc = resolve(rootDir, 'app.html');
      if (fs.existsSync(appHtmlSrc)) {
        fs.copyFileSync(appHtmlSrc, resolve(distDir, 'app.html'));
      }
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
  // Use '/' (absolute) so React Router and all asset paths resolve correctly
  base: '/',
  plugins: [react(), copyStaticDirs(), serverSideAiProxy(env), serverAuthAndProgressPlugin(env)],
  server: {
    port: 5173,
    strictPort: false,
    // SPA fallback: serve index.html for all unknown paths so React Router works
    historyApiFallback: true,
    headers: {
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()'
    }
  },
  preview: {
    port: 4173,
    headers: {
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()'
    }
  },
  build: {
    rollupOptions: {
      input: {
        // Single entry point — the React SPA handles all routes
        landing: resolve(fileURLToPath(new URL('.', import.meta.url)), 'index.html')
      }
    }
  }
  };
});
