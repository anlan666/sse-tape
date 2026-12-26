#!/usr/bin/env node
'use strict'
const http = require('node:http')
const fs = require('node:fs')
const { parseArgs } = require('node:util')
const { setTimeout: wait } = require('node:timers/promises')
const { parse, serialize, summary } = require('./docs/core')
function int(x, min, max, name) {
  if (!/^\d+$/.test(x) || Number(x) < min || Number(x) > max)
    throw Error(`${name} must be an integer from ${min} to ${max}`)
  return Number(x)
}
function replay(tape, { interval = 150, dropAfter = 0, chunkBytes = 0 } = {}) {
  if (!tape.events.length) throw Error('No complete events. End each event with a blank line.')
  const paths = new Set(['/events', '/v1/chat/completions', '/v1/responses', '/v1/messages'])
  const byId = new Map()
  tape.events.forEach((e, i) => {
    if (e.id) byId.set(e.id, byId.has(e.id) ? null : i)
  })
  const packets = tape.events.map((e) => Buffer.from(serialize(e)))
  return http.createServer(async (req, res) => {
    req.resume()
    const fail = (status, message) => {
      res.writeHead(status, { 'content-type': 'text/plain' })
      res.end(message)
    }
    const port = req.socket.localPort
    const local = ['127.0.0.1:' + port, 'localhost:' + port]
    if (
      !local.includes(req.headers.host) ||
      (req.headers.origin && !local.some((h) => req.headers.origin === 'http://' + h))
    )
      return fail(403, 'Loopback clients only')
    if (!['GET', 'POST'].includes(req.method) || !paths.has(req.url.split('?')[0]))
      return fail(404, 'Use GET /events or a supported stream path')
    const last = req.headers['last-event-id']
    if (last && byId.get(last) == null) return fail(409, 'Unknown or non-unique Last-Event-ID')
    const start = last ? byId.get(last) + 1 : 0
    if (start >= packets.length) {
      res.writeHead(204)
      res.end()
      return
    }
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.flushHeaders()
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    function write(chunk) {
      return new Promise((resolve, reject) => {
        if (res.destroyed) {
          reject(Error('Client closed'))
          return
        }
        res.write(chunk, (e) => (e ? reject(e) : resolve()))
      })
    }
    try {
      for (let i = start; i < packets.length; i++) {
        if (i > start && interval) await wait(interval, undefined, { signal: controller.signal })
        const bytes = packets[i],
          step = chunkBytes || bytes.length
        for (let j = 0; j < bytes.length; j += step) await write(bytes.subarray(j, j + step))
        if (dropAfter && i + 1 === dropAfter) {
          await wait(12, undefined, { signal: controller.signal })
          res.destroy()
          return
        }
      }
      res.end()
    } catch {
      res.destroy()
    }
  })
}
function main() {
  const { values: v, positionals: p } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean' },
      inspect: { type: 'boolean' },
      port: { type: 'string', default: '8787' },
      interval: { type: 'string', default: '150' },
      'drop-after': { type: 'string', default: '0' },
      'chunk-bytes': { type: 'string', default: '0' },
    },
  })
  const help =
    'node cli.js recording.sse [--inspect] [--port 8787] [--interval 150] [--drop-after N] [--chunk-bytes N]'
  if (v.help) return console.log(help)
  if (p.length !== 1) throw Error(help)
  if (fs.statSync(p[0]).size > 32 * 1024 * 1024) throw Error('32 MiB fixture limit')
  const tape = parse(fs.readFileSync(p[0], 'utf8'))
  if (v.inspect) {
    console.log(JSON.stringify(summary(tape), null, 2))
    return
  }
  const port = int(v.port, 1, 65535, 'port')
  const server = replay(tape, {
    interval: int(v.interval, 0, 60000, 'interval'),
    dropAfter: int(v['drop-after'], 0, tape.events.length, 'drop-after'),
    chunkBytes: int(v['chunk-bytes'], 0, 1048576, 'chunk-bytes'),
  })
  server.on('error', (e) => {
    console.error(e.message)
    process.exitCode = 2
  })
  if (tape.tail) console.error('Ignoring incomplete final event.')
  server.listen(port, '127.0.0.1', () =>
    console.error(
      `Replaying ${tape.events.length} events on http://127.0.0.1:${port}/events · Ctrl+C to stop`,
    ),
  )
}
if (require.main === module)
  try {
    main()
  } catch (e) {
    console.error(e.message)
    process.exitCode = 2
  }
module.exports = { replay }
