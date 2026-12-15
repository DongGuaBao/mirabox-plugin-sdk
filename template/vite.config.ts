import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
export default defineConfig({
    root: "./src/web",
    publicDir: "../../public",
    build: {
        emptyOutDir: true,
        outDir: "../../build/vite_build",
        // sourcemap: "inline",
        // minify: false,
    },
    plugins: [
        vue(),
        {
            name: "mirabox-web-backend",
            transformIndexHtml: {
                order: "pre",
                handler(html) {
                    if (process.env.MIRABOX_BUILD_BACKEND !== "web") return html;
                    return [{ tag: "script", attrs: { type: "module", src: "./backend.ts" }, injectTo: "body" }];
                },
            },
        },
        viteSingleFile(),
    ],
});
