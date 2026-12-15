import { statfs } from "node:fs/promises";
import { homedir } from "node:os";
import { Action } from "mirabox-plugin-sdk/node";

// Only query the current user's volume. The PI can choose units, never a path.
export class DiskAction extends Action {
    async freeSpace(): Promise<string> {
        const [stats, unit] = await Promise.all([
            statfs(homedir()),
            this.getPropertyInspectorProxy<{ readUnit(): string }>(2_000).readUnit(),
        ]);
        if (unit !== "MiB" && unit !== "GiB") throw new Error("Unsupported display unit");
        const bytes = stats.bavail * stats.bsize;
        return `${(bytes / (unit === "GiB" ? 2 ** 30 : 2 ** 20)).toFixed(1)} ${unit}`;
    }
}
