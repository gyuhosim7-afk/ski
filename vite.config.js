import { defineConfig } from 'vite';

// `npm run build:single`: 모델까지 전부 담은 html 한 개를 만든다 (서버 없이 열기/공유용)
const inlineScript = {
  name: 'inline-script',
  enforce: 'post',
  generateBundle(_, bundle) {
    const html = bundle['index.html'];
    for (const [name, chunk] of Object.entries(bundle)) {
      if (chunk.type !== 'chunk') continue;
      const code = chunk.code.replace(/<\/script/g, '<\\/script');
      html.source = html.source
        .replace(/<script type="module"[^>]*src=[^>]*><\/script>/, '')
        .replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
      delete bundle[name];
    }
  },
};

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [inlineScript] : [],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist',
    assetsInlineLimit: mode === 'single' ? Infinity : 0,
    chunkSizeWarningLimit: 1500,
  },
}));
