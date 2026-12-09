import PropertyPage from "./front.vue";
import { Property } from "mirabox-plugin-sdk/property";
Property.startProperty(PropertyPage);

// 启用 Web 后端时取消注释，并把 action1 改成你的 action 文件名：
// import "./backend/action1.js";
// import { Plugin } from "mirabox-plugin-sdk/web";
// Plugin.startPlugin();
