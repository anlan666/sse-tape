# SSE Tape

**Make a streaming bug happen twice.** Replay a saved event stream, drop the HTTP connection after event 10 and test whether your client repeats the first sentence.

[Open the tape deck](https://anlan666.github.io/sse-tape/) · [中文说明](README.zh-CN.md) · [Sample recordings](examples) · [MIT](LICENSE)

![Example stream timeline, disconnect after event ten and resume on eleven](media/replay.svg)

## Reproduce a disconnect in 30 seconds

Clone the repo. Node.js 20+ is the only requirement. In terminal one, start the loopback fixture server.

```sh
node cli.js examples/chat.sse --interval 250 --drop-after 10
```

In terminal two, read the partial response, then resume.

```sh
# The first curl should report an interrupted transfer.
curl -N http://127.0.0.1:8787/events
curl -N -H 'Last-Event-ID: 10' http://127.0.0.1:8787/events
```

The second request starts at ID 11. The sample ends at ID 20. An unknown or repeated ID returns 409 because there is no unambiguous offset. Resuming from the last event returns 204. Drop positions are absolute event numbers. Stop with Ctrl+C.

## Why does my client replay half a message?

Click **Broken IDs** or open the [five-event recording](examples/reconnect.sse). Step through events with **Next risky event**. The inspector predicts what this project's local server will do if your client reconnects at the selected event.

| Event | Effective ID | Result |
| --- | --- | --- |
| 1 | empty | A new connection starts at event 1 |
| 2 and 3 | same | 409 because event 3 inherited event 2’s ID |
| 4 | fourth | 200 from event 5 |
| 5 | last | 204 at end of stream |

The browser's **Resume** button always advances in memory. Use the CLI to see how a real client handles a duplicate or missing ID. The counts export groups events by reconnect behavior and omits ID values. Test non-ASCII, padded or very long IDs with your actual HTTP client. The inspector flags them for review. Other servers may implement their own policy.

## Inspect without a server

Open `docs/index.html` from the [source ZIP](https://github.com/anlan666/sse-tape/archive/refs/heads/main.zip) or try the online demo. Drag in a UTF-8 SSE response body or paste it into Recording. Include a blank line after the final event. Click **Apply text**, then step, scrub or play. Set **Drop after** to 10 and try **Resume**. The UI simulates continuation at the next event in memory. The CLI tests a real socket.

```sh
node cli.js examples/blocks.sse --inspect
node cli.js examples/chat.sse --chunk-bytes 1 --interval 80 --port 9090
node --test
```

- **Playback.** GET or POST to `/events`, `/v1/chat/completions`, `/v1/responses` or `/v1/messages`. The path does not convert formats. Request bodies are ignored. Use a fixture in the client's expected format. Chunk sizes control server writes, which the network may coalesce.
- **Reading.** Handles BOM, CR/LF variants, comments, multiline data, inherited IDs, numeric retry fields and incomplete tails per the [event stream parsing rules](https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation). Replay normalizes fields, skips comments and uses a fixed interval. Original transport timing is unavailable.
- **Preview.** Recognizes common Chat Completions first-choice text, Responses text deltas and Anthropic text blocks. Other payloads stay inspectable. No tool calls are executed. Preview shows the latest 10,000 characters and limits selected payload display to 50,000.
- **Data.** Browser fixtures are limited to 16 MiB, CLI files to 32 MiB. The CLI serves the original event data to local clients. Use synthetic fixtures, keep it on loopback, and never submit a real chat trace to an issue. Exported counts omit data, IDs and event names.

Found another delta shape? Include a minimal made-up event and a test showing the expected text or event kind.

<!-- portable -->

## Carry a single HTML file

Open the demo in [English](https://anlan666.github.io/sse-tape/?lang=en) or [简体中文](https://anlan666.github.io/sse-tape/?lang=zh). Switch languages from the header. With Node.js 20+ you can also turn a reviewed checkout into one self-contained file. Keep it on a USB drive or use it on a machine without internet access.

```sh
node scripts/standalone.js > sse-tape.html
node --test
```

Open `sse-tape.html` in a modern desktop browser. Each script, the stylesheet, the icon and the MIT license are included. The builder reads the checked-in files only. It has no access to a browser session. Documentation links still need a network connection.

<!-- related -->

## Related tools

Use [MCP SchemaDiff](https://github.com/anlan666/mcp-schemadiff) to compare the schemas exposed by two server versions. [Browse all ten demos](https://anlan666.github.io/anlan3422/).
