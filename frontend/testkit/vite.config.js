// Compila a página dos testes unitários num pacote só (scripts/unit-dom.sh). Pelo servidor de desenvolvimento, cada
// recarga baixava dezenas de módulos e o Chromium acabava em ERR_INSUFFICIENT_RESOURCES.
import {fileURLToPath} from 'node:url';
import {defineConfig} from 'vite';
import tailwindcss from '@tailwindcss/vite';

const root = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
    root,
    plugins: [tailwindcss()],
    build: {minify: false, rollupOptions: {input: root + 'testkit/unit.html'}},
});
