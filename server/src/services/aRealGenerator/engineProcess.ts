// Runs one engine program: follows its output and stops it when asked.
import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import type { EngineCommand } from "./engineCommands.js";

const tailLength = 6;
const running = new Set<ChildProcess>();
let watchingExit = false;

export function abortError(): Error {
  const error = new Error("Generation was stopped.");
  error.name = "AbortError";
  return error;
}

/** An engine left behind would go on filling the graphics card. */
function stopEnginesOnExit(): void {
  if (watchingExit) {
    return;
  }
  watchingExit = true;
  process.once("exit", () => running.forEach(child => child.kill("SIGKILL")));
}

function environmentWith(libraries: string[]): NodeJS.ProcessEnv {
  const wanted = process.platform === "win32" ? "PATH" : "LD_LIBRARY_PATH";
  // Windows calls it "Path", and a copy of the environment is case-sensitive.
  const key = Object.keys(process.env).find(name => name.toUpperCase() === wanted) ?? wanted;
  return { ...process.env, [key]: [...libraries, process.env[key]].filter(Boolean).join(path.delimiter) };
}

function tellsOutOfMemory(line: string): boolean {
  // Memory for faster copying ("pinned") may run short without harm.
  return !/pinned/i.test(line) && /out of memory|failed to allocate|cudamalloc failed/i.test(line);
}

export function runEngine(command: EngineCommand, options: {
  cwd: string;
  signal?: AbortSignal;
  onLine?: (line: string) => void;
}): Promise<void> {
  const { cwd, signal, onLine } = options;
  if (signal?.aborted) {
    return Promise.reject(abortError());
  }
  stopEnginesOnExit();
  return new Promise((resolve, reject) => {
    const child = spawn(command.program, command.args, {
      cwd,
      env: environmentWith(command.libraries),
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true
    });
    running.add(child);
    const tail: string[] = [];
    let outOfMemory = false;
    const stop = (): void => void child.kill("SIGKILL");
    signal?.addEventListener("abort", stop, { once: true });

    for (const pipe of [child.stdout, child.stderr]) {
      let waiting = "";
      const take = (line: string): void => {
        const text = line.trim();
        if (!text) {
          return;
        }
        outOfMemory ||= tellsOutOfMemory(text);
        tail.push(text);
        tail.splice(0, tail.length - tailLength);
        onLine?.(text);
      };
      pipe.setEncoding("utf8");
      pipe.on("data", (chunk: string) => {
        // Progress bars redraw their line with a carriage return, so that ends a line too.
        const lines = (waiting + chunk).split(/[\r\n]/);
        waiting = lines.pop() ?? "";
        lines.forEach(take);
      });
      pipe.on("end", () => take(waiting));
    }

    const finish = (error?: Error): void => {
      running.delete(child);
      signal?.removeEventListener("abort", stop);
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    };
    child.once("error", error => finish(new Error(`${command.what} could not start: ${error.message}`)));
    child.once("close", code => {
      if (signal?.aborted) {
        finish(abortError());
      } else if (code === 0) {
        finish();
      } else if (outOfMemory) {
        finish(new Error(`${command.what} ran out of graphics memory. Close other programs that use the graphics card${command.lighter ? `, or ${command.lighter}` : ""}.`));
      } else {
        finish(new Error(`${command.what} failed (code ${code}).\n${tail.join("\n")}`));
      }
    });
  });
}
