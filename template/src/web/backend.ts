import { Plugin } from "mirabox-plugin-sdk/web";

// 在宿主调用连接函数前同步注册所有 Web Action。
import.meta.glob("./backend/*.{ts,js}", { eager: true });
Plugin.startPlugin();
