<!--
  PI 片段：类型化 settings + willAppear 初始化 + 手动保存。
  完整可运行版本见 templates/base/src/web/front/action1.vue。
-->
<script setup lang="ts">
    import { Property } from "mirabox-plugin-sdk/property";
    import { MiPanel, MiSection, MiColorInput, MiButton } from "mirabox-plugin-sdk/ui";
    import type { MySettings } from "../../share/my-action";

    const property = Property.getReactiveInstance<MySettings>();

    // PI 的初始化放 willAppear：此时 socket 已连上、settings 已到
    property.willAppear = data => {
        const settings = data.payload.settings as MySettings;
        console.log("当前设置", settings);
    };

    // 外部 store / 需要校验时切手动保存；默认 auto
    property.setSettingsSaveMode("manual");

    function submit() {
        property.saveSettings();          // 保存当前 property.settings
        // property.saveSettings({ ...property.settings }); // 也可以显式传快照
    }
</script>

<template>
    <MiPanel>
        <MiSection title="颜色">
            <MiColorInput v-model="property.settings.color" />
            <MiButton @click="submit">保存</MiButton>
        </MiSection>
    </MiPanel>
</template>
