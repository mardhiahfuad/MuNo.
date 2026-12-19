import React, { useEffect, useRef, useState } from 'react';
import { SPECIALS, THEMES, cardName, themeOf } from './themes.js';
import { createOnline, joinOnline, onlineAvailable, resumeOnline } from './online.js';
import { createPractice } from './practice.js';

function Logo() {
  return <div className="brand"><span className="brand-mark">M<span>✦</span></span><span>Mu<span className="brand-accent">No</span></span></div>;
}
function Badge({ children, className = '' }) { return <span className={'badge ' + className}>{children}</span>; }

// ---------- Cards ----------

function Card({ card, onClick, disabled = false, compact = false, legal = false }) {
  if (!card) return <div className="empty-card">No card yet</div>;
  const theme = themeOf(card);
  const special = SPECIALS[card.value];
  const corner = special ? special.icon : card.value;
  const face = <><div className="card-top"><b>{corner}</b><span>{theme.icon}</span></div>
    <div className={'card-center ' + (special ? 'card-special' : '')}>
      {special ? <><div className="special-icon">{special.icon}</div><strong>{card.value}</strong></> : <><div className="card-glyph">{theme.icon}</div><strong>{card.value}</strong><small>{theme.name}</small></>}
    </div>
    <div className="card-bottom"><span>{special ? special.hint : theme.meaning}</span><b>{corner}</b></div></>;
  const cls = 'playing-card theme-' + theme.css + (compact ? ' compact-card' : '') + (legal ? ' legal-card' : '');
  const label = cardName(card) + (special ? ', ' + special.hint : '');
  return onClick ? <button type="button" className={cls} onClick={onClick} disabled={disabled} aria-label={label} title={special?.rule}>{face}</button> :
    <div className={cls} role="img" aria-label={label}>{face}</div>;
}
function CardBack({ count, onClick, disabled }) {
  return <button type="button" disabled={disabled} className="card-back" onClick={onClick} aria-label={'Draw a card, ' + count + ' cards remaining'}>
    <div className="back-pattern"><div className="back-logo">M<span>✦</span></div><strong>MuNo</strong></div><small>{count} remaining</small>
  </button>;
}
function ThemeList({ compact = false }) {
  return <div className={'theme-list ' + (compact ? 'theme-list-compact' : '')}>
    {Object.entries(THEMES).map(([color, theme]) => <div className={'theme-item theme-' + theme.css} key={color}><span className="theme-icon">{theme.icon}</span><div><strong>{theme.name}</strong><span>{theme.meaning}</span></div></div>)}
  </div>;
}

// ---------- Pop-ups ----------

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
function RuleCards({ names, color = null }) {
  return <div className="rule-cards">{names.map(name => <div className="rule-card" key={name}><Card card={{ color, type: 'action', value: name }} compact/><p>{SPECIALS[name].rule}</p></div>)}</div>;
}
function Rules({ onClose }) {
  return <Modal title="How to play" onClose={onClose} className="rules-modal">
    <p className="muted">MuNo is a card game for 2 to 4 players. Clear your hand first to win, and learn about Islam along the way.</p>
    <h3>Four colours</h3><ThemeList/>
    <h3>Your turn</h3>
    <ol className="rules-list">
      <li><strong>Match a card</strong><p>Everyone starts with 7 cards. Play one that matches the current colour, number or card name.</p></li>
      <li><strong>Draw if you cannot play</strong><p>Draw one card. If it can be played, play it or keep it. Otherwise your turn ends.</p></li>
      <li><strong>Call MuNo!</strong><p>When you have one card left, press MuNo! If another player catches you forgetting before the next player moves, you draw 2 cards.</p></li>
      <li><strong>Win</strong><p>The first player with no cards left wins.</p></li>
    </ol>
    <h3>Action cards</h3><RuleCards names={['SABR', 'UKHUWWAH', 'UJIAN']} color="green"/>
    <h3>Islamic challenge cards</h3>
    <p className="muted">You choose an opponent. They have 15 seconds. A wrong or late answer means they draw 2 cards.</p>
    <RuleCards names={['ILM', 'AMANAH', 'TABAYYUN', 'TAKAFUL']} color="blue"/>
    <h3>Wild cards</h3><p className="muted">Play these on any colour.</p><RuleCards names={['HIJRAH', 'FITNAH']}/>
    <p className="tiny muted">MuNo is a learning game. It is not a religious authority and does not give fatwas.</p>
    <button className="button primary full" onClick={onClose}>Let's play</button>
  </Modal>;
}
function ColourPicker({ card, onPick, onClose }) {
  return <Modal title="Choose the next colour" onClose={onClose}>
    <p className="muted">{SPECIALS[card.value].rule}</p>
    <div className="colour-grid">{Object.entries(THEMES).map(([color, theme]) => <button type="button" key={color} className={'colour-option theme-' + theme.css} onClick={() => onPick(color)}><span>{theme.icon}</span><strong>{theme.label}</strong><small>{theme.name}</small></button>)}</div>
  </Modal>;
}
function OpponentPicker({ card, players, onPick, onClose }) {
  return <Modal title={card.value + ' Challenge: choose an opponent'} onClose={onClose}>
    <p className="muted">{SPECIALS[card.value].rule}</p>
    <div className="options">{players.map(p => <button type="button" className="option" key={p.id} disabled={!p.isConnected && players.some(other => other.isConnected)} onClick={() => onPick(p.id)}><span>{p.name.charAt(0).toUpperCase()}</span>{p.name} · {p.count} cards{!p.isConnected && ' (offline)'}</button>)}</div>
  </Modal>;
}
function Countdown({ challenge }) {
  const [left, setLeft] = useState(challenge.secondsLeft());
  useEffect(() => {
    const id = setInterval(() => setLeft(challenge.secondsLeft()), 250);
    return () => clearInterval(id);
  }, [challenge]);
  return <div className={'countdown ' + (left <= 5 ? 'countdown-low' : '')}><div className="countdown-bar"><span style={{ width: (left / challenge.timeLimit) * 100 + '%' }}/></div><strong role="timer">{left}s</strong></div>;
}
function Challenge({ challenge, names, busy, onAnswer, error }) {
  const [option, setOption] = useState(null);
  const together = challenge.type === 'TAKAFUL';
  return <Modal title={challenge.type + ' Challenge'} className="challenge-modal">
    <p className="muted">{together ? names(challenge.challengerId) + ' and ' + names(challenge.targetPlayerId) + ' must both answer correctly.' : names(challenge.challengerId) + ' challenged you!'}</p>
    <Countdown challenge={challenge}/>
    <h3>{challenge.question}</h3>
    <div className="options" role="group" aria-label="Choose an answer">{challenge.options.map((text, i) => <button type="button" key={i} aria-pressed={option === i} className={'option ' + (option === i ? 'selected-option' : '')} onClick={() => setOption(i)} disabled={busy}><span>{String.fromCharCode(65 + i)}</span>{text}</button>)}</div>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="button primary full" onClick={() => onAnswer(option)} disabled={busy || option === null}>{busy ? 'Checking…' : 'Submit answer'}</button>
  </Modal>;
}
function ChallengeResult({ result, names, onClose }) {
  const target = names(result.targetPlayerId);
  return <Modal title={result.type + ' Challenge'} onClose={onClose} className="result-modal">
    <p className={'result-banner ' + (result.isCorrect ? 'result-right' : 'result-wrong')}>{result.isCorrect ? '✓ Correct! No penalty.' : (result.timedOut ? '⏱ Time ran out. ' : '✗ Not correct. ') + target + ' drew ' + result.penaltyCards + ' cards.'}</p>
    <p className="muted">{result.question}</p>
    <div className="result-answer"><small>CORRECT ANSWER</small><strong>{result.correctAnswer}</strong></div>
    <p>{result.explanation}</p>
    <p className="tiny muted">Reference: {result.reference}</p>
    <button className="button primary full" onClick={onClose}>Continue</button>
  </Modal>;
}

// ---------- Screens ----------

function Landing({ mode, setMode, onCreate, onJoin, busy, error, openRules }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [joining, setJoining] = useState(false);
  const practice = mode === 'practice';
  const isJoining = joining && !practice;
  return <main className="landing">
    <div className="landing-main">
      <section className="hero">
        <Badge className="hero-badge"><span className="live-dot" /> Where Islamic knowledge meets the game</Badge>
        <h1>Good moves.<br/><span>Great values.</span></h1>
        <p>Play, challenge your friends and discover Islamic knowledge through an exciting multiplayer card game.</p>
        <div className="palette">{Object.values(THEMES).map(t => <span key={t.css} className={'theme-' + t.css}/>)}</div>
        <button type="button" className="text-button" onClick={openRules}>Learn how to play <span aria-hidden="true">↗</span></button>
        <div className="hero-cards" aria-hidden="true">
          <div className="hero-card-wrap hc1"><Card card={{ color: 'green', type: 'number', value: 7 }}/></div>
          <div className="hero-card-wrap hc2"><Card card={{ color: 'blue', type: 'challenge', value: 'ILM' }}/></div>
          <div className="hero-card-wrap hc3"><Card card={{ color: 'amber', type: 'action', value: 'SABR' }}/></div>
          <div className="hero-card-wrap hc4"><Card card={{ color: null, type: 'wild', value: 'HIJRAH' }}/></div>
        </div>
      </section>
      <section className="join-panel surface">
        <div className="join-heading"><div className="join-symbol">✦</div><h2>Ready to play?</h2><p className="muted">{practice ? 'Practise against Noor, our bot.' : isJoining ? 'Enter a room code to join your friends.' : 'Create a room and invite your friends.'}</p></div>
        <div className="segmented" role="group" aria-label="Play mode">
          <button className={practice ? '' : 'selected'} onClick={() => setMode('online')} type="button" disabled={!onlineAvailable || busy}>Online</button>
          <button className={practice ? 'selected' : ''} onClick={() => setMode('practice')} type="button" disabled={busy}>Practice</button>
        </div>
        <form onSubmit={e => { e.preventDefault(); if (isJoining) onJoin(code, name.trim()); else onCreate(name.trim()); }}>
          <label htmlFor="player-name">Player name</label>
          <input id="player-name" autoComplete="nickname" placeholder="e.g. Ika" value={name} onChange={e => setName(e.target.value)} maxLength={20} required />
          {isJoining && <><label htmlFor="room-code">Room code</label><input id="room-code" className="code-input" autoComplete="off" placeholder="ABC234" value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))} required /></>}
          {error && <p role="alert" className="error">{error}</p>}
          <button className="button primary full" type="submit" disabled={busy || !name.trim() || (isJoining && code.length !== 6)}>{busy ? 'Please wait…' : practice ? 'Start practising' : isJoining ? 'Join room' : 'Create room'} <span aria-hidden="true">→</span></button>
        </form>
        {!practice && <button className="button secondary full" onClick={() => setJoining(!joining)} disabled={busy}>{joining ? 'Create a new room' : 'Join with a room code'}</button>}
        {!onlineAvailable && <p className="tiny muted">Online play needs an internet connection. Connect, then refresh this page.</p>}
      </section>
    </div>
    <section className="theme-strip"><div><h2>Four colours. Four values.</h2><p className="muted">Explore the themes as you play.</p></div><ThemeList /></section>
  </main>;
}
function Player({ player, isYou, active, children }) {
  return <div className={'player ' + (active ? 'active-player ' : '') + (player.isConnected ? '' : 'offline-player')}><span className="avatar">{player.name.charAt(0).toUpperCase()}</span><div className="player-info"><strong>{player.name}{isYou && ' (You)'}</strong><small>{!player.isConnected ? 'Offline · ' : ''}{player.count} cards{player.count === 1 && player.calledMuno ? ' · MuNo!' : ''}</small></div>{children}{active && <span className="turn-dot" title="Current turn"/>}</div>;
}
function Lobby({ room, busy, error, onStart, copyCode, copied }) {
  const isHost = room.hostId === room.playerId;
  const practice = room.mode === 'practice';
  const ready = room.players.filter(p => p.isConnected).length >= 2;
  return <main className="lobby">
    <section className="surface lobby-panel">
      <Badge className="hero-badge">{practice ? 'Practice' : 'Online room'}</Badge>
      <h1>Game lobby</h1><p className="muted">{practice ? 'Play against Noor using the real rules.' : 'Share this code with your friends so they can join.'}</p>
      {!practice && <div className="room-code"><div><small>ROOM CODE</small><strong>{room.code}</strong></div><button className="button secondary" onClick={copyCode}>{copied ? 'Copied!' : 'Copy code'}</button></div>}
      <div className="section-heading"><h2>Players</h2><span className="muted">{room.players.length}{practice ? '' : ' of 4'} joined</span></div>
      <div className="player-list">{room.players.map(p => <Player key={p.id} player={p} isYou={p.id === room.playerId}>{p.id === room.hostId && <Badge>Host</Badge>}</Player>)}</div>
      {error && <div className="error" role="alert">{error}</div>}
      <button className="button primary full" onClick={onStart} disabled={busy || !isHost || !ready}>{busy ? 'Starting…' : !isHost ? 'Waiting for the host to start' : ready ? 'Start game →' : 'Waiting for players'}</button>
    </section>
    <aside className="surface lobby-aside"><span className="join-symbol">✧</span><h2>Your journey begins here.</h2><p className="muted">Clear your hand, challenge your friends and learn together.</p><ThemeList compact/></aside>
  </main>;
}
function Game({ room, busy, error, onAction, copyCode, copied, openRules }) {
  const [picking, setPicking] = useState(null); // a card waiting for a colour or opponent
  const { hand, challenge } = room;
  const yourTurn = room.turnId === room.playerId;
  const me = room.players.find(p => p.id === room.playerId);
  const opponents = room.players.filter(p => p.id !== room.playerId);
  const nameOf = id => id === room.playerId ? 'You' : room.players.find(p => p.id === id)?.name || 'A player';
  const turnName = nameOf(room.turnId);
  const active = THEMES[room.activeColor];
  const stillPicking = picking && room.playableIds.includes(picking.id);

  function choose(card) {
    if (card.type === 'wild') setPicking(card);
    else if (card.type === 'challenge') {
      // No need to ask with one opponent, or when this card wins the game.
      if (opponents.length === 1 || hand.length === 1) onAction({ type: 'play', cardId: card.id, targetPlayerId: opponents[0].id });
      else setPicking(card);
    } else onAction({ type: 'play', cardId: card.id });
  }
  function finishPicking(choice) {
    onAction({ type: 'play', cardId: picking.id, ...choice });
    setPicking(null);
  }
  const playerRows = room.players.map(p => <Player key={p.id} player={p} isYou={p.id === room.playerId} active={p.id === room.turnId}/>);
  let hint = null;
  if (challenge) hint = challenge.canAnswer ? null : 'Waiting for the ' + challenge.type + ' Challenge answer…';
  else if (room.canPass) hint = 'You drew ' + cardName(hand.find(c => room.playableIds.includes(c.id)) || hand[0]) + '. Play it or keep it.';
  else if (!yourTurn && room.players.some(p => p.id === room.turnId && !p.isConnected)) hint = turnName + ' is offline. Their turn will be skipped in a few seconds.';
  else if (room.canDraw) hint = 'No playable cards. Draw a card.';

  return <main className="game-layout">
    <aside className="game-sidebar surface">
      <div className="section-heading"><h2>Room</h2><Badge>{room.mode === 'practice' ? 'Practice' : 'Online'}</Badge></div>
      {room.mode !== 'practice' && <div className="sidebar-code"><strong>{room.code}</strong><button className="icon-button" aria-label="Copy room code" onClick={copyCode}>{copied ? '✓' : '⧉'}</button></div>}
      <div className="side-divider"/>
      <h2>Players</h2>
      <div className="player-list">{playerRows}</div>
      <div className="side-divider"/>
      <h2>Card themes</h2><ThemeList compact />
      <button className="button secondary full" onClick={openRules}>? &nbsp; How to play</button>
    </aside>
    <section className="game-main">
      <div className="table-top"><div><h1>Game table</h1><p className="muted">Match the colour, number or card name.</p></div><Badge className={yourTurn ? 'your-turn' : ''}><span className="live-dot" /> {yourTurn ? 'Your turn' : turnName + '’s turn'}</Badge></div>
      <div className="mobile-player-list">{playerRows}</div>
      <section className="table-surface">
        <div className="table-status">
          <span className={'active-colour theme-' + active.css}>{active.icon} Colour: {active.label}</span>
          <span className="direction">{room.direction === 1 ? '↻ Clockwise' : '↺ Reversed'}</span>
        </div>
        <div className="table-piles">
          <div className="pile"><div className="pile-label">DRAW PILE</div><CardBack count={room.deckCount} disabled={busy || !room.canDraw} onClick={() => onAction({ type: 'draw' })}/>
            {room.canPass ? <button className="button table-action" onClick={() => onAction({ type: 'pass' })} disabled={busy}>Keep card</button> : <button className="button table-action" onClick={() => onAction({ type: 'draw' })} disabled={busy || !room.canDraw}>Draw card</button>}</div>
          <div className="pile"><div className="pile-label">CURRENT CARD</div><Card card={room.topCard}/><Badge>{room.topCard ? cardName(room.topCard) : '—'}</Badge></div>
        </div>
        <div aria-live="polite" className="table-message"><span>✦</span>{room.message}</div>
        {challenge && !challenge.canAnswer && <Countdown key={challenge.id} challenge={challenge}/>}
      </section>
      <section className="surface hand-panel">
        <div className="hand-heading"><div><h2>Your hand <span className="hand-count">{hand.length}</span></h2><p className="muted tiny">Cards you can play have a bright outline.</p></div>
          <div className="hand-buttons">
            {room.forgotMunoId && <button className="button catch-button" disabled={busy} onClick={() => onAction({ type: 'catch', playerId: room.forgotMunoId })}>Catch {nameOf(room.forgotMunoId)}!</button>}
            <button className="button muno-button" disabled={busy || hand.length !== 1 || me?.calledMuno} onClick={() => onAction({ type: 'muno' })}>{hand.length === 1 && me?.calledMuno ? '✓ MuNo!' : 'MuNo!'}</button>
          </div></div>
        {error && <p className="error" role="alert">{error}</p>}
        {hint && <p role="status" className="small-hint">{hint}</p>}
        <div className="hand-cards">{hand.map(card => { const legal = room.playableIds.includes(card.id); return <Card key={card.id} card={card} compact legal={legal && !busy} disabled={busy || !legal} onClick={() => choose(card)}/>; })}</div>
      </section>
    </section>
    {stillPicking && picking.type === 'wild' && <ColourPicker card={picking} onClose={() => setPicking(null)} onPick={chosenColor => finishPicking({ chosenColor })}/>}
    {stillPicking && picking.type === 'challenge' && <OpponentPicker card={picking} players={opponents} onClose={() => setPicking(null)} onPick={targetPlayerId => finishPicking({ targetPlayerId })}/>}
    {challenge?.canAnswer && <Challenge key={challenge.id} challenge={challenge} names={nameOf} busy={busy} error={error} onAnswer={optionIndex => onAction({ type: 'answer', challengeId: challenge.id, optionIndex })}/>}
  </main>;
}
function Winner({ room, restart, leave, busy, error }) {
  const won = room.winner?.id === room.playerId;
  const ranking = [...room.players].sort((a, b) => a.count - b.count);
  return <main className="winner-wrap"><section className="surface winner-panel">
    <div className="trophy">✦</div><Badge className="hero-badge">Game over</Badge>
    <h1>{won ? 'You win!' : (room.winner?.name || 'A player') + ' wins!'}</h1><p className="muted">Every round is a chance to learn, reflect and grow.</p>
    <div className="section-heading"><h2>Game summary</h2></div>
    {ranking.map(p => <div className="score-row" key={p.id}><span>{p.id === room.winner?.id ? '🏆 ' : ''}{p.name}{p.id === room.playerId && ' (You)'}</span><strong>{p.count === 0 ? 'No cards left' : p.count + (p.count === 1 ? ' card left' : ' cards left')}</strong></div>)}
    {error && <p className="error" role="alert">{error}</p>}
    {room.hostId === room.playerId ? <button className="button primary full" onClick={restart} disabled={busy}>{busy ? 'Starting…' : 'Play again →'}</button> : <p className="muted">Waiting for the host to start another round.</p>}
    <button className="button secondary full" onClick={leave}>Leave room</button>
  </section></main>;
}

// ---------- App ----------

export default function App() {
  const [mode, setMode] = useState(onlineAvailable ? 'online' : 'practice');
  const [room, setRoom] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [copied, setCopied] = useState(false);
  const session = useRef(null);
  const working = useRef(false);

  const handlers = {
    onRoom: view => {
      setRoom(view);
      if (view.challenge?.canAnswer || view.phase === 'lobby') setResult(null); // never cover a question
    },
    onResult: setResult,
    onClosed: message => { session.current = null; setRoom(null); setResult(null); setError(message); },
  };

  // Runs one thing at a time, and shows any problem to the player.
  async function run(task) {
    if (working.current) return;
    working.current = true;
    setError(''); setBusy(true);
    try { await task(); } catch (err) { setError(err.message || 'Something went wrong.'); }
    finally { working.current = false; setBusy(false); }
  }
  const open = makeSession => run(async () => { session.current = await makeSession(); });

  // After a refresh, return to the same online room.
  useEffect(() => { if (onlineAvailable) open(() => resumeOnline(handlers)); }, []);

  const create = name => open(async () => mode === 'practice' ? createPractice(name, handlers) : createOnline(name, handlers));
  const join = (code, name) => open(() => joinOnline(code, name, handlers));
  const start = () => run(() => session.current.start());
  const act = action => run(() => session.current.action(action));
  function leave() {
    session.current?.leave().catch(() => {});
    session.current = null;
    setRoom(null); setResult(null); setError(''); setCopied(false);
  }
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true); setTimeout(() => setCopied(false), 1500);
    } catch { setError('Could not copy. Please type the code instead.'); }
  }
  const nameOf = id => id === room?.playerId ? 'You' : room?.players.find(p => p.id === id)?.name || 'A player';

  return <div className="app">
    <header className="header"><Logo/><nav><button className="text-button header-rules" onClick={() => setShowRules(true)}>How to play</button>{room ? <button className="button secondary header-exit" onClick={leave}>Leave room</button> : <Badge className="nav-badge">✦ Play with purpose</Badge>}</nav></header>
    {!room ? <Landing mode={mode} setMode={next => { setMode(next); setError(''); }} onCreate={create} onJoin={join} busy={busy} error={error} openRules={() => setShowRules(true)}/> :
      room.phase === 'lobby' ? <Lobby room={room} busy={busy} error={error} onStart={start} copyCode={copyCode} copied={copied}/> :
      room.phase === 'finished' ? <Winner room={room} busy={busy} error={error} restart={start} leave={leave}/> :
      <Game room={room} busy={busy} error={error} onAction={act} copyCode={copyCode} copied={copied} openRules={() => setShowRules(true)}/>}
    <footer><span>MuNo</span><span>Learn. Reflect. Connect.</span></footer>
    {result && <ChallengeResult key={result.id} result={result} names={nameOf} onClose={() => setResult(null)}/>}
    {showRules && <Rules onClose={() => setShowRules(false)}/>}
  </div>;
}
