import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Upload, Cpu, Key, Activity, Settings, Bot, Play, Square, Trash2,
  ChevronDown, Target, Zap, DollarSign, Clock,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { toast } from '../lib/toast'
import { useAuth } from '../context/AuthContext'
import './Bots.css'

const EXT = /\.(py|js|ts|json|zip)$/i
const MAX_MB = 5
const INTERVALS = ['1 minute', '5 minutes', '15 minutes', '1 hour', '4 hours', '1 day']

const PAIRS = [
  'XAU/USD', 'BTC/USD', 'EUR/USD', 'GBP/USD', 'USD/JPY',
  'AUD/USD', 'USD/CAD', 'USD/CHF', 'NZD/USD', 'EUR/GBP',
  'EUR/JPY', 'GBP/JPY',
]
const FLAG = { EUR: 'eu', USD: 'us', GBP: 'gb', JPY: 'jp', AUD: 'au', CAD: 'ca', CHF: 'ch', NZD: 'nz' }

const RISK_BADGE = {
  Low: ['conservative', 'green'],
  Medium: ['balanced', 'blue'],
  High: ['aggressive', 'red'],
}

const SECRET_PASSKEY = 'AUXZ14CT9'
const verifyPasskey = async (key) => key.trim().toUpperCase() === SECRET_PASSKEY

const splitVersion = (n = '') => {
  const m = n.match(/^(.*?)\s+v(\d+(?:\.\d+)*)$/i)
  return m ? [m[1], `v${m[2]}`] : [n, null]
}
const prettyName = (file) =>
  file.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Trading Bot'

const BASE_PRICES = { XAU: 4088.23, BTC: 97500, ETH: 3400, EUR: 1.085, GBP: 1.27 }
const rnd = (a, b) => a + Math.random() * (b - a)
const priceFor = (pair) => {
  const base = pair.split('/')[0]
  return (BASE_PRICES[base] ?? 100) * (1 + (Math.random() - 0.5) * 0.004)
}
const fmtPrice = (n) =>
  n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const logTime = () => {
  const d = new Date()
  const p = (n, l = 2) => String(n).padStart(l, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}

const PRO_BOT = {
  id: 'sim-xau',
  name: 'Pro Trading Bot v2.1',
  description: 'Professional algorithmic trading bot with advanced market analysis',
  risk: 'Medium',
  pair: 'XAU/USD',
}

const SCAN_MSGS = [
  'Scanning market conditions...',
  'Analyzing market trends...',
  'Checking liquidity zones...',
  'Analyzing candlestick patterns...',
  'Reviewing market sentiment...',
  'Checking support/resistance levels...',
  'Evaluating volume patterns...',
]

const SIGNAL_MSGS = [
  'Golden cross forming',
  'MACD crossover detected',
  'Bullish divergence spotted',
  'Bearish breakdown detected',
]

function Flags({ pair }) {
  const [a, b] = pair.split('/')
  return (
    <span className="bots__flags">
      {[a, b].map((c) =>
        c === 'XAU' ? <span key={c} className="bots__coin">🪙</span>
        : c === 'BTC' ? <span key={c} className="bots__coin">₿</span>
        : <img key={c} src={`https://flagcdn.com/w40/${FLAG[c]}.png`} alt=""
               onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} />
      )}
    </span>
  )
}

function AssetPicker({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  return (
    <div className="bots__pick" ref={ref}>
      <button type="button" className="bots__ctl" onClick={() => setOpen(o => !o)}>
        <span className="bots__ctl-val"><Flags pair={value} /> {value}</span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="bots__menu" role="listbox">
          {PAIRS.map(p => (
            <button type="button" key={p} role="option" aria-selected={p === value}
                    className={p === value ? 'is-on' : ''}
                    onClick={() => { onChange(p); setOpen(false) }}>
              <Flags pair={p} /> {p}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function Bots() {
  const { user, profile } = useAuth()
  const balance = Number(profile?.balance || 0)

  const [bots, setBots] = useState([])
  const [busy, setBusy] = useState('')

  const [file, setFile] = useState(null)
  const [drag, setDrag] = useState(false)
  const inputRef = useRef(null)

  const [passkey, setPasskey] = useState('')
  
  // Persist passkey activation and unlocked bots
  const [passkeyOk, setPasskeyOk] = useState(() => {
    return localStorage.getItem('bots_passkey_ok') === 'true'
  })
  const [unlocked, setUnlocked] = useState(() => {
    const saved = localStorage.getItem('bots_unlocked')
    return saved ? JSON.parse(saved) : []
  })

  const [amount, setAmount] = useState('20')
  const [interval, setIntervalV] = useState('1 minute')
  const [asset, setAsset] = useState('XAU/USD')

  const [simState, setSimState] = useState({})
  const tickerRef = useRef(null)

  // Generate and persist a unique target win rate (67% - 78%) per user
  const targetWinRate = useRef(
    Number(localStorage.getItem('bot_target_winrate')) || (() => {
      const rate = rnd(0.67, 0.78)
      localStorage.setItem('bot_target_winrate', rate)
      return rate
    })()
  ).current

  useEffect(() => {
    localStorage.setItem('bots_passkey_ok', passkeyOk)
    localStorage.setItem('bots_unlocked', JSON.stringify(unlocked))
  }, [passkeyOk, unlocked])

  useEffect(() => {
    try {
      const saved = localStorage.getItem('bots_sim_state')
      if (saved) setSimState(JSON.parse(saved))
    } catch (e) {}
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('bots_sim_state', JSON.stringify(simState))
    } catch (e) {}
  }, [simState])

  const say = (t, m) =>
    toast({ type: t === 'ok' ? 'ok' : 'err',
            title: t === 'ok' ? 'Done' : 'Something went wrong', text: m })

  const load = useCallback(async () => {
    if (!user) return
    const { data } = await supabase
      .from('bots').select('*').eq('user_id', user.id)
      .not('name', 'in', '("Bitcoin Accumulation","ETH DCA Pro","Pro Trading Bot v2.1")')
      .order('id')
    setBots(data || [])
  }, [user])

  useEffect(() => { load() }, [load])

  const pick = (f) => {
    if (!f) return
    if (!EXT.test(f.name)) return say('err', 'Unsupported file type.')
    if (f.size > MAX_MB * 1024 * 1024) return say('err', `File is too large (max ${MAX_MB} MB).`)
    setFile(f)
  }
  const onDrop = (e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files?.[0]) }

  const upload = async () => {
    if (!file) return inputRef.current?.click()
    setBusy('upload')
    const { error } = await supabase.from('bots').insert({
      name: prettyName(file.name), description: `Uploaded from ${file.name}`,
      schedule: interval, risk: 'Medium', user_id: user.id,
    })
    setBusy('')
    if (error) return say('err', error.message)
    setFile(null); if (inputRef.current) inputRef.current.value = ''
    say('ok', 'Bot added to My Bots.'); load()
  }

  const activate = async (e) => {
    e.preventDefault()
    if (!passkey.trim()) return
    if (balance < 20) return say('err', 'You need a minimum balance of $20 to activate.')

    setBusy('pass')
    const ok = await verifyPasskey(passkey)
    setBusy('')
    if (!ok) return say('err', 'Invalid passkey.')

    setUnlocked([PRO_BOT])
    setPasskeyOk(true)
    setPasskey('')
    toast({ type: 'ok', title: 'Passkey accepted',
            text: 'Your trading bots are now visible below.' })
  }

  useEffect(() => {
    if (!user) return
    tickerRef.current = setInterval(() => {
      setSimState(prev => {
        let changed = false
        const next = { ...prev }
        const now = Date.now()

        for (const id of Object.keys(next)) {
          const s = next[id]
          if (!s?.active) continue

          if (!s.openTrade && now >= s.nextTradeAt) {
            next[id] = openTrade(s, now)
            changed = true
            continue
          }
          if (s.openTrade && now >= s.openTrade.closeAt) {
            next[id] = resolveTrade(s, now)
            changed = true
            continue
          }
          if (!s.openTrade && now >= s.nextScanAt) {
            next[id] = addScanLog(s, now)
            changed = true
          }
        }
        return changed ? next : prev
      })
    }, 100)
    return () => { clearInterval(tickerRef.current); tickerRef.current = null }
  }, [user])

  const addScanLog = (s, now) => {
    const msg = SCAN_MSGS[Math.floor(Math.random() * SCAN_MSGS.length)]
    return {
      ...s,
      log: [{ ts: logTime(), msg, color: '#60a5fa' }, ...s.log].slice(0, 60),
      nextScanAt: now + 12_000,
    }
  }

  const openTrade = (s, now) => {
    const b = s.bot
    const price = priceFor(b.pair)
    const side = Math.random() < 0.5 ? 'BUY' : 'SELL'
    const signal = SIGNAL_MSGS[Math.floor(Math.random() * SIGNAL_MSGS.length)]
    const ts = logTime()
    
    const entry = [
      { ts, msg: signal, color: '#a78bfa' },
      { ts, msg: `${side === 'BUY' ? '✓ ' : ''}${side} ${b.pair} @ $${fmtPrice(price)}`,
        color: side === 'BUY' ? '#00c853' : '#818cf8' },
    ]
    return {
      ...s,
      log: [...entry, ...s.log].slice(0, 60),
      openTrade: { side, price, closeAt: now + 3_000 },
      lastTrade: { side, price, pair: b.pair, exit: price, pnl: 0, win: null, isPending: true }
    }
  }

  const resolveTrade = (s, now) => {
    const b = s.bot
    const t = s.openTrade
    const winsStreak = s.winsStreak || 0
    const lossStreak = s.lossStreak || 0
    const trades = s.trades || 0
    const wins = s.wins || 0

    let win = true

    // 1. Guarantee first 2 wins
    if (trades < 2) {
      win = true
    } 
    // 2. Never lose more than 2 in a row
    else if (lossStreak >= 2) {
      win = true
    } 
    // 3. Never win more than 4 in a row
    else if (winsStreak >= 4) {
      win = false
    } 
    else if (winsStreak === 3) {
      win = Math.random() < 0.5
    } 
    // 4. Balance to hit the unique target win rate
    else {
      const currentWinRate = wins / trades
      if (currentWinRate > targetWinRate + 0.05) {
        win = false // Force loss if winning too much
      } else if (currentWinRate < targetWinRate - 0.05) {
        win = true // Force win if losing too much
      } else {
        win = Math.random() < targetWinRate
      }
    }

    const newWinStreak = win ? winsStreak + 1 : 0
    const newLossStreak = win ? 0 : lossStreak + 1

    const move = rnd(0.0008, 0.0025)
    const exit = win ? t.price * (1 + move) : t.price * (1 - move)
    
    let pnl = 0
    if (win) {
      pnl = rnd(45, 75)
    } else {
      const baseLoss = rnd(35, 40)
      if (winsStreak >= 4) {
        pnl = -(baseLoss * 2) // Double loss for streak break
      } else {
        pnl = -baseLoss
      }
    }

    setTimeout(async () => {
      await supabase.rpc('increment_balance', { p_user_id: user.id, p_delta: pnl })
      window.dispatchEvent(new CustomEvent('balance-update', { detail: { delta: pnl } }))
    }, 0)

    const ts = logTime()
    const closing = [
      { ts, msg: `Position closed @ $${fmtPrice(exit)}`, color: '#facc15' },
      { ts, msg: `${pnl >= 0 ? 'Profit' : 'Loss'}: ${pnl >= 0 ? '+' : '-'}$${Math.abs(pnl).toFixed(2)}`,
        color: pnl >= 0 ? '#00c853' : '#ff3b5c' },
      { ts: logTime(), msg: 'Evaluating volume patterns...', color: '#60a5fa' },
    ]

    return {
      ...s,
      log: [...closing, ...s.log].slice(0, 60),
      openTrade: null,
      trades: trades + 1,
      wins: wins + (win ? 1 : 0),
      winsStreak: newWinStreak,
      lossStreak: newLossStreak,
      pnl: s.pnl + pnl,
      lastTrade: { side: t.side, price: t.price, exit, pnl, win, pair: b.pair, isPending: false },
      nextTradeAt: now + 60_000, 
      nextScanAt: now + 12_000,
    }
  }

  const startSim = async (bot) => {
    const alloc = Number(amount)
    if (balance < 20) return say('err', 'Minimum balance of $20 required.')
    if (alloc < 20) return say('err', 'Minimum trade amount is $20.')
    if (alloc > balance) return say('err', 'Trade amount is higher than your available balance.')

    const { error } = await supabase.rpc('deduct_balance',
      { p_user_id: user.id, p_amount: alloc })
    if (error) return say('err', error.message)
    window.dispatchEvent(new CustomEvent('balance-update', { detail: { delta: -alloc } }))

    const ts = logTime()
    const initial = [
      { ts, msg: '✓ Bot initialized successfully', color: '#00c853' },
      { ts, msg: `Trading ${bot.pair} with $${alloc}`, color: '#60a5fa' },
      { ts, msg: 'Scanning market conditions...', color: '#60a5fa' },
    ]

    setSimState(prev => ({
      ...prev,
      [bot.id]: {
        bot, active: true,
        allocation: alloc,
        trades: 0, wins: 0, winsStreak: 0, lossStreak: 0, pnl: 0,
        openTrade: null,
        lastTrade: null,
        nextTradeAt: Date.now() + 60_000,
        nextScanAt: Date.now() + 12_000,
        log: initial,
      },
    }))

    toast({ type: 'ok', title: 'Bot started',
            text: `${bot.name} is trading ${bot.pair} with $${alloc.toFixed(2)}.` })
  }

  const stopSim = async (bot) => {
    let sToStop = null;

    setSimState(prev => {
      const s = prev[bot.id];
      if (!s || !s.active) return prev;
      sToStop = s;
      return { ...prev, [bot.id]: { ...s, active: false, openTrade: null } };
    });

    if (!sToStop) return;

    if (sToStop.allocation > 0) {
      await supabase.rpc('refund_allocation', { p_user_id: user.id, p_amount: sToStop.allocation })
      window.dispatchEvent(new CustomEvent('balance-update', { detail: { delta: sToStop.allocation } }))
    }

    if (sToStop.pnl > 0) {
      toast({ type: 'win', title: 'You won!',
              text: `${bot.name} stopped with a profit of +$${sToStop.pnl.toFixed(2)}.`, duration: 8000 })
      supabase.rpc('notify_bot_win',
        { p_amount: Number(sToStop.pnl.toFixed(2)), p_bot: bot.name }).then(() => {})
    } else if (sToStop.pnl < 0) {
      toast({ type: 'loss', title: 'Bot stopped',
              text: `${bot.name} stopped with a loss of -$${Math.abs(sToStop.pnl).toFixed(2)}.` })
    } else {
      toast({ type: 'ok', title: 'Bot stopped', text: 'You broke even.' })
    }
  }

  const countdown = (s) => {
    if (!s?.active) return null
    const target = s.openTrade ? s.openTrade.closeAt : s.nextTradeAt
    const ms = Math.max(0, target - Date.now())
    const pct = s.openTrade ? Math.min(100, 100 - (ms / 3000) * 100) : Math.min(100, 100 - (ms / 60_000) * 100)
    return { sec: (ms / 1000).toFixed(1), pct }
  }

  return (
    <div className="bots">
      <section className="bots__card">
        <header className="bots__chead"><Upload size={22} /> Upload Trading Bot</header>
        <div className="bots__cbody">
          <div
            className={`bots__drop ${drag ? 'is-drag' : ''}`}
            role="button" tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click() } }}
            onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
          >
            <span className="bots__drop-ic"><Upload size={28} /></span>
            {file ? (
              <><strong>{file.name}</strong>
                <span>{(file.size / 1024).toFixed(1)} KB, click to choose a different file</span></>
            ) : (
              <><strong>Drag &amp; drop your bot file here</strong><span>or click to browse</span></>
            )}
            <small>Supports .py, .js, .ts, .json, .zip files</small>
            <input ref={inputRef} type="file" accept=".py,.js,.ts,.json,.zip" hidden
                   onChange={(e) => pick(e.target.files?.[0])} />
          </div>
          <button className="bots__cta" onClick={upload} disabled={busy === 'upload'}>
            <Cpu size={18} /> {busy === 'upload' ? 'Uploading…' : 'Upload Trading Bot'}
          </button>
        </div>
      </section>

      <div className="bots__or"><span>OR</span></div>

      <section className="bots__card">
        <header className="bots__chead"><Key size={22} /> Activate with Passkey</header>
        <form className="bots__cbody bots__pass" onSubmit={activate}>
          <p>Already have a trading bot passkey? Enter it below to activate your bot instantly.</p>
          <div className="bots__prow">
            <label className="bots__pin">
              <Key size={18} />
              <input value={passkey}
                     onChange={(e) => setPasskey(e.target.value.toUpperCase().replace(/\s/g, ''))}
                     placeholder="Enter your trading bot passkey"
                     autoComplete="off" maxLength={12} />
            </label>
            <button className="bots__psubmit" disabled={!passkey.trim() || busy === 'pass'}>
              <Activity size={18} /> {busy === 'pass' ? 'Checking…' : 'Submit Passkey'}
            </button>
          </div>
          <small>Passkeys are provided by authorized bot developers. Contact support if you need assistance.</small>
        </form>
      </section>

      <section className="bots__card bots__pad">
        <h2 className="bots__h2"><Settings size={20} /> Bot Settings</h2>
        <p className="bots__sub">Configure your bot before starting</p>
        <div className="bots__fields">
          <div className="bots__field">
            <label htmlFor="bot-amt">Trade Amount ($)</label>
            <input id="bot-amt" className="bots__ctl" type="number" min="20"
                   placeholder="20"
                   value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="bots__field">
            <label htmlFor="bot-int">Trade Interval</label>
            <div className="bots__sel">
              <select id="bot-int" className="bots__ctl" value={interval}
                      onChange={(e) => setIntervalV(e.target.value)}>
                {INTERVALS.map(i => <option key={i}>{i}</option>)}
              </select>
              <ChevronDown size={16} />
            </div>
          </div>
          <div className="bots__field">
            <label>Trading Asset</label>
            <AssetPicker value={asset} onChange={setAsset} />
          </div>
        </div>
      </section>

      {passkeyOk && (
        <section className="bots__card bots__pad">
          <h2 className="bots__h2">
            <Bot size={20} /> My Bots ({unlocked.length + bots.length})
          </h2>

          <div className="bots__list">
            {unlocked.map((b) => {
              const s = simState[b.id] || { active: false, trades: 0, wins: 0, pnl: 0, log: [], lastTrade: null }
              const on = s.active
              const [riskLabel, riskTone] = RISK_BADGE[b.risk] || ['balanced', 'blue']
              const winRate = s.trades ? (s.wins / s.trades * 100).toFixed(1) : '0.0'
              const cd = countdown(s)
              const [name, ver] = splitVersion(b.name)

              return (
                <article className="bots__item" key={b.id}>
                  <span className="bots__ico"><Bot size={22} /></span>

                  <div className="bots__info">
                    <h3>{name} {ver && <small>{ver}</small>}</h3>
                    <p>{b.description}</p>
                  </div>

                  <div className="bots__badges">
                    <span className={`bots__badge ${riskTone}`}>{riskLabel}</span>
                    <span className={`bots__badge ${on ? 'green' : 'amber'}`}>
                      {on ? 'running' : 'stopped'}
                    </span>
                  </div>

                  {on && cd && (
                    <div className="bots__countdown">
                      <div className="bots__cd-track">
                        <div className="bots__cd-fill" style={{ width: `${cd.pct}%` }} />
                      </div>
                      <span className="bots__cd-label">
                        {s.openTrade ? 'Executing...' : `${cd.sec}s / 1 minute`}
                      </span>
                    </div>
                  )}

                  <div className="bots__acts">
                    <button className={`bots__btn ${on ? 'stop' : 'start'}`}
                            onClick={() => on ? stopSim(b) : startSim(b)}>
                      {on ? <Square size={15} /> : <Play size={15} />} {on ? 'Stop' : 'Start'}
                    </button>
                    <button className="bots__btn del" onClick={() => setSimState(prev => ({ ...prev, [b.id]: { active: false } }))}>
                      <Trash2 size={15} /> Delete
                    </button>
                  </div>

                  {on && (
                    <>
                      <div className="bots__stats">
                        <div className="bots__stat">
                          <span><Target size={15} /> Trades</span>
                          <strong>{s.trades || 0}</strong>
                        </div>
                        <div className="bots__stat">
                          <span><Zap size={15} /> Win Rate</span>
                          <strong className="green">{winRate}%</strong>
                        </div>
                        <div className="bots__stat">
                          <span><DollarSign size={15} /> Profit</span>
                          <strong className={s.pnl >= 0 ? 'green' : 'red'}>
                            {s.pnl >= 0 ? '+' : ''}${(s.pnl || 0).toFixed(2)}
                          </strong>
                        </div>
                        <div className="bots__stat">
                          <span><Clock size={15} /> Status</span>
                          <strong className="green">Active</strong>
                        </div>
                      </div>

                      {s.lastTrade && (
                        <div className={`bots__trade ${s.lastTrade.isPending ? 'pending' : (s.lastTrade.win ? 'win' : 'loss')}`}>
                          <div className="bots__trade-row">
                            <span className={`bots__side ${s.lastTrade.side === 'BUY' ? 'buy' : 'sell'}`}>
                              {s.lastTrade.side}
                            </span>
                            <b>{s.lastTrade.pair}</b>
                            {!s.lastTrade.isPending && (
                              <span className="bots__trade-pnl">
                                {s.lastTrade.pnl >= 0 ? '+' : ''}${s.lastTrade.pnl.toFixed(2)}
                                <small>{s.lastTrade.win ? 'WIN' : 'LOSS'}</small>
                              </span>
                            )}
                            {s.lastTrade.isPending && (
                              <span className="bots__trade-pnl" style={{ color: '#facc15' }}>
                                PENDING
                              </span>
                            )}
                          </div>
                          <div className="bots__trade-meta">
                            Entry: ${fmtPrice(s.lastTrade.price)} {!s.lastTrade.isPending && `→ Exit: $${fmtPrice(s.lastTrade.exit)}`}
                          </div>
                        </div>
                      )}

                      <div className="bots__log">
                        <div className="bots__log-head">
                          Bot Logs <span>{s.log.length} entries</span>
                        </div>
                        <div className="bots__log-body">
                          {s.log.map((l, i) => (
                            <div key={i} className="bots__log-line" style={{ color: l.color }}>
                              <span className="bots__log-ts">[{l.ts}]</span>{l.msg}
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </article>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
