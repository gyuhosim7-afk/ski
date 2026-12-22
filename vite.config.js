import { defineConfig } from 'vite';

// `--mode single` / `--mode viewer`: 모델까지 전부 담은 html 한 개를 만든다 (서버 없이 열기/공유용)
const inlineScript = {
  name: 'inline-script',
  enforce: 'post',
  generateBundle(_, bundle) {
    const html = Object.values(bundle).find((f) => f.fileName.endsWith('.html'));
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

const PAGES = {
  single: { input: 'index.html', outDir: 'dist-single' },
  viewer: { input: 'viewer.html', outDir: 'dist-viewer' },
};

export default defineConfig(({ mode }) => {
  const page = PAGES[mode];
  return {
    base: './',
    plugins: page ? [inlineScript] : [],
    build: {
      target: 'es2022',
      outDir: page ? page.outDir : 'dist',
      rollupOptions: { input: page ? page.input : 'index.html' },
      assetsInlineLimit: page ? Infinity : 0,
      chunkSizeWarningLimit: 1500,
    },
  };
});
