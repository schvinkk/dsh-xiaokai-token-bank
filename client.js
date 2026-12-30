// Client half of @schvinkk/dsh-xiaokai-token-bank.
// Renders a settings panel on the bundle's detail page.
window.__ModuleLoader__.load({
  id: '@schvinkk/dsh-xiaokai-token-bank',
  factory: (require) => {
    const React = require('react')
    const { useEffect, useState, useCallback } = React
    const h = React.createElement
    const NS = 'modelGateway'

    const en = {
      title: 'Model Gateway', desc: 'Use DSH models from other AI apps',
      status: 'Status', online: 'Running', offline: 'Not reachable',
      gateway: 'OpenAI Base URL', apiKey: 'API Key', lan: 'LAN address',
      models: 'Available models', efforts: 'Reasoning levels',
      copyOpenAI: 'Copy OpenAI config', copyAnthropic: 'Copy Anthropic config',
      copied: 'Copied!', copy: 'Copy', notSet: 'Not set',
      howto: 'Paste this into another AI app that supports custom OpenAI / Anthropic API.',
      keyHint: 'On this computer the full key is shown and copied. On remote devices it stays masked.',
      lanHint: 'LAN mode is on: devices on the same Wi-Fi can connect.',
      local: 'This device (127.0.0.1)', lanOnly: 'LAN / same Wi-Fi', copyLocal: 'Copy local config', copyLan: 'Copy LAN config', refresh: 'Refresh', regen: 'Regenerate key', setKey: 'Set key manually', keySet: 'Key updated', keyFail: 'Failed to update key', usage: 'Token usage (last 7 days)', calls: 'Requests', tokens: 'Tokens', bySource: 'By source', byModel: 'By model', noUsage: 'No usage yet',
      contribute: 'Share models to public relay', contributeDesc: 'Off by default. Turn on only if you agree to share your configured models to the public relay so others can call them. Your machine must stay on.', contributeOn: 'Sharing is ON', contributeOff: 'Sharing is OFF', turnOn: 'Turn on sharing', turnOff: 'Turn off sharing', relaySite: 'Open relay console', contributeWarn: 'Only share models you are allowed to share.',
    }
    const zh = {
      title: '模型网关', desc: '把 DSH 的模型提供给其它 AI 软件使用',
      status: '状态', online: '运行中', offline: '无法连接',
      gateway: 'OpenAI 接口地址', apiKey: 'API Key', lan: '局域网地址',
      models: '可用模型数', efforts: '思考强度档位',
      copyOpenAI: '复制 OpenAI 配置', copyAnthropic: '复制 Anthropic 配置',
      copied: '已复制!', copy: '复制', notSet: '未设置',
      howto: '把配置粘贴到支持自定义 OpenAI / Anthropic 接口的其它 AI 软件即可。',
      keyHint: '本机可查看并复制完整 Key；局域网设备上只显示脱敏形式。',
      lanHint: '已开启局域网模式：同一 WiFi 下的设备都能连接。',
      local: '本机 (127.0.0.1)', lanOnly: '局域网 / 同一 WiFi', copyLocal: '复制本机配置', copyLan: '复制局域网配置', refresh: '刷新', regen: '重新生成 Key', setKey: '手动设置 Key', keySet: 'Key 已更新', keyFail: '更新 Key 失败', usage: 'Token 用量（近 7 天）', calls: '请求数', tokens: 'Token 数', bySource: '按来源', byModel: '按模型', noUsage: '暂无用量',
      contribute: '贡献模型到公网中转站', contributeDesc: '默认关闭。只有你主动开启后，才会把你配置的模型上传到公网中转站给别人调用；开启期间你的电脑需要保持开机。', contributeOn: '已开启贡献', contributeOff: '未开启贡献', turnOn: '开启贡献', turnOff: '关闭贡献', relaySite: '打开中转站控制台', contributeWarn: '只贡献你有权分享的模型。',
    }

    const NS2 = 'modelGatewaySidebar'


    let RELAY_SITE = window.__XKB_RELAY_SITE__ || 'https://schvinkk.github.io/xiaokai-useful-box/#/llmproxy'
    let RELAY_API = window.__XKB_RELAY_API__ || 'https://kcbnsjcrhnekkltdxuhi.supabase.co/functions/v1/ai-auth'

    const en2 = {
      title: 'Model Gateway', subtitle: 'Local gateway & public relay',
      status: 'Gateway', online: 'Running', offline: 'Not reachable',
      local: 'This device', lan: 'LAN address',
      apiKey: 'API Key', copy: 'Copy', copied: 'Copied',
      contribute: 'Share my models to the public relay',
      contributeDesc: 'Off by default. When on, the models configured in this DSH are published to the public relay so other registered users can call them. Your computer must stay on.',
      contributeOn: 'Sharing enabled', contributeOff: 'Sharing disabled',
      turnOn: 'Enable sharing', turnOff: 'Disable',
      relayAccount: 'Relay account', signedInAs: 'Signed in as', signedOut: 'Not signed in',
      username: 'Username', password: 'Password', email: 'Email',
      login: 'Sign in', register: 'Register', logout: 'Sign out',
      balance: 'Balance', usage: 'Usage (7 days)', calls: 'Requests', tokens: 'Tokens',
      models: 'Models', modelCount: 'published models', communityModels: 'available in relay',
      openConsole: 'Open relay console',
      contributeWarn: 'Only share models you are allowed to share.',
      terms: 'I agree to the terms: for study and personal testing only.',
      refresh: 'Refresh',
    }
    const zh2 = {
      title: '模型网关', subtitle: '本机网关与公网中转',
      status: '网关', online: '运行中', offline: '无法连接',
      local: '本机地址', lan: '局域网地址',
      apiKey: 'API Key', copy: '复制', copied: '已复制',
      contribute: '把我的模型贡献到公网中转站',
      contributeDesc: '默认关闭。开启后，本 DSH 里配置的模型会发布到公网中转站，其他已注册用户即可调用。期间你的电脑需要保持开机。',
      contributeOn: '已开启贡献', contributeOff: '未开启贡献',
      turnOn: '开启贡献', turnOff: '关闭贡献',
      relayAccount: '中转站账号', signedInAs: '已登录', signedOut: '未登录',
      username: '用户名', password: '密码', email: '邮箱',
      login: '登录', register: '注册', logout: '退出登录',
      balance: '余额', usage: '用量（近 7 天）', calls: '请求数', tokens: 'Token 数',
      models: '模型', modelCount: '已贡献模型', communityModels: '中转站可用',
      openConsole: '打开中转站控制台',
      contributeWarn: '只贡献你有权分享的模型。',
      terms: '我已阅读并同意服务条款：仅供学习研究使用。',
      refresh: '刷新',
    }

    const host = () => window.location.hostname || '127.0.0.1'
    const gw = (p) => 'http://' + host() + ':8787' + p
    const relayKey = () => { try { return localStorage.getItem('proxy_key') || '' } catch (e) { return '' } }
    const relayUser = () => { try { return localStorage.getItem('proxy_user') || '' } catch (e) { return '' } }

    async function relayApi(path, body, method, key) {
      const headers = { 'Content-Type': 'application/json' }
      const k = key || relayKey()
      if (k) headers.Authorization = 'Bearer ' + k
      try {
        const r = await fetch(RELAY_API + path, {
          method: method || (body !== undefined ? 'POST' : 'GET'),
          headers, body: body !== undefined ? JSON.stringify(body) : undefined,
        })
        const t = await r.text()
        let d; try { d = JSON.parse(t) } catch (e) { d = { raw: t } }
        return { ok: r.ok, status: r.status, data: d }
      } catch (e) {
        return { ok: false, status: 0, data: { detail: '网络错误，无法连接服务' } }
      }
    }

    function RelayPanel(props) {
      const t = props.t || ((k) => (zh2[k] || k))
      const [info, setInfo] = useState(null)
      const [usage, setUsage] = useState(null)
      const [copied, setCopied] = useState('')
      const [msg, setMsg] = useState('')
      const [busy, setBusy] = useState(false)
      const [mode, setMode] = useState('login')
      const [user, setUser] = useState(relayUser())
      const [balance, setBalance] = useState(null)

      const loadLocal = useCallback(async () => {
        try {
          const r = await fetch(gw('/info'))
          if (r.ok) {
            const data = await r.json()
            if (data.relayUrl) RELAY_API = String(data.relayUrl).replace(/\/+$/, '')
            if (data.relaySiteUrl) RELAY_SITE = String(data.relaySiteUrl)
            setInfo(data)
          }
        } catch (e) { setInfo(null) }
        try {
          const r = await fetch(gw('/info/usage?days=7'))
          if (r.ok) setUsage(await r.json())
        } catch (e) { setUsage(null) }
      }, [])

      const loadRelay = useCallback(async () => {
        const res = await relayApi('/health', undefined, 'GET')
        if (res.ok && res.data) {
          const up = (res.data.upstreams || []).filter((u) => u.reachable).map((u) => u.name)
          setMsg(up.length ? '' : t('offline'))
        }
        if (relayKey()) {
          const b = await relayApi('/auth/balance', undefined, 'GET')
          if (b.ok) setBalance(Number(b.data.balance || 0))
          const m = await relayApi('/v1/models', undefined, 'GET')
          if (m.ok && m.data && m.data.data) setMsg('')
        }
      }, [t])

      useEffect(() => {
        loadLocal(); loadRelay()
        const id = setInterval(loadLocal, 8000)
        const id2 = setInterval(loadRelay, 30000)
        return () => { clearInterval(id); clearInterval(id2) }
      }, [loadLocal, loadRelay])

      async function copy(text, which) {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(which); setTimeout(() => setCopied(''), 1500)
        } catch (e) { /* clipboard blocked */ }
      }

      async function toggleShare(enabled) {
        setBusy(true)
        try {
          const r = await fetch(gw('/info/contribute'), {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled }),
          })
          if (!r.ok) throw new Error('HTTP ' + r.status)
          const d = await r.json()
          setInfo((prev) => (prev ? { ...prev, contributeEnabled: !!d.enabled, contributeTokenSet: !!d.tokenSet } : prev))
        } catch (e) {
          setMsg(String(e.message || e))
        } finally { setBusy(false) }
      }

      async function submit() {
        const uname = (document.getElementById('sbRUser') || {}).value || ''
        const pass = (document.getElementById('sbRPass') || {}).value || ''
        const mail = (document.getElementById('sbREmail') || {}).value || ''
        if (!uname.trim() || !pass) { setMsg(t('username') + ' / ' + t('password')); return }
        setBusy(true)
        const body = mode === 'register'
          ? { username: uname.trim(), email: mail.trim(), password: pass, accept_terms: true }
          : { username: uname.trim(), password: pass }
        const res = await relayApi('/auth/' + mode, body, 'POST', '')
        setBusy(false)
        const relayToken = res.data && (res.data.access_token || res.data.api_key)
        if (res.ok && relayToken) {
          try {
            // v2: 登录返回 7 天会话令牌 access_token（不再轮换 API Key），优先保存会话令牌；
            // 仍写入 proxy_key 以兼容旧版读取逻辑，v2 服务端两种令牌都接受。
            localStorage.setItem('proxy_key', relayToken)
            if (res.data.access_token) localStorage.setItem('proxy_token', res.data.access_token)
            localStorage.setItem('proxy_user', res.data.username || uname.trim())
          } catch (e) { /* storage blocked */ }
          setUser(res.data.username || uname.trim())
          setMsg(res.data.balance !== undefined ? '余额 ' + Number(res.data.balance).toFixed(2) + ' 元' : 'OK')
          loadRelay()
        } else {
          setMsg((res.data && res.data.detail) ? String(res.data.detail) : (mode === 'register' ? '注册失败' : '登录失败'))
        }
      }

      function signOut() {
        const k = relayKey()
        if (k) relayApi('/auth/logout', {}, 'POST', k)
        try { localStorage.removeItem('proxy_key'); localStorage.removeItem('proxy_token'); localStorage.removeItem('proxy_user'); localStorage.removeItem('proxy_uid') } catch (e) {}
        setUser(''); setBalance(null); setMsg('')
      }

      const box = { border: '0.5px solid var(--dsw-alias-border-l4)', borderRadius: 'var(--dsw-radius-md)', padding: '12px', marginBottom: '10px' }
      const row = { display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '12px', padding: '3px 0' }
      const label = { color: 'var(--dsw-alias-label-secondary)', minWidth: '92px' }
      const val = { wordBreak: 'break-all', fontFamily: 'monospace', textAlign: 'right', flex: '1' }
      const btn = {
        cursor: 'pointer', font: 'inherit', background: 'var(--dsw-alias-interactive-bg-hover)',
        color: 'var(--dsw-alias-label-primary)', border: '0.5px solid var(--dsw-alias-border-l4)',
        borderRadius: 'var(--dsw-radius-md)', padding: '4px 10px', fontSize: '12px',
      }
      const primaryBtn = { ...btn, background: 'var(--dsw-alias-interactive-fg-primary, #2563eb)', color: '#fff' }
      const input = {
        width: '100%', boxSizing: 'border-box', padding: '6px 8px', marginBottom: '6px',
        border: '0.5px solid var(--dsw-alias-border-l4)', borderRadius: '8px',
        background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)',
        fontSize: '12px', fontFamily: 'inherit',
      }

      const shareOn = info && info.contributeEnabled
      const localBase = (info && info.localBaseUrl) ? info.localBaseUrl : 'http://127.0.0.1:8787/v1'
      const lanBase = (info && info.lanBaseUrl) ? info.lanBaseUrl : localBase

      return h('div', { style: { padding: '14px', color: 'var(--dsw-alias-label-primary)', fontSize: '13px' } },
        h('div', { style: { marginBottom: '12px' } },
          h('div', { style: { fontSize: '15px', fontWeight: 700 } }, t('title')),
          h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px' } }, t('subtitle')),
        ),

        // ---- local gateway ----
        h('div', { style: box },
          h('div', { style: { fontWeight: 600, marginBottom: '6px', fontSize: '13px' } }, t('status')),
          h('div', { style: row }, h('span', { style: label }, t('status')),
            h('span', { style: val }, info ? t('online') : t('offline'))),
          h('div', { style: row }, h('span', { style: label }, t('local')),
            h('span', { style: val }, localBase),
            h('button', { type: 'button', style: btn, onClick: () => copy(localBase, 'local') },
              copied === 'local' ? t('copied') : t('copy'))),
          h('div', { style: row }, h('span', { style: label }, t('lan')),
            h('span', { style: val }, lanBase)),
          h('div', { style: row }, h('span', { style: label }, t('apiKey')),
            h('span', { style: val },
              info && info.trusted && info.apiKey ? info.apiKey : (info && info.maskedKey) ? info.maskedKey : '—'),
            info && info.trusted && info.apiKey
              ? h('button', { type: 'button', style: btn, onClick: () => copy(info.apiKey, 'key') },
                  copied === 'key' ? t('copied') : t('copy'))
              : null),
          h('div', { style: row }, h('span', { style: label }, t('modelCount')),
            h('span', { style: val }, info ? String(info.modelCount) : '—')),
        ),

        // ---- contribute switch ----
        h('div', { style: box },
          h('div', { style: { fontWeight: 600, marginBottom: '4px', fontSize: '13px' } }, t('contribute')),
          h('p', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px', lineHeight: '18px', margin: '0 0 6px' } }, t('contributeDesc')),
          h('p', { style: { color: 'var(--dsw-alias-state-error, #d93025)', fontSize: '12px', margin: '0 0 8px' } }, t('contributeWarn')),
          h('div', { style: row },
            h('span', { style: label }, ''),
            h('span', { style: { ...val, color: shareOn ? 'var(--dsw-alias-state-success, #16a34a)' : 'var(--dsw-alias-label-secondary)' } },
              shareOn ? t('contributeOn') : t('contributeOff'))),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' } },
            h('button', { type: 'button', disabled: busy || !info || !info.trusted || shareOn, style: primaryBtn, onClick: () => toggleShare(true) }, t('turnOn')),
            h('button', { type: 'button', disabled: busy || !info || !info.trusted || !shareOn, style: btn, onClick: () => toggleShare(false) }, t('turnOff')),
          ),
        ),

        // ---- relay account ----
        h('div', { style: box },
          h('div', { style: { fontWeight: 600, marginBottom: '6px', fontSize: '13px' } }, t('relayAccount')),
          user
            ? h('div', null,
                h('div', { style: row }, h('span', { style: label }, t('signedInAs')), h('span', { style: val }, user)),
                h('div', { style: row }, h('span', { style: label }, t('balance')),
                  h('span', { style: val }, balance === null ? '—' : balance.toFixed(2) + ' 元')),
                h('button', { type: 'button', style: btn, onClick: signOut }, t('logout')),
              )
            : h('div', null,
                h('div', { style: { display: 'flex', gap: '6px', marginBottom: '8px' } },
                  h('button', { type: 'button', style: mode === 'login' ? primaryBtn : btn, onClick: () => setMode('login') }, t('login')),
                  h('button', { type: 'button', style: mode === 'register' ? primaryBtn : btn, onClick: () => setMode('register') }, t('register')),
                ),
                h('input', { id: 'sbRUser', style: input, placeholder: t('username'), autoComplete: 'username' }),
                mode === 'register'
                  ? h('input', { id: 'sbREmail', style: input, placeholder: t('email'), type: 'email', autoComplete: 'email' })
                  : null,
                h('input', { id: 'sbRPass', style: input, placeholder: t('password'), type: 'password', autoComplete: 'current-password' }),
                h('button', { type: 'button', disabled: busy, style: primaryBtn, onClick: submit }, mode === 'register' ? t('register') : t('login')),
              ),
          msg ? h('div', { style: { marginTop: '8px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, msg) : null,
        ),

        // ---- usage ----
        h('div', { style: box },
          h('div', { style: { fontWeight: 600, marginBottom: '6px', fontSize: '13px' } }, t('usage')),
          h('div', { style: row }, h('span', { style: label }, t('calls')),
            h('span', { style: val }, usage ? String(usage.totalRequests) : '—')),
          h('div', { style: row }, h('span', { style: label }, t('tokens')),
            h('span', { style: val }, usage ? String(usage.totalTokens) : '—')),
        ),

        h('a', { href: RELAY_SITE, target: '_blank', rel: 'noreferrer',
                 style: { color: 'var(--dsw-alias-interactive-fg-primary, #2563eb)', fontSize: '13px' } }, t('openConsole')),
        h('div', { style: { marginTop: '10px' } },
          h('button', { type: 'button', style: btn, onClick: () => { loadLocal(); loadRelay() } }, t('refresh'))),
      )
    }

    function PanelIcon(props) {
        const size = (props && props.size) || 18
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: '1.6', strokeLinecap: 'round', strokeLinejoin: 'round',
      },
        h('rect', { x: '3', y: '4', width: '18', height: '12', rx: '2' }),
        h('path', { d: 'M7 20h10M12 16v4' }),
      )
    }

    function apply(ctx) {
      if (ctx.effect && ctx.locale && ctx.locale.register) {
        ctx.effect(() => ctx.locale.register(NS2, { en: en2, zh: zh2 }), 'model-gateway: sidebar locale')
      }
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register({
          name: 'sidebar.panellist', id: 'model-gateway', order: 60, label: zh2.title,
        }, PanelIcon)
      )
      ctx.slots.inject('main', () =>
        ctx.slots.register({
          name: 'main', key: 'model-gateway',
        }, () => h(RelayPanel, {}))
      )
    }

    return { inject: ['slots', 'locale'], apply }

    function GatewayPanel(props) {
      const t = props.t || ((k) => (zh[k] || k))
      const [info, setInfo] = useState(null)
      const [copied, setCopied] = useState('')
      const [usage, setUsage] = useState(null)
      const [contribute, setContribute] = useState(null)

      const load = () => {
        const host = window.location.hostname || '127.0.0.1';
        fetch('http://' + host + ':8787/info')
          .then(r => r.ok ? r.json() : Promise.reject(r.status))
          .then(d => { setInfo(d); setContribute({ enabled: !!d.contributeEnabled, tokenSet: !!d.contributeTokenSet }); })
          .catch(() => setInfo(null))
      }
      const loadUsage = () => {
        const host = window.location.hostname || '127.0.0.1';
        fetch('http://' + host + ':8787/info/usage?days=7')
          .then(r => r.ok ? r.json() : Promise.reject(r.status))
          .then(setUsage)
          .catch(() => setUsage(null))
      }
      useEffect(() => { load(); loadUsage(); const id = setInterval(load, 5000); const uid = setInterval(loadUsage, 30000); return () => { clearInterval(id); clearInterval(uid) } }, [])

      async function copyText(text, which) {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(which)
          setTimeout(() => setCopied(''), 1600)
        } catch (e) { console.error('[model-gateway] clipboard', e) }
      }

      async function toggleContribute(enabled) {
        try {
          const host = window.location.hostname || '127.0.0.1';
          const r = await fetch('http://' + host + ':8787/info/contribute', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled }),
          });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          const d = await r.json();
          setContribute({ enabled: !!d.enabled, tokenSet: !!d.tokenSet });
        } catch (e) { console.error('[model-gateway] contribute', e); window.alert(t('keyFail')); }
      }

      async function changeKey(mode) {
        let key = null;
        if (mode === 'set') {
          key = window.prompt(t('setKey') + ' (>= 24 chars):', '');
          if (key === null) return;
        }
        try {
          const host = window.location.hostname || '127.0.0.1';
          const r = await fetch('http://' + host + ':8787/info/key', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode, ...(key ? { key } : {}) }),
          });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          setCopied('saved'); setTimeout(() => setCopied(''), 1600);
          load();
        } catch (e) { console.error('[model-gateway] changeKey', e); window.alert(t('keyFail')); }
      }

      const inline = { display: 'flex', gap: '12px', padding: '4px 0', lineHeight: '20px', alignItems: 'center' }
      const btn = {
        cursor: 'pointer', font: 'inherit', marginLeft: 'auto',
        background: 'var(--dsw-alias-interactive-bg-hover)',
        color: 'var(--dsw-alias-label-primary)',
        border: '0.5px solid var(--dsw-alias-border-l4)',
        borderRadius: 'var(--dsw-radius-md)', padding: '2px 10px',
      }
      const localBase = (info && info.localBaseUrl) ? info.localBaseUrl : ('http://127.0.0.1:8787/v1');
      const lanBase = (info && info.lanBaseUrl) ? info.lanBaseUrl : ('http://' + (window.location.hostname || '127.0.0.1') + ':8787/v1');
      const realKey = (info && info.apiKey) || '';
      const mkCfg = (b) => JSON.stringify({ base_url: b, api_key: realKey || 'YOUR_API_KEY', model: 'deepseek-account/deepseek-flash' }, null, 2);
      const localCfg = mkCfg(localBase);
      const lanCfg = mkCfg(lanBase);

      const rows = [
        [t('status'), info ? t('online') : t('offline')],
        [t('local'), localBase],
        [t('lanOnly'), lanBase],
        [t('apiKey'), info ? ((info.trusted && info.apiKey) ? info.apiKey : (info.maskedKey || t('notSet'))) : '—'],
        [t('models'), info ? String(info.modelCount) : '—'],
        [t('efforts'), info ? (info.reasoningEfforts || []).join(' / ') : '—'],
      ]

      return h('section', {
        style: {
          padding: '12px 16px', border: '0.5px solid var(--dsw-alias-border-l4)',
          borderRadius: 'var(--dsw-radius-md)', background: 'var(--dsw-alias-bg-base)',
          color: 'var(--dsw-alias-label-primary)', fontSize: '13px',
        },
      },
        h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '8px' } },
          h('h3', { style: { margin: '0', fontSize: '15px', fontWeight: 600 } }, t('title')),
          h('button', { type: 'button', onClick: load, style: { ...btn, marginLeft: 'auto' } }, t('refresh')),
        ),
        h('p', { style: { color: 'var(--dsw-alias-label-secondary)', margin: '4px 0 10px' } }, t('desc')),
        ...rows.map(([label, value]) =>
          h('div', { key: label, style: inline },
            h('span', { style: { color: 'var(--dsw-alias-label-secondary)', minWidth: 110 } }, label),
            h('span', { style: { wordBreak: 'break-all', fontFamily: 'monospace' } }, value),
            (label === t('apiKey') && info && info.trusted && info.apiKey)
              ? h('button', { type: 'button', onClick: () => copyText(info.apiKey, 'key'), style: btn }, copied === 'key' ? t('copied') : t('copy'))
              : null,
          )
        ),
        info && info.lanEnabled ? h('p', { style: { color: 'var(--dsw-alias-state-business-primary)', margin: '8px 0 0' } }, t('lanHint')) : null,
        h('p', { style: { color: 'var(--dsw-alias-label-caption)', margin: '8px 0' } }, t('howto')),
        h('p', { style: { color: 'var(--dsw-alias-label-caption)', margin: '0 0 10px' } }, t('keyHint')),
        (info && info.trusted) ? h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' } },
          h('button', { type: 'button', onClick: () => changeKey('regenerate'), style: btn }, t('regen')),
          h('button', { type: 'button', onClick: () => changeKey('set'), style: btn }, t('setKey')),
        ) : null,
        h('div', { style: { marginTop: '12px', paddingTop: '10px', borderTop: '0.5px solid var(--dsw-alias-border-l4)' } },
          h('h4', { style: { margin: '0 0 6px', fontSize: '13px', fontWeight: 600 } }, t('usage')),
          usage && usage.totalRequests > 0
            ? h('div', { style: { fontSize: '12px', lineHeight: '20px' } },
                h('div', {}, t('calls') + ': ' + usage.totalRequests + ' | ' + t('tokens') + ': ' + usage.totalTokens),
                h('div', {}, t('bySource') + ': ' + Object.entries(usage.bySource || {}).map(([k, v]) => k + ' ' + v.tokens).join(' / ')),
                h('div', {}, t('byModel') + ': ' + Object.entries(usage.byModel || {}).slice(0, 5).map(([k, v]) => k.split('/').pop() + ' ' + v.tokens).join(' / ')),
              )
            : h('div', { style: { color: 'var(--dsw-alias-label-caption)', fontSize: '12px' } }, t('noUsage')),
        ),
        h('div', { style: { marginTop: '12px', paddingTop: '10px', borderTop: '0.5px solid var(--dsw-alias-border-l4)' } },
          h('h4', { style: { margin: '0 0 6px', fontSize: '13px', fontWeight: 600 } }, t('contribute')),
          h('p', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px', lineHeight: '18px', margin: '0 0 8px' } }, t('contributeDesc')),
          h('p', { style: { color: 'var(--dsw-alias-state-error, #d93025)', fontSize: '12px', margin: '0 0 8px' } }, t('contributeWarn')),
          h('p', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px', margin: '0 0 8px' } },
            contribute && contribute.enabled ? t('contributeOn') : t('contributeOff')),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' } },
            h('button', { type: 'button', disabled: !info || !info.trusted || (contribute && contribute.enabled), onClick: () => toggleContribute(true), style: btn }, t('turnOn')),
            h('button', { type: 'button', disabled: !info || !info.trusted || !(contribute && contribute.enabled), onClick: () => toggleContribute(false), style: btn }, t('turnOff')),
          ),
          h('a', { href: 'https://xiaokai-useful-box.us.ci/#/llmproxy', target: '_blank', rel: 'noreferrer',
                   style: { color: 'var(--dsw-alias-interactive-fg-primary, #2563eb)', fontSize: '12px' } }, t('relaySite')),
        ),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          h('button', { type: 'button', onClick: () => copyText(localCfg, 'loc'), style: btn }, copied === 'loc' ? t('copied') : t('copyLocal')),
          h('button', { type: 'button', onClick: () => copyText(lanCfg, 'lan'), style: btn }, copied === 'lan' ? t('copied') : t('copyLan')),
        ),
      )
    }

    function apply(ctx) {
      if (ctx.effect && ctx.locale && ctx.locale.register) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'model-gateway: locale')
        ctx.effect(() => ctx.locale.register(NS2, { en: en2, zh: zh2 }), 'model-gateway: sidebar locale')
      }
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register({
          name: 'sidebar.panellist', id: 'model-gateway', order: 60, label: zh2.title,
        }, PanelIcon)
      )
      ctx.slots.inject('main', () =>
        ctx.slots.register({
          name: 'main', key: 'model-gateway',
        }, () => h(RelayPanel, {}))
      )
      ctx.slots.inject('plugins.bundle.config', () =>
        ctx.slots.register({
          name: 'plugins.bundle.config',
          key: '@schvinkk/dsh-xiaokai-token-bank',
          locale: NS,
        }, GatewayPanel)
      )
    }

    return { inject: ['slots', 'locale'], apply }
  },
})
