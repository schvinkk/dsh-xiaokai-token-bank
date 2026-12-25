// Client half of @schvinkk/dsh-xiaokai-token-bank.
// Renders a settings panel on the bundle's detail page.
window.__ModuleLoader__.load({
  id: '@schvinkk/dsh-xiaokai-token-bank',
  factory: (require) => {
    const React = require('react')
    const { useEffect, useState } = React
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
      account: 'Relay account', accountDesc: 'Register or sign in to the xiaokai website relay. Once signed in, this gateway forwards model calls to the online relay with your quota; sign out to use local DSH models.', accountLogin: 'Sign in', accountRegister: 'Register', accountUser: 'Username', accountPass: 'Password', accountEmail: 'Email (optional)', accountSubmitLogin: 'Sign in', accountSubmitRegister: 'Create account', accountSignin: 'Daily check-in', accountLogout: 'Sign out', accountBalance: 'Balance', accountStatusOn: 'Online relay active', accountStatusLocal: 'Using local DSH models', accountBusy: 'Working…', accountNeedLogin: 'Not signed in', accountRegisterHint: 'Same account as the website relay. Password is only sent to the relay over HTTPS.', accountCheckinDone: 'Check-in done', accountSigninFail: 'Check-in failed', accountAuthFail: 'Sign in / register failed',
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
      account: '中转站账号', accountDesc: '注册或登录小K网站中转站。登录后，本网关会用你的额度把模型请求转发到线上中转站；退出后仍使用本机 DSH 模型。', accountLogin: '登录', accountRegister: '注册', accountUser: '用户名', accountPass: '密码', accountEmail: '邮箱（可选）', accountSubmitLogin: '登录', accountSubmitRegister: '注册并登录', accountSignin: '每日签到', accountLogout: '退出登录', accountBalance: '余额', accountStatusOn: '线上中转站已生效', accountStatusLocal: '当前使用本机 DSH 模型', accountBusy: '处理中…', accountNeedLogin: '未登录', accountRegisterHint: '与网站中转站是同一套账号；密码仅经 HTTPS 发送到中转站。', accountCheckinDone: '签到成功', accountSigninFail: '签到失败', accountAuthFail: '登录/注册失败',
    }

    function GatewayPanel(props) {
      const t = props.t || ((k) => (zh[k] || k))
      const [info, setInfo] = useState(null)
      const [copied, setCopied] = useState('')
      const [usage, setUsage] = useState(null)
      const [contribute, setContribute] = useState(null)
      const [account, setAccount] = useState(null)
      const [authTab, setAuthTab] = useState('login')
      const [form, setForm] = useState({ username: '', password: '', email: '' })
      const [accountBusy, setAccountBusy] = useState(false)
      const [accountMsg, setAccountMsg] = useState('')

      const host = () => window.location.hostname || '127.0.0.1'
      const accountUrl = (p) => 'http://' + host() + ':8787' + p

      const loadAccount = () => {
        fetch(accountUrl('/info/account'))
          .then(r => r.ok ? r.json() : Promise.reject(r.status))
          .then(setAccount)
          .catch(() => setAccount(null))
      }
      const setField = (k, v) => setForm(f => ({ ...f, [k]: v }))

      async function submitAuth() {
        if (accountBusy) return
        setAccountBusy(true); setAccountMsg('')
        try {
          const path = authTab === 'register' ? '/info/account/register' : '/info/account/login'
          const body = authTab === 'register'
            ? { username: form.username, password: form.password, email: form.email }
            : { username: form.username, password: form.password }
          const r = await fetch(accountUrl(path), {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
          })
          const d = await r.json().catch(() => ({}))
          if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status))
          setAccountMsg('')
          setForm({ username: '', password: '', email: '' })
          loadAccount(); load()
        } catch (e) {
          setAccountMsg((e && e.message) || t('accountAuthFail'))
        } finally { setAccountBusy(false) }
      }

      async function signinAccount() {
        if (accountBusy) return
        setAccountBusy(true); setAccountMsg('')
        try {
          const r = await fetch(accountUrl('/info/account/signin'), { method: 'POST' })
          const d = await r.json().catch(() => ({}))
          if (!r.ok) throw new Error(d.error || ('HTTP ' + r.status))
          setAccountMsg(d.message || t('accountCheckinDone'))
          loadAccount()
        } catch (e) { setAccountMsg((e && e.message) || t('accountSigninFail')) }
        finally { setAccountBusy(false) }
      }

      async function logoutAccount() {
        if (accountBusy) return
        setAccountBusy(true)
        try {
          await fetch(accountUrl('/info/account/logout'), { method: 'POST' })
          loadAccount(); load()
        } finally { setAccountBusy(false) }
      }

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
      useEffect(() => { load(); loadUsage(); loadAccount(); const id = setInterval(load, 5000); const uid = setInterval(loadUsage, 30000); const aid = setInterval(loadAccount, 30000); return () => { clearInterval(id); clearInterval(uid); clearInterval(aid) } }, [])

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

      const inputStyle = { width: '100%', boxSizing: 'border-box', padding: '6px 8px', margin: '3px 0', fontSize: '13px', borderRadius: 'var(--dsw-radius-md)', border: '0.5px solid var(--dsw-alias-border-l4)', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)' }

      const accountCard = h('div', { style: { marginTop: '12px', paddingTop: '10px', borderTop: '0.5px solid var(--dsw-alias-border-l4)' } },
        h('h4', { style: { margin: '0 0 6px', fontSize: '13px', fontWeight: 600 } }, t('account')),
        h('p', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: '12px', lineHeight: '18px', margin: '0 0 8px' } }, t('accountDesc')),
        account && account.configured ? h('div', null,
          h('div', { style: { fontSize: '12px', lineHeight: '20px' } },
            h('div', null, (account.username || '') + ' · ' + t('accountBalance') + ': ' + (account.account && account.account.balance != null ? account.account.balance : '—')),
            h('div', { style: { color: account.active ? 'var(--dsw-alias-state-success, #1a7f37)' : 'var(--dsw-alias-label-secondary)' } },
              account.active ? t('accountStatusOn') : t('accountStatusLocal'))),
          accountMsg ? h('div', { style: { fontSize: '12px', margin: '4px 0', color: 'var(--dsw-alias-label-secondary)' } }, accountMsg) : null,
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' } },
            h('button', { type: 'button', disabled: accountBusy, onClick: signinAccount, style: btn }, t('accountSignin')),
            h('button', { type: 'button', disabled: accountBusy, onClick: logoutAccount, style: btn }, t('accountLogout')))
        ) : h('div', null,
          h('div', { style: { display: 'flex', gap: '8px', marginBottom: '6px' } },
            h('button', { type: 'button', onClick: () => setAuthTab('login'), style: { ...btn, marginLeft: 0, fontWeight: authTab === 'login' ? 600 : 400 } }, t('accountLogin')),
            h('button', { type: 'button', onClick: () => setAuthTab('register'), style: { ...btn, marginLeft: 0, fontWeight: authTab === 'register' ? 600 : 400 } }, t('accountRegister'))),
          h('input', { value: form.username, placeholder: t('accountUser'), autoComplete: 'username', onChange: e => setField('username', e.target.value), style: inputStyle }),
          h('input', { value: form.password, type: 'password', placeholder: t('accountPass'), autoComplete: authTab === 'register' ? 'new-password' : 'current-password', onChange: e => setField('password', e.target.value), style: inputStyle }),
          authTab === 'register' ? h('input', { value: form.email, placeholder: t('accountEmail'), autoComplete: 'email', onChange: e => setField('email', e.target.value), style: inputStyle }) : null,
          accountMsg ? h('div', { style: { fontSize: '12px', color: 'var(--dsw-alias-state-error, #d93025)', margin: '2px 0 6px' } }, accountMsg) : null,
          h('button', { type: 'button', disabled: accountBusy, onClick: submitAuth, style: { ...btn, marginLeft: 0, width: '100%', padding: '6px 10px' } }, accountBusy ? t('accountBusy') : (authTab === 'register' ? t('accountSubmitRegister') : t('accountSubmitLogin'))),
          h('p', { style: { color: 'var(--dsw-alias-label-caption)', fontSize: '11px', lineHeight: '16px', margin: '6px 0 0' } }, t('accountRegisterHint'))
        )
      )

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
        accountCard,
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
      }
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
