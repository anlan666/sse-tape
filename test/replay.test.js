const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const http = require('node:http')
const { parse } = require('..')
const { replay } = require('../cli')
const fixture = 'id: a\ndata: 雨\n\nid: b\ndata: 🦀\n\nid: c\ndata: [DONE]\n\n'
async function local(t, options = {}, text = fixture) {
  const server = replay(parse(text), { interval: 0, ...options })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.closeAllConnections()
    server.close()
  })
  return 'http://127.0.0.1:' + server.address().port
}
test('reconstructs UTF-8 after single-byte writes', async (t) => {
  const url = await local(t, { chunkBytes: 1 })
  const res = await fetch(url + '/v1/chat/completions', { method: 'POST', body: '{}' })
  assert.match(res.headers.get('content-type'), /text\/event-stream/)
  assert.deepEqual(
    parse(await res.text()).events.map((x) => x.data),
    ['雨', '🦀', '[DONE]'],
  )
})
test('drop interrupts the HTTP body and Last-Event-ID can resume', async (t) => {
  const url = await local(t, { dropAfter: 1 })
  const partial = await new Promise((resolve, reject) => {
    const req = http.get(url + '/events', (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (s) => (body += s))
      res.on('aborted', () => resolve(body))
      res.on('end', () => reject(Error('expected abort')))
    })
    req.on('error', reject)
  })
  assert.equal(parse(partial).events.length, 1)
  const r = await fetch(url + '/events', { headers: { 'last-event-id': 'a' } })
  assert.deepEqual(
    parse(await r.text()).events.map((e) => e.id),
    ['b', 'c'],
  )
})
test('complete and unknown offsets', async (t) => {
  const url = await local(t)
  for (const [id, status] of [
    ['c', 204],
    ['x', 409],
  ])
    assert.equal(
      (await fetch(url + '/events', { headers: { 'Last-Event-ID': id } })).status,
      status,
    )
})
test('duplicate IDs cannot resume ambiguously', async (t) => {
  const url = await local(t, {}, fixture.replace('id: b', 'id: a'))
  assert.equal((await fetch(url + '/events', { headers: { 'Last-Event-ID': 'a' } })).status, 409)
})
test('cross-origin requests are rejected', async (t) => {
  const url = await local(t)
  assert.equal(
    (await fetch(url + '/events', { headers: { Origin: 'https://example.org' } })).status,
    403,
  )
  assert.equal((await fetch(url + '/unknown')).status, 404)
})
test('rejects empty streams', () => assert.throws(() => replay(parse('')), /complete/))

test('the sample is byte-identical to the fixture and reports all risky checkpoints', () => {
  const Tape = require('..')
  assert.equal(
    Tape.brokenSample(),
    require('node:fs').readFileSync(
      require('node:path').join(__dirname, '../examples/reconnect.sse'),
      'utf8',
    ),
  )
  const { events } = parse(Tape.brokenSample())
  assert.deepEqual(Tape.audit(events), {
    counts: { unique: 2, empty: 1, ambiguous: 2, checkHeader: 0 },
    issues: [1, 2, 3],
  })
  assert.deepEqual(Tape.resumeAt(Tape.indexIds(events), 'never'), { kind: 'unknown' })
})
test('id reset, duplicate final event, and inherited values resolve in stream order', () => {
  const { indexIds, checkpoint } = require('..')
  const { events } = parse(
    'id: a\ndata: one\n\nid:\ndata: two\n\nid: b\ndata: three\n\ndata: four\n\n',
  )
  const index = indexIds(events)
  assert.deepEqual(
    events.map((e) => checkpoint(index, e.id).kind),
    ['next', 'restart', 'ambiguous', 'ambiguous'],
  )
})
test('potentially lossy HTTP header values are not counted as safe', () => {
  const { audit } = require('..')
  const ids = ['中国', ' x', 'x ', 'a\tb', 'x'.repeat(1025), 'constructor', '__proto__']
  assert.deepEqual(audit(ids.map((id) => ({ id }))).counts, {
    unique: 2,
    empty: 0,
    ambiguous: 0,
    checkHeader: 5,
  })
})
test('the local server agrees with every portable checkpoint in the broken fixture', async (t) => {
  const Tape = require('..')
  const url = await local(t, {}, Tape.brokenSample())
  const { events } = parse(Tape.brokenSample())
  const index = Tape.indexIds(events)
  for (const event of events) {
    const { kind, start } = Tape.checkpoint(index, event.id)
    const response = await fetch(url + '/events', {
      headers: event.id ? { 'last-event-id': event.id } : {},
    })
    assert.equal(response.status, { ambiguous: 409, finished: 204, next: 200, restart: 200 }[kind])
    const body = await response.text()
    if (response.status === 200)
      assert.deepEqual(
        parse(body).events.map((e) => e.data),
        events.slice(start).map((e) => e.data),
      )
  }
})
