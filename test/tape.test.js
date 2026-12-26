const test = require('node:test')
const assert = require('node:assert/strict')
const { parse, serialize, summary, sample } = require('..')
const data = (s) => 'data: ' + s + '\n\n'
test('CR, CRLF, BOM, comments and multi-line data', () => {
  const r = parse('\uFEFF: comment\r\nevent: news\rdata: a\r\ndata:  b\n\n')
  assert.equal(r.events[0].data, 'a\n b')
  assert.equal(r.comments, 1)
  assert.equal(r.events[0].event, 'news')
})
test('empty data lines still dispatch, empty blocks do not', () => {
  const r = parse('\n\ndata\n\ndata:\n\n')
  assert.deepEqual(
    r.events.map((e) => e.data),
    ['', ''],
  )
})
test('no dispatch at EOF', () => {
  for (const suf of ['', '\r', '\n', '\r\n']) {
    const r = parse(data('ok') + 'data: partial' + suf)
    assert.equal(r.events.length, 1)
    assert.ok(r.tail)
  }
})
test('persistent ID, retry, null byte ignored and empty id reset', () => {
  const r = parse(
    'retry: 55\nid: a\n\n' +
      data('one') +
      'id: ignored\0x\nretry: nope\n' +
      data('two') +
      'id:\n' +
      data('three'),
  )
  assert.deepEqual(
    r.events.map((e) => [e.id, e.retry]),
    [
      ['a', 55],
      ['a', 55],
      ['', 55],
    ],
  )
})
test('named event resets after dispatch', () => {
  assert.deepEqual(
    parse('event: a\n' + data('one') + data('two')).events.map((x) => x.event),
    ['a', 'message'],
  )
})
test('recognizes chat, responses and content block deltas', () => {
  const r = parse(
    [
      { choices: [{ delta: { content: 'a' } }] },
      { type: 'response.output_text.delta', delta: 'b' },
      { type: 'content_block_delta', delta: { type: 'text_delta', text: 'c' } },
    ]
      .map((x) => data(JSON.stringify(x)))
      .join(''),
  )
  assert.equal(r.events.map((e) => e.text).join(''), 'abc')
})
test('tool inputs stay out of reconstructed text', () => {
  const e = parse(data('{"choices":[{"delta":{"tool_calls":[{"name":"a"}]}}]}')).events[0]
  assert.equal(e.kind, 'tool')
  assert.equal(e.text, '')
})
test('malformed JSON stays inspectable', () =>
  assert.equal(parse(data('{')).events[0].kind, 'invalid'))
test('no free text in counts', () => {
  const s = summary(parse('id: secret\nevent: secret\n' + data('secret')))
  assert.doesNotMatch(JSON.stringify(s), /secret/)
})
test('serialization preserves semantic fields including multiline spaces', () => {
  const r = parse('id: 4\nretry: 350\nevent: tick\ndata:  first\ndata:\ndata: last\n\n')
  assert.deepEqual(parse(serialize(r.events[0])).events, r.events)
})
test('example is complete', () => {
  assert.deepEqual(summary(parse(sample())).counts, { delta: 18, usage: 1, end: 1 })
})
