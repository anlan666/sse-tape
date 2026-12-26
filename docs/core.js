'use strict'
const Tape = (() => {
  // Parse recorded text, not network packets. An empty line commits an event.
  function parse(input) {
    const normalized = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    const lines = normalized.split('\n')
    const events = []
    let data = [],
      event = '',
      id = '',
      start = 1,
      retry = null,
      comments = 0,
      unknown = 0
    for (let i = 0; i < lines.length - 1; i++) {
      const line = lines[i]
      if (line === '') {
        if (data.length) {
          const text = data.join('\n')
          events.push({
            index: events.length + 1,
            line: start,
            event: event || 'message',
            id,
            data: text,
            retry,
            ...explain(text, event),
          })
        }
        event = ''
        data = []
        start = i + 2
        continue
      }
      if (line[0] === ':') {
        comments++
        continue
      }
      const at = line.indexOf(':')
      const key = at < 0 ? line : line.slice(0, at)
      const value = at < 0 ? '' : line.slice(at + 1).replace(/^ /, '')
      if (key === 'event') event = value
      else if (key === 'data') data.push(value)
      else if (key === 'id') {
        if (!value.includes('\0')) id = value
      } else if (key === 'retry') {
        if (/^\d+$/.test(value) && Number.isSafeInteger(Number(value))) retry = Number(value)
      } else unknown++
    }
    const tail = Boolean(data.length || lines.at(-1))
    return { events, tail, comments, unknown }
  }
  function explain(data, event) {
    if (data === '[DONE]') return { kind: 'end', text: '' }
    let x
    try {
      x = JSON.parse(data)
    } catch {
      return {
        kind: event === 'error' ? 'error' : /^\s*[\[{]/.test(data) ? 'invalid' : 'text',
        text: data,
      }
    }
    if (x == null || typeof x !== 'object') return { kind: 'json', text: '' }
    const type = x.type || event
    if (event === 'error' || type === 'error' || type === 'response.failed' || x.error)
      return { kind: 'error', text: '' }
    if (type === 'response.completed' || type === 'message_stop') return { kind: 'end', text: '' }
    let delta
    if (type === 'response.output_text.delta') delta = x.delta
    else if (type === 'content_block_delta' && x.delta?.type === 'text_delta') delta = x.delta.text
    else if (typeof x.choices?.[0]?.delta?.content === 'string') delta = x.choices[0].delta.content
    if (typeof delta === 'string') return { kind: 'delta', text: delta }
    if (
      type === 'response.function_call_arguments.delta' ||
      x.delta?.type === 'input_json_delta' ||
      x.choices?.[0]?.delta?.tool_calls
    )
      return { kind: 'tool', text: '' }
    if (x.usage || type === 'message_delta') return { kind: 'usage', text: '' }
    return { kind: 'json', text: '' }
  }
  function serialize(e) {
    const safe = (x) => String(x).replace(/[\n\r\0]/g, '')
    const out = ['id: ' + safe(e.id)]
    if (e.retry !== null) out.push('retry: ' + e.retry)
    if (e.event !== 'message') out.push('event: ' + safe(e.event))
    for (const part of e.data.split('\n')) out.push('data: ' + part)
    return out.join('\n') + '\n\n'
  }

  // Last-Event-ID refers to the effective ID, including inherited IDs.
  // Use one index in both the browser and the loopback server.
  function indexIds(events) {
    const byId = new Map()
    events.forEach((e, i) => {
      if (e.id) byId.set(e.id, byId.has(e.id) ? null : i)
    })
    return { byId, length: events.length }
  }
  function resumeAt(index, id) {
    if (!id) return { kind: 'restart', start: 0 }
    if (!index.byId.has(id)) return { kind: 'unknown' }
    const position = index.byId.get(id)
    if (position === null) return { kind: 'ambiguous' }
    const start = position + 1
    return { kind: start === index.length ? 'finished' : 'next', start }
  }
  // Transport limits are client-specific. Flag non-portable header values
  // separately from IDs that are ambiguous even with lossless transport.
  function checkpoint(index, id) {
    const result = resumeAt(index, id)
    if (result.start > 0 && (id.length > 1024 || id.trim() !== id || /[^\x20-\x7e]/.test(id)))
      return { kind: 'checkHeader' }
    return result
  }
  function audit(events, index = indexIds(events)) {
    const counts = { unique: 0, empty: 0, ambiguous: 0, checkHeader: 0 }
    const issues = []
    events.forEach(({ id }, i) => {
      const { kind } = checkpoint(index, id)
      if (kind === 'next' || kind === 'finished') counts.unique++
      else {
        issues.push(i + 1)
        if (kind === 'restart') counts.empty++
        else counts[kind]++
      }
    })
    return { counts, issues }
  }
  function summary(tape, reconnect = audit(tape.events)) {
    const counts = {}
    for (const e of tape.events) counts[e.kind] = (counts[e.kind] || 0) + 1
    return {
      events: tape.events.length,
      comments: tape.comments,
      unknownFields: tape.unknown,
      trailingPartial: tape.tail,
      reconnect: reconnect.counts,
      counts,
    }
  }
  function sample() {
    const lines = [': fixture generated locally\n\n']
    const tokens = [
      'On',
      ' a',
      ' rainy',
      ' morning',
      ',',
      ' the',
      ' build',
      ' went',
      ' green',
      '.',
      '\n\n',
      'Next',
      ',',
      ' test',
      ' the',
      ' reconnect',
      ' path',
      '.',
    ]
    tokens.forEach((text, i) => {
      lines.push(
        `id: ${i + 1}\ndata: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text } }] })}\n\n`,
      )
    })
    lines.push(
      'id: 19\ndata: {"choices":[],"usage":{"total_tokens":29}}\n\nid: 20\ndata: [DONE]\n\n',
    )
    return lines.join('')
  }
  function brokenSample() {
    return 'data: A\n\nid: same\ndata: B\n\ndata: C\n\nid: fourth\ndata: D\n\nid: last\ndata: [DONE]\n\n'
  }
  return { parse, serialize, summary, sample, brokenSample, indexIds, resumeAt, checkpoint, audit }
})()
if (typeof module !== 'undefined') module.exports = Tape
