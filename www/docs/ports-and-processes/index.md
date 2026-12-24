# DX Server 3.1.2: Ports and processes

When the port is free, DX Server stops nothing. When it is busy:

| | By default | With `--kill` | With `--no-kill` |
| :--- | :--- | :--- | :--- |
| `--dev` | Stops the previous `--dev` server of the same project, and its watch command. Otherwise it exits with code `1` and prints the process id. | Stops the process that listens on the port | Exits with code `1` |
| `--prod` | Exits with code `1` | Stops the process that listens on the port | Exits with code `1` |

> ⚠️ **Warning:** `--kill` stops whatever listens there: a database, a Docker container. It only stops that process, on that port and on an address that conflicts with yours.

`localhost` can be `127.0.0.1` or `::1`, so a process that listens on any of them, or on every interface, counts as using the port. Windows and macOS would let two servers share it, and your browser could reach the wrong one.

The process is found with `lsof` or `ss` on Linux and macOS, and with `netstat` on Windows. It is stopped with `SIGTERM` and then `SIGKILL`, or with `taskkill /F` on Windows.
