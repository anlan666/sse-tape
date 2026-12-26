'use strict'
const $ = (selector, root = document) => root.querySelector(selector)
function notice(message = '', bad = false) {
  const banner = $('#notice')
  banner.textContent = say(message)
  banner.classList.toggle('bad', bad)
}
function save(name, data, mime = 'application/json') {
  const href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: mime }))
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 60000)
}
function pick(id, accept, handler, multiple = false) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.multiple = multiple
  input.hidden = true
  document.body.append(input)
  $(id).onclick = () => input.click()
  input.onchange = async () => {
    const files = Array.from(input.files)
    input.value = ''
    if (!files.length) return
    try {
      await handler(multiple ? files : files[0])
    } catch (error) {
      notice(error.message, true)
    }
  }
}
function drop(zone, handler, multiple = false) {
  const target = $(zone)
  target.addEventListener('dragover', (e) => {
    e.preventDefault()
    target.classList.add('drag')
  })
  target.addEventListener('dragleave', () => target.classList.remove('drag'))
  target.addEventListener('drop', async (e) => {
    e.preventDefault()
    target.classList.remove('drag')
    const files = Array.from(e.dataTransfer.files)
    if (!files.length) return
    try {
      await handler(multiple ? files : files[0])
    } catch (error) {
      notice(error.message, true)
    }
  })
}
async function readText(file, maxMiB = 32) {
  if (file.size > maxMiB * 1048576) throw Error(`Choose a file under ${maxMiB} MiB.`)
  return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
}

const { parse, summary, sample } = Tape
let origin,
  tape,
  ids,
  reconnect,
  pos = 0,
  clock = null,
  output = '',
  dropped = false
function pause() {
  clearTimeout(clock)
  clock = null
  $('#play').textContent = say('Play')
}
function apply(text, label, start = 0, kind = 'file') {
  pause()
  tape = parse(text)
  ids = Tape.indexIds(tape.events)
  reconnect = Tape.audit(tape.events, ids)
  const risk = new Set(reconnect.issues)
  $('#issue').disabled = !risk.size
  $('#input').value = text
  origin = kind
  $('#source').textContent = label
  const n = tape.events.length
  $('#pos').max = $('#stop').max = n
  $('#stop').value = 0
  const count = Math.min(n, 250)
  $('#track').innerHTML = Array.from({ length: count }, (_, i) => {
    const j = Math.floor((i * n) / count)
    return `<i class="${tape.events[j].kind}${risk.has(j + 1) ? ' risk' : ''}"></i>`
  }).join('')
  $('#play').disabled = $('#summary').disabled = $('#pos').disabled = !n
  updateStats()
  notice(
    !n
      ? 'No complete events. End each data block with a blank line.'
      : tape.tail
        ? 'Incomplete final block discarded.'
        : '',
    !n || tape.tail,
  )
  seek(Math.min(start, n))
}
function seek(n) {
  pause()
  dropped = false
  pos = Math.max(0, Math.min(n, tape.events.length))
  output = tape.events
    .slice(0, pos)
    .map((e) => e.text)
    .join('')
  paint()
}

function diagnose(e) {
  const message = $('#diagnosis')
  message.classList.remove('warn')
  if (!e) {
    message.textContent = say(
      'Select an event to check where the local server will restart.',
      '选中一条事件，查看本地服务从何处继续。',
    )
    return
  }
  const { kind, start } = Tape.checkpoint(ids, e.id)
  if (kind === 'next') {
    message.textContent = say(
      `HTTP 200 · The local server will resume at event ${start + 1}.`,
      `HTTP 200 · 本地服务将从第 ${start + 1} 条事件继续。`,
    )
  } else if (kind === 'finished') {
    message.textContent = say(
      'HTTP 204 · The recording is complete.',
      'HTTP 204 · 录制已结束，没有后续事件。',
    )
  } else {
    message.classList.add('warn')
    if (kind === 'restart')
      message.textContent = say(
        'Empty ID · A new request starts at event 1 and can repeat data.',
        'ID 为空 · 重连会从第 1 条开始，可能重复收到数据。',
      )
    else if (kind === 'ambiguous')
      message.textContent = say(
        'HTTP 409 · More than one event has this ID. Check inherited IDs too.',
        'HTTP 409 · 多条事件共用这个 ID，请检查是否继承了上一条的 ID。',
      )
    else
      message.textContent = say(
        'Check the header · Long IDs, spaces at the edges or special characters may change in transit.',
        '请核对请求头 · ID 过长、有首尾空格或特殊字符，传输时可能发生变化。',
      )
  }
}
function paint() {
  const n = tape.events.length,
    e = tape.events[pos - 1]
  $('#output').textContent =
    output.length > 10000
      ? '…' + output.slice(-10000)
      : output || say('Press Play or drag the playhead.')
  $('#output').scrollTop = $('#output').scrollHeight
  $('#cursor').textContent = say(`${pos} / ${n} events`, `第 ${pos} / ${n} 条事件`)
  $('#pos').value = pos
  $('#back').disabled = !pos
  $('#next').disabled = pos >= n
  $('#status').textContent = dropped
    ? say('DISCONNECTED')
    : clock
      ? say('PLAYING')
      : !pos
        ? say('READY')
        : pos === n
          ? say('AT END')
          : say('PAUSED')
  $('#play').textContent = clock
    ? say('Pause')
    : dropped
      ? say('Resume')
      : pos === n && n
        ? say('Replay')
        : say('Play')
  diagnose(e)
  $('#kind').textContent = e?.kind || '—'
  $('#detail').textContent = e
    ? say(
        `Line ${e.line} · ${e.event} · id ${e.id || 'unset'} · retry ${e.retry === null ? 'unset' : e.retry + ' ms'}`,
        `第 ${e.line} 行 · ${e.event} · id ${e.id || '未设置'} · 重试 ${e.retry === null ? '未设置' : e.retry + ' ms'}`,
      )
    : say('No selected event')
  let raw = e?.data || ''
  if (raw.length > 50000) raw = raw.slice(0, 50000) + '…'
  else
    try {
      raw = JSON.stringify(JSON.parse(raw), null, 2)
    } catch {}
  $('#raw').textContent = raw
  const children = $('#track').children
  for (let i = 0; i < children.length; i++)
    children[i].style.opacity = i / children.length < pos / n ? '1' : '.27'
  const cutoff = limit()
  $('#command').textContent =
    `node cli.js input.sse --interval ${Number($('#speed').value)}${cutoff ? ' --drop-after ' + cutoff : ''}\ncurl -N http://127.0.0.1:8787/events`
}
function limit() {
  return Math.min(tape.events.length, Math.max(0, Math.floor(Number($('#stop').value) || 0)))
}
function tick() {
  const e = tape.events[pos++]
  output += e.text
  if (limit() === pos) {
    dropped = true
    pause()
  } else if (pos >= tape.events.length) pause()
  else clock = setTimeout(tick, Number($('#speed').value))
  paint()
}
$('#play').onclick = () => {
  if (clock) {
    pause()
    paint()
    return
  }
  if (pos >= tape.events.length) seek(0)
  dropped = false
  tick()
}
$('#issue').onclick = () => {
  const issues = reconnect.issues
  if (issues.length) seek(issues.find((i) => i > pos) ?? issues[0])
}
$('#back').onclick = () => seek(pos - 1)
$('#next').onclick = () => seek(pos + 1)
$('#rewind').onclick = () => seek(0)
$('#pos').oninput = (e) => seek(Number(e.target.value))
$('#stop').onchange = () => {
  $('#stop').value = limit()
  seek(0)
}
$('#speed').onchange = paint
$('#parse').onclick = () => apply($('#input').value, 'Pasted recording', 0, 'paste')
$('#input').oninput = () => {
  pause()
  paint()
  notice('Text edited. Select Apply text to update playback.')
}
$('#summary').onclick = () =>
  save('sse-counts.json', JSON.stringify(summary(tape, reconnect), null, 2))
const load = async (f) => apply(await readText(f, 16), f.name)
pick('#open', '.sse,.txt,.log', load)
drop('main', load)
$('#broken').onclick = () => apply(Tape.brokenSample(), 'Duplicate and missing IDs', 3, 'broken')
$('#example').onclick = () => apply(sample(), 'Synthetic stream', 10, 'demo')
$('#example').click()

function updateStats() {
  const s = summary(tape, reconnect)
  const { unique, empty, ambiguous, checkHeader } = s.reconnect
  $('#reconnectStats').textContent = say(
    `${unique} unique · ${empty} empty · ${ambiguous} shared · ${checkHeader} to verify`,
    `唯一 ${unique} · 空值 ${empty} · 重复 ${ambiguous} · 待核对 ${checkHeader}`,
  )
  $('#stats').textContent = say(
    `${s.comments} comments · ${s.unknownFields} unknown fields · ${s.counts.invalid || 0} non-JSON candidates`,
    `注释 ${s.comments} 条 · 未知字段 ${s.unknownFields} 个 · 疑似无效 JSON ${s.counts.invalid || 0} 条`,
  )

  if (origin !== 'file')
    $('#source').textContent = say(
      origin === 'demo'
        ? 'Synthetic stream'
        : origin === 'broken'
          ? 'Duplicate and missing IDs'
          : 'Pasted recording',
    )
}

LocaleUI.onChange(() => {
  updateStats()
  paint()
})
