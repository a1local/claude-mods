# render-progress

A progress bar above the prompt in Claude Code (the desktop app and the terminal) for renders that take minutes or hours. One line per render:

```
✕  render  The Longest Night On Mars  ━━━━━─────  54%  ETA:21:58  7.4k/13.5k  2/10c
```

- **Title**, coloured by channel, so different projects are easy to tell apart.
- **Bar** and its percent. While a render is bundling or uploading, the stage is written there instead.
- **ETA** is worked out from the speed over the last 5 minutes, so it follows a render through its fast and slow sections instead of averaging the whole run.
- **Finish time** in your time zone (`ETA:21:58`). When a render is over, `done 3:31:00` in green or `FAILED` in red.
- **Frames** done out of the total.
- **Cores**: CPU cores the render's processes are using now, out of the computer's total.

It shows every render on the computer, whichever session or terminal started it. Renders that describe themselves (below) get a percentage and a finish time. Any other `remotion render` or `blender -b` run, or `ffmpeg` run over a minute long (say, frames being made into a film), it spots on its own, with no percentage, since that progress only goes to whoever started it: `Ep02 → picture-v1.mp4  [--rendering--]  running 16:03  3/10c`. So does any other job that has kept 3 or more cores busy for over a minute, such as a Python script drawing frames on every core, named by its project and script (`space-is-huge: proof/motion.py`). Desktop apps, system services and Windows programs are never counted. Turn that off with the **Spot other renders** setting. With nothing rendering, nothing is drawn. A finished render shows when it finished (`done 18:27`) and leaves after 30 minutes; a failed one stays for 2 hours. The band stays one line high: with several renders, **‹ 2/3 ›** at its start, after the **✕**, flicks between them. With [publish-schedule](../../youtube/publish-schedule/) installed too, the two share that one line, most urgent first (a failed render or an overdue upload, then renders running, uploads due soon, renders done), and ‹ › runs across both. The **✕** closes the item in view. `/renders` brings closed rows back and lists every render in the chat:

```
╭──────────────────────────────────────────────────────────────────────╮
│ Renders                                                              │
│ The Longest Night On Mars  ━━━━━─────  54%  ETA:21:58  7.4k/13.5k    │
│ Ocean Giants               ━━━━━━━━━━ 100%  done 18:27               │
│ 1 rendering · 1 done · closed rows shown again above the prompt      │
╰──────────────────────────────────────────────────────────────────────╯
```

It looks and behaves like the other mods in this repo (see [STYLE.md](../../STYLE/STYLE.md)). A render whose logs stop for 15 minutes turns red as `stalled`.

When a render finishes, fails or stalls, it raises a toast in Claude Code and a native notification once per change. The notification goes through your Claude Code notification setting, so it can reach your phone. Turn this off with the mod's **Alerts** setting.

## Install

At the prompt of a Claude Code session in a terminal:

```
/plugin install render-progress --marketplace a1local/claude-mods
```

Answer `y` to add the marketplace, then pick a scope. From a shell:

```bash
claude plugin install render-progress --marketplace a1local/claude-mods
```

## How renders show up

Each render describes itself in one small file of `key=value` lines in `~/.render-progress/` (change the folder with the mod's **Registry folder** setting). Name the file anything without a dot, such as `<project>-<pid>`. The mod reads the folder every 3 seconds. Lines every kind uses:

| Line | Meaning |
| --- | --- |
| `kind=` | `remotion`, `lambda` or `command` (below) |
| `title=` | What the row is called |
| `channel=` | Optional. Rows of the same channel share a colour |
| `color=` | Optional. The title's colour: a theme key (`success`, `suggestion`, `claude`, `warning`, ...), a colour name or hex |
| `pid=` | Optional. The render's process ID, for the cores column; its child processes are counted too |
| `start=` | Unix time the render started, in seconds |

### `kind=remotion`: a `remotion render` work folder

| Line | Meaning |
| --- | --- |
| `work=` | Folder holding `status` and one `partN.log` per `remotion render` (logged without `--log=error`, so it prints `Rendered N/M`) |
| `frames=` | Frames in the whole film |

`status` lines the mod reads: `partN ok`, `audio ok`, `DONE <file>`, and anything with `FAILED`. A render script can write the file like this once it knows the frame count:

```bash
mkdir -p ~/.render-progress
printf 'kind=remotion\ntitle=%s\nchannel=%s\nwork=%s\nframes=%s\nstart=%s\npid=%s\n' \
  "$TITLE" "$CHANNEL" "$WORK" "$FRAMES" "$(date +%s)" "$$" > ~/.render-progress/"$NAME-$$"
```

### `kind=lambda`: a Remotion Lambda render

`work=` is a folder with `status` (`site <url>`, `video ok`, `DONE <file>`, `FAILED`) and the CLI's `lambda.log`. It shows the stage (bundling, uploading, rendering, joining), not a frame count.

### `kind=command`: anything else, such as Blender

| Line | Meaning |
| --- | --- |
| `cmd=` | A command (run with `sh -c`) that prints one line of JSON: `{"total": n, "done": n, "running": true, "started": unixSeconds, "finished": unixSeconds, "pids": [n]}`. `started`, `finished` and `pids` are optional |
| `cwd=` | Folder to run it in |

It runs at most every 15 seconds. The row shows while `running` is true, and the finish time comes from how fast `done` rose over the last 10 minutes. Once `done` reaches `total` the row turns green as `done` (with an alert) and leaves 30 minutes after `finished`, or after it was first seen complete if the command gives no `finished`. A Blender example that counts saved frames:

```
kind=command
title=My Blender Film
cwd=/path/to/project
cmd=echo "{\"total\": 14400, \"done\": $(ls render/frames | wc -l), \"running\": $(pgrep -f 'blender -b' >/dev/null && echo true || echo false)}"
```

## Developing

`claude plugin test render-progress` runs the tests, and `claude plugin validate render-progress` checks the mod. Claude Code's function hooks are in early access, so the API may change between releases.

## License

MIT. See [LICENSE](LICENSE).
