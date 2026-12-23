# DX Server 3.1.0: Watch commands

Run a command when the files of a folder change:

```bash
npx dx-server-js --watch ./src --watch-command "node build.js"
```

The command runs in the project root, once at the start (or when the folder is created) and then after each change, when `--watch-command-timeout` milliseconds (5 seconds by default) pass without more changes. Its output is printed in your terminal, and its exit code when it fails.

*   **Quotes** group an argument: `"node build.js --name 'a b'"`. Inside double quotes, `\"` is a quote.
*   **`--shell`** runs the command in a shell. You need it for pipes, for commands of the shell and, on Windows, for `npm`, `npx` and other `.cmd` scripts.
*   **`--watch-depth`** limits how many levels of folders are watched, and **`--watch-ignore`** excludes paths. `node_modules`, dot files and dot folders are excluded by default.

The watcher runs in `--dev` and in `--built --ingest`. With `--prod` these options print a warning and are ignored.

## How the previous run is stopped

If the command is still running when it has to start again, DX Server stops it first:

*   **Linux and macOS:** `SIGTERM` to its group of processes and, after a second, `SIGKILL` if any remains. A process that left the group is not stopped.
*   **Windows:** `taskkill /T /F` to the process and its children. If the main process had already ended, its children are not searched.

If they cannot be stopped in time, a warning is printed and the next run starts anyway.
