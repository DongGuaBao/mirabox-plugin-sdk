<!-- 通常无需修改此文件 -->
<script setup lang="ts">
    import { defineAsyncComponent, h, type Component } from "vue";
    import { Property } from "mirabox-plugin-sdk/property";

    // PI 组件文件名必须等于 Action UUID 的最后一段，例如 UUID 以 .clock 结尾 → clock.vue
    const modules = import.meta.glob<{ default: Component }>("./front/*.vue");
    const available = Object.keys(modules).map(file => file.replace("./front/", "").replace(/\.vue$/, ""));
    const actionName = Property.getCurrentActionName();
    const expected = `./front/${actionName}.vue`;

    let PropertyInspector: Component;
    if (modules[expected]) {
        PropertyInspector = defineAsyncComponent(async () => (await modules[expected]()).default);
    } else {
        console.error(
            `[PI] 找不到组件 ${expected}。PI 文件名必须等于 Action UUID 的最后一段。\n` +
            `当前 Action: ${actionName || "(空)"}\n` +
            `可用组件: ${available.join(", ") || "(无)"}`,
        );
        PropertyInspector = {
            name: "MissingPropertyInspector",
            render: () => h("div", {
                role: "alert",
                style: "padding:16px;font:13px/1.6 system-ui;color:#e6e6e6;background:#2a2a2a;border-radius:8px",
            }, [
                h("strong", "Property Inspector 组件未找到"),
                h("p", `期望文件：${expected}`),
                h("p", `当前 Action：${actionName || "(空)"}`),
                h("p", `可用组件：${available.join(", ") || "(无)"}`),
            ]),
        };
    }
</script>

<template>
    <PropertyInspector></PropertyInspector>
</template>

<style>
    * {
        margin: 0;
        padding: 0;
        box-sizing: border-box;
    }
    html,
    body {
        height: 100vh;
        width: 100vw;
        color: #e6e6e6;
        overflow: hidden;
        user-select: none;
        background-color: rgba(0, 0, 0, 0) !important;
    }
</style>

