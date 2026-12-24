# DX Server 3.1.1: Files and folders

DX Server keeps its state in the `dx-server` folder of your project. Add it to `.gitignore`. You can delete it when the server is stopped, but then you have to trust a new `ca.crt`.

| File | Content |
| :--- | :--- |
| `_buildStatus.tmp` | State of the build and its error: `{"state":"error","error":"..."}`. It is replaced in one step, so it is never read half-written. |
| `_built.tmp` | State of the build as text (`compilation`, `built`, `error`), for other programs and previous versions. |
| `_error.tmp` | Line of the last build error, for other programs and previous versions. |
| `_built.tmp.stdout` | Last output of the piped build, without colors. It is the only one of the build files kept when the server stops. |
| `_browserOpen.tmp` | A tab is open: the next start does not open another one. |
| `_server-<port>.tmp` | Process id of the `--dev` server of that port. |
| `self-signed-certificates/` | Generated certificate (`cert.crt`, `cert.key`) and its authority (`ca.crt`, `ca.key`). |

`--prod` writes the build files only with `--built`, and the certificates only with `--ssl` without `--cert` and `--key`.

This folder, your middleware and the files of `--cert` and `--key` are never served, even with `--public .` or through a symbolic link.
