function say(english, translated) {
  return LocaleUI.text(english, translated)
}

const LocaleUI = (() => {
  // Capture the original interface before app.js reads files or builds tables.
  // Never search through transcripts, file names, imported rows or editor text.
  const labels = {
    'Local processing · No uploads': '本机处理 · 文件不上传',
    Documentation: '使用说明',
    'Report an issue': '反馈问题',
    Example: '示例',
    'Broken IDs': '异常 ID 示例',
    'Next risky event': '下一处续传风险',
    'Duplicate and missing IDs': '重复与缺失 ID',
    Reset: '重置',
    'Previous event': '上一条事件',
    'Next event': '下一条事件',
    'Raw SSE recording': 'SSE 录制原文',
    'Event types': '事件类型',
    'Scrub events': '拖动查看事件',
    'Reconstructed text': '还原的文本',
    'Debug the stream, frame by frame.': '逐条回放，找到断流的那一刻。',
    'Scrub through saved SSE events or simulate the moment a response drops.':
      '拖动进度查看保存的 SSE 事件，也能模拟回复中途断开。',
    'Open .sse': '打开 .sse',
    READY: '就绪',
    'Synthetic stream': '合成事件流',
    Play: '播放',
    Interval: '间隔',
    'Drop after': '在第几条后断开',
    'Event inspector': '事件详情',
    'Save counts': '保存统计',
    'Test a local client': '测试本地客户端',
    'In a checkout, save your recording as input.sse. Run the following command in a terminal. It serves the entire recording to loopback clients. Use synthetic data.':
      '在源码目录中，把录制内容保存为 input.sse，再于终端运行下方命令。回环地址上的客户端能读到完整内容，请用合成数据。',
    Recording: '录制原文',
    'Apply text': '应用文本',
    'Finish each event with a blank line. Pasted content stays in this tab. Set drop to zero to disable interruption.':
      '每条事件以空行结束。粘贴的内容仅在此标签页内处理。断开位置填 0 即可连续回放。',
    'SSE Tape · MIT · No telemetry': 'SSE Tape · MIT · 无遥测',
    'No complete events. End each data block with a blank line.':
      '没有完整事件。每个数据块都需要以空行结束。',
    'Incomplete final block discarded.': '已忽略末尾不完整的数据块。',
    'Press Play or drag the playhead.': '点击播放或拖动进度条。',
    DISCONNECTED: '已断开',
    PLAYING: '播放中',
    'AT END': '已结束',
    PAUSED: '已暂停',
    Pause: '暂停',
    Resume: '继续',
    Replay: '重播',
    'No selected event': '尚未选中事件',
    'Pasted recording': '粘贴内容',
    'Text edited. Select Apply text to update playback.': '文本已编辑，点击“应用文本”更新回放。',
  }
  const toggle = document.getElementById('language')
  const url = new URL(location.href)
  const preference = url.searchParams.get('lang')
  let chinese =
    preference === 'zh' || (!preference && navigator.language?.toLowerCase().startsWith('zh'))
  const text = (en, zh) => (chinese ? (zh ?? (Object.hasOwn(labels, en) ? labels[en] : en)) : en)
  const slots = []
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    if (node.parentElement.closest('script,textarea,style,code,pre,noscript,svg')) continue
    const original = node.data
    const key = original.trim().replace(/\s+/g, ' ')
    if (!Object.hasOwn(labels, key)) continue
    // Preserve whitespace around inline code, labels and buttons.
    const zh =
      original.slice(0, original.indexOf(original.trim())) +
      labels[key] +
      original.slice(original.trimEnd().length)
    const target = node
    slots.push(() => {
      if (target.isConnected) target.data = chinese ? zh : original
    })
  }
  for (const el of document.querySelectorAll('[placeholder],[aria-label]')) {
    for (const attr of ['placeholder', 'aria-label']) {
      const original = el.getAttribute(attr)
      if (original && Object.hasOwn(labels, original))
        slots.push(() => el.setAttribute(attr, text(original)))
    }
  }
  function apply() {
    document.documentElement.lang = chinese ? 'zh-CN' : 'en'
    toggle.textContent = chinese ? 'English' : '中文'
    toggle.lang = chinese ? 'en' : 'zh-CN'
    for (const change of slots) change()
  }
  let refresh = () => {}
  toggle.onclick = () => {
    chinese = !chinese
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      url.searchParams.set('lang', chinese ? 'zh' : 'en')
      try {
        history.replaceState(null, '', url)
      } catch {}
    }
    apply()
    refresh()
  }
  apply()
  return {
    text,
    onChange(handler) {
      refresh = handler
    },
  }
})()
