import { Property } from "mirabox-plugin-sdk/property";

// Bind once in setup(). Only request a reading after the PI's willAppear.
export function connectDiskInspector(readUnit: () => "GiB" | "MiB") {
    const pi = Property.getReactiveInstance();
    const backend = pi.getPluginProxy<{ freeSpace(): Promise<string> }>(5_000);
    return {
        refresh: () => backend.freeSpace(),
        dispose: pi.exposeRpc("readUnit", readUnit),
    };
}
