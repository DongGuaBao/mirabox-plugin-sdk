import PropertyPage from "./front.vue";
import { Property } from "mirabox-plugin-sdk/property";
Property.startProperty(PropertyPage);

// CodePath 为 HTML 时，Vite 会额外加载 backend.ts 注册 Web 后端。
