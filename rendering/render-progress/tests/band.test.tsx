import { expect, test } from 'claude-code/testing'

import { alertFor, busyJobs, commandRow, deckOf, detectRenders, jobName, parseEtime, parsePs, recentRate, renderCells, treeOf } from '../hooks/register'
import { bar, fit, hhmm, nameColor, short } from '../hooks/look'

const HOME = '/home/demo'
const REG = `${HOME}/.render-progress`
const WORK = '/tmp/render-demo'
const NOW = Date.UTC(2027, 0, 15, 7, 30) // ms
const START = NOW / 1000 - 3600 // started an hour ago

const files: Record<string, { text: string; mtimeMs: number }> = {
  [`${REG}/demo-123`]: {
    text: `kind=remotion\ntitle=Predators Then And Now\nchannel=Demo Channel\nwork=${WORK}\nframes=3000\nstart=${START}\npid=123\n`,
    mtimeMs: NOW,
  },
  [`${WORK}/status`]: { text: 'part1 ok\n', mtimeMs: NOW - 5000 },
  [`${WORK}/part1.log`]: { text: 'Rendered 999/1000, time remaining: 0s\n', mtimeMs: NOW - 5000 },
  [`${WORK}/part2.log`]: { text: 'Rendered 250/1000, time remaining: 9m\nRendered 500/1000, time remaining: 5m\n', mtimeMs: NOW - 1000 },
  [`${WORK}/part3.log`]: { text: 'Rendered 500/1000, time remaining: 5m\n', mtimeMs: NOW - 1000 },
}

const BAND = {
  plugin: 'render-progress',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 9 },
    view: {},
  },
} as const

const ran = (stdout: string) => ({ value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } })
const entry = (name: string) => ({ name, kind: 'file' as const, size: 1, mtimeMs: NOW, isLink: false })

// date +%z, the core count, HOME; and ps: the render script (pid 123) with a Remotion child and a Chrome
// grandchild, plus an unrelated busy process
const PS = '  123     1   0.0 1:00:00 /bin/bash render.sh\n  200   123  40.0 59:58 node /p/kit/node_modules/.bin/remotion render /tmp/b Film out.mp4\n  300   200 210.0 59:57 chrome-headless-shell\n  999     1  90.0 02:00 something else\n'
const host = (argv: readonly string[], extra?: string, ps = PS) =>
  argv[0] === 'date' ? ran('+0800\n')
    : argv[0] === 'getconf' ? ran('10\n')
    : argv[0] === 'printenv' ? ran(`${HOME}\n`)
    : argv[0] === 'ps' ? ran(ps)
    : ran(extra ?? '')

test('a Remotion render half done shows title, bar, ETA, frames and cores', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('process.run', (_, e) => host(e.argv))
  on('fs.list', (_, e) => ({
    value: e.path === REG ? [entry('demo-123')]
      : e.path === WORK ? ['status', 'part1.log', 'part2.log', 'part3.log'].map(entry)
      : [],
  }))
  on('fs.exists', (_, e) => ({ value: e.path in files }))
  on('fs.stat', (_, e) => {
    const f = files[e.path]
    if (!f) throw new Error('ENOENT')
    return { value: { kind: 'file', size: f.text.length, mtimeMs: f.mtimeMs, isLink: false } }
  })
  on('fs.read', (_, e) => {
    const f = files[e.path]
    if (!f) throw new Error('ENOENT')
    return { value: f.text }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

  // part1 finished (its 1000 frames) + 500 + 500 = 2,000 of 3,000 after an hour: 30 min left;
  // 07:30 UTC + 30 min at +0800 is 16:00. 2.5 cores (0.4 + 2.1, not the unrelated 0.9), rounded to 3 of 10
  const line = await ui.find({ type: 'Box', key: 'render-progress:demo-123' })
  expect(line?.text).toBe('✕render  Predators Then And Now  ━━━━━━━───  66%  ETA:16:00  2.0k/3.0k  3/10c')
  // the filled part of the bar is its own coloured piece, and each column its own cell
  expect((await ui.find({ type: 'Text', text: '━━━━━━━' }))?.props.color).toBe('claude')
  expect((await ui.find({ type: 'Text', text: '3/10c' }))?.props.color).toBe('warning')
  expect((await ui.find({ type: 'Text', text: /^Predators/ }))?.props.color).toBe(nameColor('Demo Channel'))
  await ui.unmount()
})

test('no renders, no band', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('process.run', (_, e) => host(e.argv, undefined, ''))
  on('fs.list', () => ({ value: [] }))
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('engine')
  await ui.unmount()
})

test('a kind=command render shows what its command reports', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [entry('blender-film')] }))
  on('command.register', () => ({ value: { command: 'renders' } }))
  on('fs.read', () => ({ value: 'kind=command\ntitle=A Blender Film\ncwd=/tmp/film\ncmd=python3 progress.py\ncolor=suggestion\n' }))
  on('process.run', (_, e) => host(e.argv, JSON.stringify({ total: 13482, done: 5000, running: true, started: null, pids: [] }), ''))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  // one sample so far: no rate yet, so no estimate; no live pids, so no cores column
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Box', key: 'render-progress:blender-film' }))?.text).toBe('✕render  A Blender Film  ━━━━──────  37%  ETA:--:--  5.0k/13.5k')
  // a color= line sets the title's colour
  expect((await ui.find({ type: 'Text', text: /^A Blender/ }))?.props.color).toBe('suggestion')
  // ✕ closes the row; /renders brings it back
  await ui.press({ key: 'close-render-progress:blender-film' })
  expect(await ui.find({ type: 'Box', key: 'render-progress:blender-film' })).toBe(undefined)
  const out = await $.command.run({ command: 'renders', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } })
  expect(out.text).toBe('Renders\nA Blender Film  ━━━━──────  37%  ETA:--:--  5.0k/13.5k\n1 rendering · closed rows shown again above the prompt')
  // the reply draws in the chat in the set's look
  const reply = await $.ui.mount({ plugin: 'render-progress', surface: 'desktop', component: 'CommandOutput', props: { command: 'renders', args: '', text: out.text ?? '', isErrored: false } })
  expect((await reply.find({ type: 'Box', key: 'row-0' }))?.text).toBe('A Blender Film  ━━━━──────  37%  ETA:--:--  5.0k/13.5k')
  expect((await reply.find({ type: 'Box', key: 'foot' }))?.text).toContain('1 rendering')
  await reply.unmount()
  expect((await ui.find({ type: 'Box', key: 'render-progress:blender-film' }))?.text).toContain('A Blender Film')
  await ui.unmount()
})

test('short numbers, the bar with its percent beside it, steady channel colours', () => {
  expect(short(999)).toBe('999')
  expect(short(13482)).toBe('13.5k')
  // 12 cells, half of them the heavy line; the percent after it, right-aligned in four cells
  expect(bar(0.5, 12, 'work', '50%').map(p => p.text).join('')).toBe('━━━━━━──────  50%')
  expect(bar(0.5, 12, 'work', '50%')[0]?.color).toBe('claude')
  // nothing to measure: the stage on a dotted line as wide as a bar with its percent
  expect(bar(null, 12, 'work', 'bundling').map(p => p.text).join('')).toBe('┄┄┄ bundling ┄┄┄┄')
  expect(nameColor('Some Channel')).toBe(nameColor('Some Channel'))
  expect(nameColor('')).toBe('text')
})

test('alerts: done and failed only after a change, stalled whenever it starts', () => {
  const row = (stage: 'rendering' | 'done' | 'failed' | 'stalled') => ({
    id: 'r', title: 'My Film', channel: '', kind: 'remotion' as const, stage,
    fraction: 0.5, framesDone: 1, framesTotal: 2, elapsedSec: 3725, leftSec: null,
  })
  expect(alertFor(row('done'), 'rendering')).toBe('My Film: render done in 1:02:05')
  expect(alertFor(row('failed'), 'joining')).toBe('My Film: render FAILED after 1:02:05')
  expect(alertFor(row('stalled'), 'rendering')).toBe('My Film: no progress for 15 minutes')
  // already finished when first seen (say, after a reload): no alert; no change: no alert
  expect(alertFor(row('done'), undefined)).toBe(undefined)
  expect(alertFor(row('done'), 'done')).toBe(undefined)
  expect(alertFor(row('rendering'), 'bundling')).toBe(undefined)
})

test('a command render with every frame is done, shows when, and leaves 30 minutes after it finished', () => {
  const base = { id: 'film', title: 'A Film', channel: '' }
  const now = 1_800_000_000
  const all = { total: 100, done: 100, running: false, started: now - 3600, finished: now - 600 }
  const row = commandRow(base, all, [], now)
  expect(row?.stage).toBe('done')
  expect(row?.fraction).toBe(1)
  // started to finished: 50 minutes
  expect(row?.elapsedSec).toBe(3000)
  // when it finished, for `done 12:40` on the row
  expect(row?.finishedSec).toBe(now - 600)
  expect(renderCells(row!, now * 1000, 0).map(c => c.map(p => p.text).join('')).join('  ')).toContain(`done ${hhmm((now - 600) * 1000, 0)}`)
  // finished more than 30 minutes ago: gone, so the row does not keep showing an old render
  expect(commandRow(base, { ...all, finished: now - 31 * 60 }, [], now)).toBe(undefined)
  // not all frames and nothing running: nothing to show
  expect(commandRow(base, { ...all, done: 50 }, [], now)).toBe(undefined)
  // not all frames and running: rendering
  expect(commandRow(base, { ...all, done: 50, running: true }, [], now)?.stage).toBe('rendering')
})

test('renders no registry file describes are spotted, registered ones are not shown twice', () => {
  const procs = parsePs([
    // a registered render script (pid 123) and its own remotion render: covered
    '  123     1   0.0    1:00:00 /bin/bash render.sh',
    '  200   123  40.0      59:58 node /x/demo/kit/node_modules/.bin/remotion render /tmp/b Film out.mp4',
    // started by hand in another project: spotted
    '  500   400  10.0      16:03 node /x/other/kit/node_modules/.bin/remotion render /tmp/bf Ep02 ../render/picture-v1.mp4 --crf=18',
    '  501   500 230.0      16:00 /x/other/kit/node_modules/@remotion/compositor-darwin-arm64/ffmpeg -nostdin',
    // npm's wrapper and a shell mentioning it: not renders themselves
    '  400   300   0.0      16:03 npm exec remotion render /tmp/bf Ep02 out.mp4',
    '  600     1   0.0      00:10 /bin/zsh -c grep remotion render',
    // a Blender queue shot, and Blender open in the app: only the first
    '  700     1  95.0      00:47 /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P film.py -- 06-03-arms --anim',
    '  701     1   1.0   10:31:35 /Applications/Blender.app/Contents/MacOS/Blender /x/scenes/A2.blend',
    // a film made from frames, 6 minutes in: spotted; a quick conversion: not
    '  800   790 440.0      05:48 ffmpeg -hide_banner -y -framerate 24 -i /x/frames/%05d.png -c:v libx264 /x/render/film.mp4',
    '  801   790  90.0      00:20 ffmpeg -y -i in.wav -af loudnorm out.wav',
  ].join('\n'))
  const rows = detectRenders(procs, treeOf(procs, [123]))
  expect(rows.map(r => r.title)).toEqual(['Ep02 → picture-v1.mp4', 'Blender 06-03-arms', 'ffmpeg → film.mp4'])
  expect(rows[0]?.channel).toBe('other')
  expect(rows[0]?.elapsedSec).toBe(16 * 60 + 3)
  // the render and its ffmpeg: 0.1 + 2.3 cores
  expect(Math.round((rows[0]?.cores ?? 0) * 10)).toBe(24)
  expect(parseEtime('1-02:03:04')).toBe(93784)
})

test('several renders share one band line: ‹ 1/2 › flicks between them', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('fs.list', () => ({ value: [entry('film-a'), entry('film-b')] }))
  on('fs.read', (_, e) => ({ value: `kind=command\ntitle=${e.path.endsWith('film-a') ? 'Film A' : 'Film B'}\ncmd=x\n` }))
  on('process.run', (_, e) => host(e.argv, JSON.stringify({ total: 100, done: 40, running: true }), ''))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  // one line: the first render, and 1/2 between the arrows
  expect((await ui.find({ type: 'Box', key: 'render-progress:film-a' }))?.text).toContain('Film A')
  expect(await ui.find({ type: 'Box', key: 'render-progress:film-b' })).toBe(undefined)
  expect((await ui.find({ type: 'Box', key: 'band-page' }))?.text).toBe('1/2')
  await ui.press({ key: 'band-next' })
  expect((await ui.find({ type: 'Box', key: 'render-progress:film-b' }))?.text).toContain('Film B')
  expect((await ui.find({ type: 'Box', key: 'band-page' }))?.text).toBe('2/2')
  // › on the last wraps round to the first
  await ui.press({ key: 'band-next' })
  expect((await ui.find({ type: 'Box', key: 'band-page' }))?.text).toBe('1/2')
  await ui.unmount()
})

test('one row for the set: an overdue upload from publish-schedule comes before a running render', async ($, on) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: NOW }))
  on('clock.every', () => ({ value: undefined }))
  on('process.run', (_, e) => host(e.argv))
  on('fs.list', (_, e) => ({
    value: e.path === REG ? [entry('demo-123')]
      : e.path === WORK ? ['status', 'part1.log', 'part2.log', 'part3.log'].map(entry)
      : [],
  }))
  on('fs.exists', (_, e) => ({ value: e.path in files }))
  on('fs.stat', (_, e) => {
    const f = files[e.path]
    if (!f) throw new Error('ENOENT')
    return { value: { kind: 'file', size: f.text.length, mtimeMs: f.mtimeMs, isLink: false } }
  })
  on('fs.read', (_, e) => {
    const f = files[e.path]
    if (!f) throw new Error('ENOENT')
    return { value: f.text }
  })
  // publish-schedule loaded beside it, with one upload overdue
  const upload = { id: 'up', rank: 0, tag: 'upload', pieces: [{ text: 'overdue 5 min', color: 'error' }, { text: '  Squid Short' }] }
  on('state.get', { plugin: 'publish-schedule' } as never, () => ({ value: { value: { items: [upload], reset: 0 }, version: 1 } }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Box', key: 'publish-schedule:up' }))?.text).toBe('✕‹1/2›upload  overdue 5 min  Squid Short')
  expect(await ui.find({ type: 'Box', key: 'render-progress:demo-123' })).toBe(undefined)
  await ui.press({ key: 'band-next' })
  expect((await ui.find({ type: 'Box', key: 'render-progress:demo-123' }))?.text).toContain('Predators Then And Now')
  // ✕ on the upload leaves the render alone on the row, with no arrows
  await ui.press({ key: 'band-prev' })
  await ui.press({ key: 'close-publish-schedule:up' })
  expect((await ui.find({ type: 'Box', key: 'render-progress:demo-123' }))?.text).toMatch(/^✕render  Predators.*3\/10c$/)
  await ui.unmount()
})

test('the finish time uses the speed over the last few minutes, once a minute of it has been watched', () => {
  // 30 s watched: too little to trust
  expect(recentRate([{ atSec: 0, done: 100 }, { atSec: 30, done: 160 }])).toBe(null)
  // 2 minutes, 240 frames: 2 frames a second
  expect(recentRate([{ atSec: 0, done: 100 }, { atSec: 60, done: 200 }, { atSec: 120, done: 340 }])).toBe(2)
  // no frames added (a hard section, or stalled): no rate, so the whole-run speed is used instead
  expect(recentRate([{ atSec: 0, done: 100 }, { atSec: 120, done: 100 }])).toBe(null)
})

test('a spotted render has no bar, and the row lays each item out alone', () => {
  const spotted = { id: 'p1', channel: '', title: 'ffmpeg → seg_1.mp4', kind: 'detected' as const, stage: 'rendering' as const, fraction: null, framesDone: 0, framesTotal: 0, elapsedSec: 350, leftSec: null, cores: 3 }
  const long = { ...spotted, id: 'p2', title: 'A Much Longer Film Title Here', kind: 'remotion' as const, fraction: 0.5, framesDone: 50, framesTotal: 100, leftSec: 60 }
  const [a, b] = deckOf([spotted, long], 0, 0, 10)
  // no bar and no padding out to the longer title of the other item
  expect(a?.pieces.map(p => p.text).join('')).toBe('ffmpeg → seg_1.mp4  running 05:50  3/10c')
  expect(b?.pieces.map(p => p.text).join('')).toContain('━━━━━─────  50%')
})

test('a line too long for the band shortens its title, never its numbers', () => {
  const pieces = [{ text: 'ffmpeg → a-very-long-output-file-name-v1b.mp4', bold: true }, { text: '  ' }, { text: 'running 09:50' }, { text: '  ' }, { text: '5/10c' }]
  expect(fit(pieces, 44).map(p => p.text).join('')).toBe('ffmpeg → a-very-long-…  running 09:50  5/10c')
  expect(fit(pieces, 200)).toBe(pieces)
})

test('any other job keeping 3+ cores busy for a minute is spotted, named by its script', () => {
  // a Python frame renderer: uv run → the script → 10 multiprocessing workers, each a full core
  const worker = (pid: number) =>
    `  ${pid}   700  97.0 01:07 /home/demo/.cache/uv/env/bin/python -B -c from multiprocessing.spawn import spawn_main; spawn_main(tracker_fd=7) --multiprocessing-fork\n`
  const PS = parsePs(
    '  600     1   0.0 01:55 uv run -q --with numpy python ep07/proof/motion.py /tmp/m07\n' +
    '  700   600   2.0 01:55 /home/demo/.cache/uv/env/bin/python ep07/proof/motion.py /tmp/m07\n' +
    Array.from({ length: 10 }, (_, i) => worker(701 + i)).join('') +
    // busy, but never a render: the window server, a desktop app, a Windows program under Wine
    '  425     1  40.0 4:54:32 /System/Library/PrivateFrameworks/SkyLight.framework/Resources/WindowServer -daemon\n' +
    '  900     1 320.0 3:02:57 /Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Helper (Renderer).app/Contents/MacOS/Google Chrome Helper\n' +
    '  950     1 300.0 1:00:00 C:\\Program Files\\Games\\Launcher.exe\n' +
    // busy but only 30 s old: not yet
    '  980     1 400.0 00:30 node build.mjs\n',
  )
  const rows = detectRenders(PS, new Set())
  expect(rows.map(r => r.id)).toEqual(['detected-busy-700'])
  expect(rows[0]?.title).toBe('proof/motion.py')
  expect(rows[0]?.channel).toBe('python')
  expect(Math.round((rows[0]?.cores ?? 0) * 10) / 10).toBe(9.7)
  // a job inside a registered render is not shown twice
  expect(busyJobs(PS, treeOf(PS, [600]))).toEqual([])
  expect([jobName('python3 -u render.py --out x'), jobName('/opt/bin/cargo build --release')]).toEqual(['render.py', 'cargo'])
})
