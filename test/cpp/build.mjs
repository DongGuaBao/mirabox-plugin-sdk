import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { before } from "node:test";
import { fileURLToPath } from "node:url";
import { cppTarget } from "../../template/script/target.cjs";

export const skip = !["win32", "darwin"].includes(process.platform);

// Visual Studio uses a Release subdirectory, Makefiles on macOS normally do not.
// Pin both output paths so tests also work with multi-config generators on macOS.
export function cppBuild(source, directory) {
    const build = join(fileURLToPath(new URL("../../template/build/", import.meta.url)), directory);
    const output = join(build, "Release");
    before(() => {
        if (skip) return;
        const cmake = args => execFileSync("cmake", args, { stdio: "inherit" });
        cmake(["-S", fileURLToPath(source), "-B", build, ...cppTarget().cmakeArgs,
            "-DCMAKE_RUNTIME_OUTPUT_DIRECTORY_RELEASE=" + output]);
        cmake(["--build", build, "--config", "Release", "--parallel"]);
    });
    return name => join(output, name + (process.platform === "win32" ? ".exe" : ""));
}
