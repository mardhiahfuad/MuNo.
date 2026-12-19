import React, { useEffect, useRef, useState } from 'react';
import { THEMES, canPlay } from './game.js';
import { demoApi, liveApi, onlineAvailable } from './api.js';

const themeFor = category => THEMES[category] || THEMES.ibadah;
const themeClass = category => THEMES[category] ? 'theme-' + category : 'theme-ibadah';

function Logo({ small = false }) {
  return <div className={'brand ' + (small ? 'brand-small' : '')}><span className="brand-mark">M<span>✦</span></span><span>Mu<span className="brand-accent">No</span></span></div>;
}
function Badge({ children, className = '' }) { return <span className={'badge ' + className}>{children}</span>; }
function Card({ card, onClick, disabled = false, compact = false, legal = false }) {
  if (!card) return <div className="empty-card">No card yet</div>;
  const theme = themeFor(card.category);
  const face = <><div className="card-top"><b>{card.value}</b><span>{theme.icon}</span></div>
    <div className="card-center"><div className="card-glyph">{theme.icon}</div><strong>{card.value}</strong><small>{theme.name}</small></div>
    <div className="card-bottom"><span>{card.challenge ? '✧ Reflect' : theme.meaning}</span><b>{card.value}</b></div></>;
  const cls = 'playing-card ' + themeClass(card.category) + (compact ? ' compact-card' : '') + (legal ? ' legal-card' : '');
  return onClick ? <button type="button" className={cls} onClick={onClick} disabled={disabled} aria-label={theme.name + ' ' + card.value + (card.challenge ? ', challenge' : '')}>{face}</button> :
    <div className={cls} aria-label={theme.name + ' ' + card.value}>{face}</div>;
}
function CardBack({ count, onClick, disabled }) {
  return <button type="button" disabled={disabled} className="card-back" onClick={onClick} aria-label={'Draw a card, ' + count + ' cards remaining'}>
    <div className="back-pattern"><div className="back-logo">M<span>✦</span></div><strong>MuNo</strong></div><small>{count} remaining</small>
  </button>;
}
function ThemeList({ compact = false }) {
  return <div className={'theme-list ' + (compact ? 'theme-list-compact' : '')}>
    {Object.entries(THEMES).map(([key, theme]) => <div className={'theme-item ' + themeClass(key)} key={key}><span className="theme-icon">{theme.icon}</span><div><strong>{theme.name}</strong><span>{theme.meaning}</span></div></div>)}
  </div>;
}
function Modal({ title, children, onClose, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className={'modal ' + className} onCancel={e => { e.preventDefault(); onClose?.(); }}>
    <div className="modal-head"><h2>{title}</h2>{onClose && <button className="icon-button" onClick={onClose} aria-label="Close">×</button>}</div>{children}
  </dialog>;
}
function Rules({ onClose }) {
  return <Modal title="How to play" onClose={onClose}>
    <p className="muted">Clear your hand while discovering four meaningful values.</p>
    <ol className="rules-list">
      <li><strong>Match a card</strong><p>Play a card that matches the current card's colour/theme or number.</p></li>
      <li><strong>Draw if you need to</strong><p>Drawing a card passes the turn to the next player.</p></li>
      <li><strong>Take a reflection challenge</strong><p>Cards marked Reflect (3 and 6) ask a short question. Correct answers earn wisdom points.</p></li>
      <li><strong>Call MuNo!</strong><p>When one card remains in your hand, call MuNo to earn a bonus wisdom point.</p></li>
      <li><strong>Finish the round</strong><p>The first player to clear their hand wins.</p></li>
    </ol><button className="button primary full" onClick={onClose}>Let's play</button>
  </Modal>;
}
function Landing({ mode, setMode, onCreate, onJoin, busy, error, openRules }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  return <main className="landing">
    <div className="landing-main">
      <section className="hero">
        <Badge className="hero-badge"><span className="live-dot" /> A card game with purpose</Badge>
        <h1>Good moves.<br/><span>Great values.</span></h1>
        <p>Match colourful cards, unlock reflection challenges and discover the joy of learning together.</p>
        <div className="palette"><span className="theme-ibadah"/><span className="theme-ilm"/><span className="theme-akhlaq"/><span className="theme-ummah"/></div>
        <button type="button" className="text-button" onClick={openRules}>Learn how to play <span aria-hidden="true">↗</span></button>
        <div className="hero-cards" aria-hidden="true">
          <div className="hero-card-wrap hc1"><Card card={{ category: 'ibadah', value: 2 }}/></div>
          <div className="hero-card-wrap hc2"><Card card={{ category: 'ilm', value: 3, challenge: true }}/></div>
          <div className="hero-card-wrap hc3"><Card card={{ category: 'akhlaq', value: 5 }}/></div>
          <div className="hero-card-wrap hc4"><Card card={{ category: 'ummah', value: 6, challenge: true }}/></div>
        </div>
      </section>
      <section className="join-panel surface">
        <div className="join-heading"><div className="join-symbol">✦</div><h2>Ready to play?</h2><p className="muted">{joining ? (mode === 'demo' ? 'Open a saved demo room.' : 'Enter a room code to join your friends.') : 'Create a room and start your first round.'}</p></div>
        <div className="segmented" role="group" aria-label="Play mode">
          <button className={mode === 'demo' ? 'selected' : ''} onClick={() => { setMode('demo'); }} type="button" disabled={busy}>Demo</button>
          <button className={mode === 'live' ? 'selected' : ''} onClick={() => { setMode('live'); }} type="button" disabled={!onlineAvailable || busy}>Online</button>
        </div>
        <form onSubmit={e => { e.preventDefault(); if (joining) onJoin(code.trim().toUpperCase(), name.trim()); else onCreate(name.trim()); }}>
          <label htmlFor="player-name">Player name</label>
          <input id="player-name" autoComplete="nickname" placeholder="e.g. Ika" value={name} onChange={e => setName(e.target.value)} maxLength={24} required={!joining || mode === 'live'} />
          {joining && <><label htmlFor="room-code">Room code</label><input id="room-code" className="code-input" placeholder="ABC123" value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} maxLength={12} required /></>}
          {error && <p role="alert" className="error">{error}</p>}
          <button className="button primary full" type="submit" disabled={busy || (joining ? !code.trim() || (mode === 'live' && !name.trim()) : !name.trim())}>{busy ? 'Please wait…' : joining ? (mode === 'demo' ? 'Resume demo' : 'Join room') : 'Create room'} <span aria-hidden="true">→</span></button>
        </form>
        <button className="button secondary full" onClick={() => setJoining(!joining)} disabled={busy}>{joining ? 'Create a new room' : 'Join with a room code'}</button>
        <div className="mode-note"><span>{mode === 'demo' ? '◉' : '●'}</span><span>{mode === 'demo' ? 'Play instantly against Noor, the demo bot. Saved codes work in this browser only.' : 'Online rooms use your team’s configured backend.'}</span></div>
        {!onlineAvailable && <p className="tiny muted">Online mode becomes available when the backend URL is connected.</p>}
      </section>
    </div>
    <section className="theme-strip"><div><h2>Four colours. Four values.</h2><p className="muted">Explore the themes as you play.</p></div><ThemeList /></section>
  </main>;
}
function Player({ player, isYou, active }) {
  return <div className={'player ' + (active ? 'active-player' : '')}><span className="avatar">{player.name.charAt(0).toUpperCase()}</span><div className="player-info"><strong>{player.name}{isYou && ' (You)'}</strong><small>{player.count} cards · {player.wisdom || 0} wisdom</small></div>{active && <span className="turn-dot" title="Current turn"/>}</div>;
}
function Lobby({ room, me, busy, error, onStart, copyCode, copied }) {
  const isHost = room.hostId === room.playerId;
  return <main className="lobby">
    <section className="surface lobby-panel">
      <Badge className="hero-badge">{room.mode === 'demo' ? 'Demo room' : 'Online room'}</Badge>
      <h1>Game lobby</h1><p className="muted">Get your team ready for the next round.</p>
      <div className="room-code"><div><small>ROOM CODE</small><strong>{room.code}</strong></div><button className="button secondary" onClick={copyCode}>{copied ? 'Copied!' : 'Copy code'}</button></div>
      <p className="tiny muted">{room.mode === 'demo' ? 'Local practice room · code reopens your saved demo on this browser.' : 'Share this code with your friends to join the room.'}</p>
      <div className="section-heading"><h2>Players</h2><span className="muted">{room.players.length} joined</span></div>
      <div className="player-list">{room.players.map(p => <Player key={p.id} player={p} isYou={p.id === me?.id} />)}</div>
      {error && <div className="error" role="alert">{error}</div>}
      <button className="button primary full" onClick={onStart} disabled={busy || !isHost || room.players.length < 2}>{busy ? 'Starting…' : isHost ? room.players.length < 2 ? 'Waiting for players' : 'Start game →' : 'Waiting for host'}</button>
    </section>
    <aside className="surface lobby-aside"><span className="join-symbol">✧</span><h2>Your journey begins here.</h2><p className="muted">Clear your hand, reflect on meaningful questions and earn wisdom points.</p><ThemeList compact/></aside>
  </main>;
}
function Challenge({ question, busy, onAnswer, error }) {
  const [option, setOption] = useState(null);
  const theme = themeFor(question.category);
  return <Modal title="Reflection challenge" className="challenge-modal">
    <Badge className={themeClass(question.category)}>{theme.icon} {theme.name}</Badge>
    <h3>{question.question}</h3>
    <div className="options" role="group" aria-label="Choose an answer">{question.options.map((text, i) => <button type="button" key={i} className={'option ' + (option === i ? 'selected-option' : '')} onClick={() => setOption(i)} disabled={busy}><span>{String.fromCharCode(65 + i)}</span>{text}</button>)}</div>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="button primary full" onClick={() => onAnswer(option)} disabled={busy || option === null}>{busy ? 'Checking…' : 'Submit answer'}</button>
    <p className="tiny muted">{question.source === 'nebius' ? 'AI-generated question · review for accuracy.' : 'A learning moment from MuNo’s reflection deck.'}</p>
  </Modal>;
}
function Game({ room, me, busy, error, onAction, copyCode, copied, openRules }) {
  const hand = room.hand || [];
  const yourTurn = room.turnId === room.playerId;
  const pending = room.pendingChallenge;
  const ownChallenge = pending && (!pending.playerId || pending.playerId === room.playerId);
  const blocked = !yourTurn || busy || Boolean(pending);
  const activeName = room.players.find(p => p.id === room.turnId)?.name || 'Other player';
  return <main className="game-layout">
    <aside className="game-sidebar surface">
      <div className="section-heading"><h2>Room</h2><Badge>{room.mode === 'demo' ? 'Demo' : 'Online'}</Badge></div>
      <div className="sidebar-code"><strong>{room.code}</strong><button className="icon-button" aria-label="Copy room code" onClick={copyCode}>{copied ? '✓' : '⧉'}</button></div>
      <div className="side-divider"/>
      <div className="section-heading"><h2>Players</h2></div>
      <div className="player-list">{room.players.map(p => <Player key={p.id} player={p} isYou={p.id === room.playerId} active={p.id === room.turnId}/>)}</div>
      <div className="side-divider"/>
      <h2>Card themes</h2><ThemeList compact />
      <button className="button secondary full" onClick={openRules}>? &nbsp; How to play</button>
    </aside>
    <section className="game-main">
      <div className="table-top"><div><h1>Game table</h1><p className="muted">Match a card by colour or number.</p></div><Badge className={yourTurn ? 'your-turn' : ''}><span className="live-dot" /> {yourTurn ? 'Your turn' : activeName + '’s turn'}</Badge></div>
      <section className="table-surface">
        <div className="table-piles">
          <div className="pile"><div className="pile-label">DRAW PILE</div><CardBack count={room.deckCount ?? 0} disabled={blocked} onClick={() => onAction({ type: 'draw' })}/><button className="button table-action" onClick={() => onAction({ type: 'draw' })} disabled={blocked}>Draw card</button></div>
          <div className="pile"><div className="pile-label">CURRENT CARD</div><Card card={room.topCard}/><Badge>{room.topCard ? themeFor(room.topCard.category).name + ' · ' + room.topCard.value : '—'}</Badge></div>
        </div>
        <div aria-live="polite" className="table-message"><span>✦</span>{room.message || (yourTurn ? 'Choose a matching card.' : 'Waiting for the next turn.')}</div>
      </section>
      <section className="surface hand-panel">
        <div className="hand-heading"><div><h2>Your hand <span className="hand-count">{hand.length}</span></h2><p className="muted tiny">Available cards have a bright outline.</p></div><button className="button muno-button" disabled={busy || hand.length !== 1 || room.calledMuno} onClick={() => onAction({ type: 'muno' })}>{room.calledMuno ? '✓ MuNo!' : 'MuNo!'}</button></div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="hand-cards">{hand.map(card => <Card key={card.id} card={card} compact legal={!blocked && canPlay(card, room.topCard)} disabled={blocked || !canPlay(card, room.topCard)} onClick={() => onAction({ type: 'play', cardId: card.id })}/>)}</div>
        {hand.length === 0 && <p className="muted">Your hand is empty.</p>}
        {yourTurn && !pending && !hand.some(c => canPlay(c, room.topCard)) && <p className="small-hint">No matching cards. Draw a card to pass your turn.</p>}
        {pending && !ownChallenge && <p role="status" className="small-hint">Waiting for {activeName} to answer a challenge.</p>}
      </section>
      <div className="mobile-player-list">{room.players.map(p => <Player key={p.id} player={p} isYou={p.id === room.playerId} active={p.id === room.turnId}/>)}</div>
    </section>
    {ownChallenge && <Challenge key={pending.id} question={pending} busy={busy} error={error} onAnswer={optionIndex => onAction({ type: 'answer', optionIndex })}/>}
  </main>;
}
function Winner({ room, restart, leave, busy, error }) {
  const winner = room.players.find(p => p.id === room.winnerId);
  const won = room.winnerId === room.playerId;
  return <main className="winner-wrap"><section className="surface winner-panel">
    <div className="trophy">✦</div><Badge className="hero-badge">Round complete</Badge>
    <h1>{won ? 'You win!' : (winner?.name || 'A player') + ' wins!'}</h1><p className="muted">Every round is a chance to learn, reflect and grow.</p>
    {room.message && <p className="winner-message">{room.message}</p>}
    <div className="section-heading"><h2>Wisdom points</h2></div>
    {room.players.map(p => <div className="score-row" key={p.id}><span>{p.name}</span><strong>{p.wisdom || 0} ✦</strong></div>)}
    {error && <p className="error" role="alert">{error}</p>}
    {room.hostId === room.playerId ? <button className="button primary full" onClick={restart} disabled={busy}>{busy ? 'Starting…' : 'Play again →'}</button> : <p className="muted">Waiting for the host to start another round.</p>}
    <button className="button secondary full" onClick={leave}>Back to home</button>
  </section></main>;
}

export default function App() {
  const [mode, setMode] = useState('demo');
  const [demo, setDemo] = useState(null);
  const [live, setLive] = useState(null);
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pollError, setPollError] = useState('');
  const epoch = useRef(0);
  const activeRequest = useRef(false);
  const room = mode === 'demo' ? demo && demoApi.view(demo) : live;
  const me = room?.players.find(p => p.id === room.playerId);

  // Local bot operates only in demo mode; online state is server-authoritative.
  useEffect(() => {
    if (mode !== 'demo' || !demo || demo.phase !== 'game' || demo.turnId !== 'bot' || demo.pendingChallenge) return;
    const id = setTimeout(() => {
      try { setDemo(current => current === demo ? demoApi.bot(current) : current); } catch (err) { setError(err.message); }
    }, 800);
    return () => clearTimeout(id);
  }, [demo, mode]);
  useEffect(() => {
    if (mode !== 'live' || !live?.code || !token) return;
    let stopped = false;
    const code = live.code;
    const poll = async () => {
      if (stopped || activeRequest.current) return;
      const version = epoch.current;
      try {
        const result = await liveApi.state(code, token);
        if (!stopped && !activeRequest.current && version === epoch.current) { setLive({ ...result.room, mode: 'live' }); setPollError(''); }
      } catch (e) { if (!stopped && version === epoch.current) setPollError(e.message); }
    };
    const id = setInterval(poll, 2200);
    return () => { stopped = true; clearInterval(id); };
  }, [mode, live?.code, token]);
  async function run(task) {
    if (activeRequest.current) return;
    activeRequest.current = true;
    const version = ++epoch.current;
    setError(''); setBusy(true);
    try { await task(version); } catch (err) { if (version === epoch.current) setError(err.message || 'Something went wrong.'); }
    finally { if (version === epoch.current) { activeRequest.current = false; setBusy(false); } }
  }
  function setOnline(result, version) {
    if (version !== epoch.current) return;
    if (result.token) setToken(result.token);
    setLive({ ...result.room, mode: 'live' });
  }
  function create(name) {
    run(async version => {
      if (mode === 'demo') setDemo(demoApi.create(name));
      else setOnline(await liveApi.create(name), version);
    });
  }
  function join(code, name) {
    run(async version => {
      if (mode === 'demo') setDemo(demoApi.join(code));
      else setOnline(await liveApi.join(code, name), version);
    });
  }
  function start() {
    run(async version => {
      if (mode === 'demo') setDemo(demoApi.start(demo));
      else setOnline(await liveApi.start(room.code, token), version);
    });
  }
  function action(data) {
    run(async version => {
      if (mode === 'demo') setDemo(demoApi.action(demo, data));
      else setOnline(await liveApi.action(room.code, token, data), version);
    });
  }
  function leave() {
    ++epoch.current; activeRequest.current = false;
    setDemo(null); setLive(null); setToken(''); setError(''); setPollError(''); setBusy(false); setCopied(false);
  }
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true); setTimeout(() => setCopied(false), 1500);
    } catch { setError('Clipboard unavailable. Select the room code and copy it manually.'); }
  }
  const changeMode = next => { setMode(next); setError(''); };
  return <div className="app">
    <header className="header"><button className="logo-button" onClick={leave} aria-label="MuNo home"><Logo/></button><nav><button className="text-button header-rules" onClick={() => setShowRules(true)}>How to play</button>{room ? <button className="button secondary header-exit" onClick={leave}>Leave room</button> : <Badge className="nav-badge">✦ Play with purpose</Badge>}</nav></header>
    {pollError && room && <div role="status" className="network-warning">Online connection: {pollError} Retrying…</div>}
    {!room ? <Landing mode={mode} setMode={changeMode} onCreate={create} onJoin={join} busy={busy} error={error} openRules={() => setShowRules(true)}/> :
      room.phase === 'lobby' ? <Lobby room={room} me={me} busy={busy} error={error} onStart={start} copyCode={copyCode} copied={copied}/> :
      room.phase === 'finished' ? <Winner room={room} busy={busy} error={error} restart={start} leave={leave}/> :
      <Game room={room} me={me} busy={busy} error={error} onAction={action} copyCode={copyCode} copied={copied} openRules={() => setShowRules(true)}/>}
    <footer><span>MuNo</span><span>Learn. Reflect. Connect.</span></footer>
    {showRules && <Rules onClose={() => setShowRules(false)}/>}
  </div>;
}
