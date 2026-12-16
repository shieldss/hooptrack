(() => {
    'use strict';
    const VERSION = '2.3.0', STORAGE_KEY = 'hooptrack-v1';
    // Adjust these values to reshape only the photo frame's top-left and bottom-right corners.
    const PHOTO_FRAME_CHAMFERS = { topLeft: 25, bottomRight: 44 };
    // Edit these values to control the score's font, size, weight, style, and decoration.
    const CARD_SCORE_STYLE = { fontFamily: 'Impact, Haettenschweiler, Arial Narrow, sans-serif', fontSize: 80, fontWeight: '800', fontStyle: 'italic', textDecoration: 'none', letterSpacing: -1 };
    const basePeriod = () => ({ ftMade: 0, ftMiss: 0, twoMade: 0, twoMiss: 0, threeMade: 0, threeMiss: 0, assists: 0, rebounds: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0 });
    const initial = { games: [], activeGameId: null, playerName: '', jerseyNumber: '', playerPhoto: '', seasonName: '', leagueName: '', teamName: '', settings: { theme: 'system', haptics: true, wakeLock: true, playTime: false, graphicTemplate: 'bold', graphicColors: null }, filters: { dashboardSeason: '', dashboardLeague: '', season: '', seasonLeague: '', historySeason: '', historyLeague: '', historySort: 'newest', favoritesOnly: false, historySearch: '' } };
    const clone = o => JSON.parse(JSON.stringify(o));
    let state = loadState(), wakeLock = null, timerHandle = null, currentView = 'home', cardPhoto = null, cardBlob = null, profilePhotoImage = null, graphicGame = null, graphicPhoto = null, graphicOriginalPhoto = null;
    const cardLogo = new Image(); cardLogo.src = './icons/icon-512.png'; const cardBackgroundImage = new Image(); cardBackgroundImage.src = './images/bg.png';
    const $ = id => document.getElementById(id), $$ = sel => [...document.querySelectorAll(sel)];
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    function setImage(el, src) { el.src = src || ''; el.classList.toggle('hidden', !src) }
    function setProfilePhoto(src) { profilePhotoImage = null; if (!src) return; const img = new Image(); img.onload = () => { profilePhotoImage = img; renderHome(); renderGame() }; img.src = src }
    setProfilePhoto(state.playerPhoto);
    const id = () => crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2);
    function normalizePeriod(p = {}) { const n = basePeriod(); if ('ft' in p) { n.ftMade = +p.ft || 0; n.twoMade = +p.two || 0; n.threeMade = +p.three || 0; } for (const k of Object.keys(n)) if (k in p) n[k] = +p[k] || 0; return n }
    function normalizeGame(g) { let periods = {}; if (g.periods) for (const [k, v] of Object.entries(g.periods)) periods[k] = normalizePeriod(v); else if (g.quarters) for (const [k, v] of Object.entries(g.quarters)) periods['Q' + k] = normalizePeriod(v);['Q1', 'Q2', 'Q3', 'Q4'].forEach(k => periods[k] ??= basePeriod()); return { ...g, seasonName: g.seasonName || 'Unassigned', leagueName: g.leagueName || 'Unassigned', teamName: g.teamName || 'Unassigned', notes: g.notes || '', favorite: !!g.favorite, teamScore: g.teamScore === '' || g.teamScore == null ? '' : Math.max(0, +g.teamScore || 0), opponentScore: g.opponentScore === '' || g.opponentScore == null ? '' : Math.max(0, +g.opponentScore || 0), periods, activePeriod: g.activePeriod || (g.activeQuarter ? 'Q' + g.activeQuarter : 'Q1'), events: Array.isArray(g.events) ? g.events.map(e => ({ ...e, period: e.period || (e.quarter ? 'Q' + e.quarter : 'Q1'), stat: mapLegacyStat(e.stat) })) : [], achievements: g.achievements || {}, playTimeMs: +g.playTimeMs || 0, isPlaying: !!g.isPlaying, playStartedAt: g.playStartedAt || null }; }
    function mapLegacyStat(s) { return ({ ft: 'ftMade', two: 'twoMade', three: 'threeMade' })[s] || s }
    function loadState() { try { const raw = localStorage.getItem(STORAGE_KEY); if (!raw) return clone(initial); const p = JSON.parse(raw); const merged = { ...clone(initial), ...p, settings: { ...initial.settings, ...p.settings }, filters: { ...initial.filters, ...p.filters }, games: (p.games || []).map(normalizeGame) }; if (!merged.playerName && merged.games.length) merged.playerName = [...merged.games].reverse().find(g => g.playerName)?.playerName || ''; if (!merged.seasonName) merged.seasonName = [...merged.games].reverse().find(g => g.seasonName)?.seasonName || ''; if (!merged.leagueName) merged.leagueName = [...merged.games].reverse().find(g => g.leagueName)?.leagueName || ''; if (!merged.teamName) merged.teamName = [...merged.games].reverse().find(g => g.teamName)?.teamName || ''; return merged } catch (e) { return clone(initial) } }
    const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); const activeGame = () => state.games.find(g => g.id === state.activeGameId) || null;
    function fmtDate(s) { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(y, m - 1, d)) }
    function periodPoints(p) { return p.ftMade + p.twoMade * 2 + p.threeMade * 3 }
    function totals(g) { const t = basePeriod(); for (const p of Object.values(g.periods || {})) for (const k in t) t[k] += +p[k] || 0; const fgMade = t.twoMade + t.threeMade, fgAtt = fgMade + t.twoMiss + t.threeMiss, threeAtt = t.threeMade + t.threeMiss, ftAtt = t.ftMade + t.ftMiss; return { ...t, points: t.ftMade + t.twoMade * 2 + t.threeMade * 3, fgMade, fgAtt, threeAtt, ftAtt, fgPct: pct(fgMade, fgAtt), twoPct: pct(t.twoMade, t.twoMade + t.twoMiss), threePct: pct(t.threeMade, threeAtt), ftPct: pct(t.ftMade, ftAtt), efgPct: fgAtt ? ((fgMade + .5 * t.threeMade) / fgAtt * 100) : 0, minutes: playMinutes(g) } }
    const pct = (m, a) => a ? m / a * 100 : 0; const f1 = n => (+n || 0).toFixed(1); const fp = n => `${f1(n)}%`;
    function hasFinalScore(g) { return g.teamScore !== '' && g.teamScore != null && g.opponentScore !== '' && g.opponentScore != null }
    function finalScoreText(g) { return hasFinalScore(g) ? `${g.teamName || 'Team'} ${g.teamScore}, ${g.opponent || 'Opponent'} ${g.opponentScore}` : '' }
    function resultText(g) { if (!hasFinalScore(g)) return ''; return +g.teamScore > +g.opponentScore ? 'Win' : +g.teamScore < +g.opponentScore ? 'Loss' : 'Tie' }
    function playMilliseconds(g) { return (g.playTimeMs || 0) + (g.isPlaying && g.playStartedAt ? Date.now() - g.playStartedAt : 0) } function playMinutes(g) { return playMilliseconds(g) / 60000 } function timeText(ms) { const s = Math.floor(ms / 1000), m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}` }
    function achievementList(g) { const t = totals(g), out = [], dd = [t.points, t.assists, t.rebounds, t.steals, t.blocks].filter(v => v >= 10).length; if (dd >= 3) out.push(['Triple-Double', 'purple', '🏆']); else if (dd >= 2) out.push(['Double-Double', 'gold', '★']); if (t.points >= 30) out.push(['30 Point Game', 'gold', '🔥']); else if (t.points >= 20) out.push(['20 Point Game', 'gold', '🔥']); if (t.threeMade >= 5) out.push(['5 Threes', 'green', '🎯']); if (t.blocks >= 5) out.push(['5 Blocks', 'green', '🧱']); if (t.steals >= 5) out.push(['5 Steals', 'green', '🖐']); if (t.assists >= 10) out.push(['10 Assists', 'green', '🎁']); if (t.rebounds >= 10) out.push(['10 Rebounds', 'green', '💪']); return out }
    function achievementBadges(g) { return achievementList(g).map(([n, c, i]) => `<span class="badge ${c}">${i} ${esc(n)}</span>`).join('') }
    function checkReward(g) { const now = achievementList(g).map(x => x[0]); g.achievements ||= {}; for (const name of now) { if (!g.achievements[name]) { g.achievements[name] = true; return name } } return null }
    let milestoneTimeout;
    function showReward(name) {
      clearTimeout(milestoneTimeout);
      $('liveMilestone').textContent = '★ ' + name;
      milestoneTimeout = setTimeout(() => { $('liveMilestone').textContent = '' }, 4500);
      vibrate([60, 40, 80]);
    }
    function vibrate(pattern = 18) { if (state.settings.haptics && navigator.vibrate) navigator.vibrate(pattern) }
    function applyTheme() { let t = state.settings.theme; if (t === 'system') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; document.documentElement.dataset.theme = t; $('themeSelect').value = state.settings.theme; document.querySelector('meta[name="theme-color"]').content = t === 'light' ? '#f4f7fb' : '#07111f' }
    function unique(field) { return [...new Set(state.games.map(g => g[field]).filter(Boolean))].sort((a, b) => a.localeCompare(b)) }
    function fillSelect(el, vals, selected, allLabel) { el.innerHTML = `<option value="">${allLabel}</option>` + vals.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join(''); el.value = vals.includes(selected) ? selected : '' }
    function completed(games) { return games.filter(g => g.endedAt) } function agg(games) { const gs = completed(games), sum = { points: 0, assists: 0, rebounds: 0, steals: 0, blocks: 0, turnovers: 0, fouls: 0, fgMade: 0, fgAtt: 0, threeMade: 0, threeAtt: 0, ftMade: 0, ftAtt: 0 }; for (const g of gs) { const t = totals(g); for (const k in sum) sum[k] += t[k] || 0 } return { games: gs, sum, avg: k => gs.length ? sum[k] / gs.length : 0, fgPct: pct(sum.fgMade, sum.fgAtt), threePct: pct(sum.threeMade, sum.threeAtt), ftPct: pct(sum.ftMade, sum.ftAtt) } }
    function statCard(label, val) { return `<div class="stat-card"><span>${label}</span><strong>${val}</strong></div>` }
    function shootingCards(t) { return `<div class="shooting-summary"><div><span>FG</span><strong>${t.fgMade}/${t.fgAtt}</strong><em>${fp(t.fgPct)}</em></div><div><span>2PT</span><strong>${t.twoMade}/${t.twoMade + t.twoMiss}</strong><em>${fp(t.twoPct)}</em></div><div><span>3PT</span><strong>${t.threeMade}/${t.threeAtt}</strong><em>${fp(t.threePct)}</em></div><div><span>FT</span><strong>${t.ftMade}/${t.ftAtt}</strong><em>${fp(t.ftPct)}</em></div><div><span>eFG</span><strong>${fp(t.efgPct)}</strong><em>effective</em></div></div>` }
    function setView(v) { if (v === 'game' && !activeGame()) { const latest = [...state.games].reverse().find(g => !g.endedAt) || state.games.at(-1); if (latest) state.activeGameId = latest.id; else v = 'home' } currentView = v; $$('.view').forEach(x => x.classList.remove('active')); $(`${v}View`).classList.add('active'); $$('.bottom-nav button').forEach(b => b.classList.toggle('active', b.dataset.view === v)); renderAll(); if (v === 'game') requestWake(); else releaseWake() }
    function scopedGames(season, league) { return state.games.filter(g => (!season || g.seasonName === season) && (!league || g.leagueName === league)) }
    function renderAll() { renderHeader(); renderHome(); renderGame(); renderSeason(); renderHistory(); renderCardBuilder(); renderSettings() }
    function renderHeader() { $('headerContext').textContent = state.playerName ? `${state.playerName}${state.jerseyNumber ? ` • #${state.jerseyNumber}` : ''} • ${state.seasonName || 'No season'}` : 'One-player basketball tracker' }
    function renderHome() { $('homePlayerName').textContent = state.playerName || 'Set player in Settings'; $('homeSeasonName').textContent = state.seasonName || 'No season'; $('homeLeagueName').textContent = state.leagueName || 'No league'; $('homeTeamName').textContent = state.teamName || 'No team'; setImage($('homePlayerPhoto'), state.playerPhoto); const seasons = unique('seasonName'), leagues = unique('leagueName'); fillSelect($('dashboardSeasonFilter'), seasons, state.filters.dashboardSeason, 'All seasons'); fillSelect($('dashboardLeagueFilter'), leagues, state.filters.dashboardLeague, 'All leagues'); const gs = scopedGames(state.filters.dashboardSeason, state.filters.dashboardLeague), a = agg(gs); $('scopeLabel').textContent = [state.filters.dashboardSeason, state.filters.dashboardLeague].filter(Boolean).join(' • ') || 'All games'; $('overviewStats').innerHTML = statCard('Games', a.games.length) + statCard('PPG', f1(a.avg('points'))) + statCard('RPG', f1(a.avg('rebounds'))) + statCard('APG', f1(a.avg('assists'))) + statCard('SPG', f1(a.avg('steals'))) + statCard('BPG', f1(a.avg('blocks'))); const metrics = [['Points', 'points'], ['Rebounds', 'rebounds'], ['Assists', 'assists'], ['Steals', 'steals'], ['Blocks', 'blocks']]; $('seasonHighs').innerHTML = metrics.map(([l, k]) => { let best = null, val = -1; for (const g of a.games) { const n = totals(g)[k]; if (n > val) { val = n; best = g } } return `<div class="high-item"><span>${l}</span><b>${val < 0 ? 0 : val}</b></div>` }).join(''); const last = a.games.slice().sort((x, y) => (y.date || '').localeCompare(x.date || '')).slice(0, 5), la = agg(last); $('lastFiveStats').innerHTML = statCard('PPG', f1(la.avg('points'))) + statCard('RPG', f1(la.avg('rebounds'))) + statCard('APG', f1(la.avg('assists'))) + statCard('SPG', f1(la.avg('steals'))) + statCard('BPG', f1(la.avg('blocks'))); $('recentGames').innerHTML = last.slice(0, 3).map(gameCard).join('') || '<div class="empty">No completed games yet.</div>'; drawTrend(last.slice().reverse(), $('trendMetric').value) }
    function gameCard(g, history = false) { const t = totals(g), score = finalScoreText(g), result = resultText(g); return `<article class="game-card" data-game-card="${g.id}"><div class="game-card-top"><div>${history ? `<label class="check"><input type="checkbox" data-compare="${g.id}"> Compare</label>` : ''}<div class="eyebrow">${g.endedAt ? 'FINAL' : 'IN PROGRESS'} ${g.favorite ? '<span class="favorite-star">★</span>' : ''}</div><h3>vs ${esc(g.opponent)}</h3><div class="muted small">${fmtDate(g.date)} • ${esc(g.seasonName)} • ${esc(g.leagueName)} • ${esc(g.teamName)}</div>${score ? `<div class="score-result">${esc(score)}</div>` : ''}<div class="badge-row">${achievementBadges(g)}</div></div><div class="score"><div>${t.points}</div><span class="muted small">PTS</span></div></div><div class="meta-row">${result ? `<span class="pill">${result}</span>` : ''}<span class="pill">${t.rebounds} REB</span><span class="pill">${t.assists} AST</span><span class="pill">${t.steals} STL</span><span class="pill">${t.blocks} BLK</span><span class="pill">${fp(t.fgPct)} FG</span></div><div class="game-actions"><button class="icon-action" data-view-game="${g.id}" title="View" aria-label="View">◉</button>${g.endedAt ? `<button class="secondary graphic-action" data-create-graphic="${g.id}" type="button" title="Create Graphic">✦ Create Graphic</button>` : ''}<button class="icon-action" data-share-game="${g.id}" title="Share" aria-label="Share">↗</button><button class="icon-action" data-favorite-game="${g.id}" title="Favorite" aria-label="Favorite">${g.favorite ? '★' : '☆'}</button><button class="icon-action" data-delete-game="${g.id}" title="Delete" aria-label="Delete">⌫</button></div></article>` }
    function drawTrend(games, metric) { const c = $('trendCanvas'), ctx = c.getContext('2d'), dpr = devicePixelRatio || 1, w = c.clientWidth || 700, h = Math.min(320, Math.max(220, w * .42)); c.width = w * dpr; c.height = h * dpr; ctx.scale(dpr, dpr); ctx.clearRect(0, 0, w, h); const style = getComputedStyle(document.documentElement), border = style.getPropertyValue('--border'), muted = style.getPropertyValue('--muted'), accent = style.getPropertyValue('--accent2'); ctx.strokeStyle = border; ctx.fillStyle = muted; ctx.font = '12px system-ui'; for (let i = 0; i < 4; i++) { const y = 24 + i * (h - 60) / 3; ctx.beginPath(); ctx.moveTo(36, y); ctx.lineTo(w - 12, y); ctx.stroke() } if (!games.length) { ctx.fillText('No games to chart', 40, h / 2); return } const vals = games.map(g => metric === 'fgPct' ? totals(g).fgPct : totals(g)[metric]), max = Math.max(1, ...vals); ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.beginPath(); vals.forEach((v, i) => { const x = 40 + (w - 60) * (vals.length === 1 ? .5 : i / (vals.length - 1)), y = 24 + (h - 60) * (1 - v / max); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); ctx.fillStyle = accent; ctx.fillRect(x - 3, y - 3, 6, 6); ctx.fillStyle = muted; ctx.fillText(games[i].opponent.slice(0, 8), Math.max(2, x - 20), h - 12) }); ctx.stroke() }
    function periodOrder(g) { const keys = Object.keys(g.periods); return keys.sort((a, b) => { const n = x => x.startsWith('Q') ? +x.slice(1) : 4 + (+x.slice(2) || 1); return n(a) - n(b) }) }
    function ensurePeriod(g, p) { g.periods[p] ??= basePeriod() }
    const liveCountButtons = {
      rebounds: 'btnRebounds', assists: 'btnAssists', steals: 'btnSteals',
      blocks: 'btnBlocks', turnovers: 'btnTurnovers', fouls: 'btnFouls'
    };
    let renderedLiveGameId = null;
    function setGameDetails(open, bringIntoView = false) {
      const panel = $('liveGameDetails');
      panel.hidden = !open;
      ['toggleGameDetailsBtn', 'openGameDetails'].forEach(key => $(key).setAttribute('aria-expanded', String(open)));
      $('toggleGameDetailsBtn').textContent = open ? 'Hide game details' : 'Game details';
      $('openGameDetails').setAttribute('aria-label', open ? 'Hide game details' : 'Show game details');
      if (open && bringIntoView) {
        panel.scrollIntoView({ block: 'start' });
        $('toggleGameDetailsBtn').focus({ preventScroll: true });
      }
    }
    function renderLiveClock(g) {
      $('livePlayTimeCard').classList.toggle('hidden', !state.settings.playTime);
      $('playTime').textContent = timeText(playMilliseconds(g));
      $('playStatus').textContent = g.endedAt ? 'Playing time' : g.isPlaying ? 'On court' : 'On bench';
      $('togglePlayBtn').disabled = !!g.endedAt;
      $('togglePlayBtn').textContent = g.isPlaying ? 'Bench player' : 'Put in game';
    }
    function renderGame() {
      const g = activeGame(); if (!g) return;
      const changedGame = renderedLiveGameId !== g.id;
      if (changedGame) {
        renderedLiveGameId = g.id;
        setGameDetails(false);
        clearTimeout(milestoneTimeout);
        $('liveMilestone').textContent = '';
      }
      const t = totals(g), periods = periodOrder(g);
      $('liveToolbarTitle').textContent = g.endedAt ? 'Completed game' : 'Live game';
      $('liveGameState').classList.toggle('ended', !!g.endedAt);
      $('liveGameStateText').textContent = g.endedAt ? 'Final' : 'Game in progress';
      $('gameMeta').textContent = `${fmtDate(g.date)} • ${g.seasonName} • ${g.leagueName} • ${g.teamName}`;
      $('gameOpponent').textContent = `vs. ${g.opponent}`;
      $('gameSubmeta').textContent = `${g.playerName}${g.jerseyNumber ? ` • #${g.jerseyNumber}` : ''}`;
      $('livePoints').textContent = t.points;
      const periodBar = $('periodBar');
      const periodSet = JSON.stringify([periods, !!g.endedAt]);
      if (periodBar.dataset.periodSet !== periodSet) {
        periodBar.dataset.periodSet = periodSet;
        periodBar.innerHTML = periods.map(p => `<button class="period-btn" data-period="${esc(p)}" type="button">${esc(p)}</button>`).join('') + (!g.endedAt ? '<button id="addOTBtn" class="period-btn" type="button" aria-label="Add overtime period">+ OT</button>' : '');
      }
      periodBar.querySelectorAll('[data-period]').forEach(button => {
        const selected = button.dataset.period === g.activePeriod;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-pressed', String(selected));
        button.disabled = !!g.endedAt;
      });
      $('shootingLine').innerHTML = shootingCards(t);
      Object.entries(liveCountButtons).forEach(([stat, target]) => {
        const count = $(target);
        count.textContent = t[stat];
        count.parentElement.setAttribute('aria-label', `${eventLabel(stat)}, ${t[stat]}. Add ${eventLabel(stat).toLowerCase()}`);
      });
      if (changedGame || $('finalScoreSaved').textContent !== 'Unsaved') {
        $('teamScoreInput').value = g.teamScore;
        $('opponentScoreInput').value = g.opponentScore;
        $('finalScoreSaved').textContent = 'Saved';
      }
      $('gameNotes').value = g.notes;
      $('gameNotes').disabled = !!g.endedAt;
      $('periodTableBody').innerHTML = periods.map(k => { const p = g.periods[k], fg = p.twoMade + p.threeMade, fa = fg + p.twoMiss + p.threeMiss; return `<tr><td>${esc(k)}</td><td>${periodPoints(p)}</td><td>${fg}/${fa}</td><td>${p.threeMade}/${p.threeMade + p.threeMiss}</td><td>${p.ftMade}/${p.ftMade + p.ftMiss}</td><td>${p.assists}</td><td>${p.rebounds}</td><td>${p.steals}</td><td>${p.blocks}</td><td>${p.turnovers}</td><td>${p.fouls}</td></tr>` }).join('');
      $('eventLog').innerHTML = g.events.slice().reverse().map(e => `<div class="event-item"><span class="event-period">${esc(e.period)}</span><span>${esc(eventLabel(e.stat))}</span><button class="event-delete" data-delete-event="${esc(e.id)}" title="Delete event" aria-label="Delete ${esc(e.period)} ${esc(eventLabel(e.stat))}"${g.endedAt ? ' disabled' : ''}>⌫</button></div>`).join('') || '<div class="empty">No events yet.</div>';
      const lastEvent = g.events.at(-1);
      const lastText = lastEvent ? `Last logged: ${lastEvent.period} ${eventLabel(lastEvent.stat).toLowerCase()}` : 'No events logged';
      if ($('lastLiveEvent').textContent !== lastText) $('lastLiveEvent').textContent = lastText;
      $('undoLabel').textContent = lastEvent ? `Undo ${lastEvent.period} ${eventLabel(lastEvent.stat).toLowerCase().replace(/^\+\d\s+/, '')}` : 'Undo last';
      $('undoBtn').disabled = !!g.endedAt || !lastEvent;
      $('endGameBtn').classList.toggle('hidden', !!g.endedAt);
      $('resumeGameBtn').classList.toggle('hidden', !g.endedAt);
      $('favoriteBtn').textContent = g.favorite ? '★ Favorited' : '☆ Favorite';
      $$('[data-stat]').forEach(b => b.disabled = !!g.endedAt);
      renderLiveClock(g);
    }
    function eventLabel(s) { return ({ ftMade: '+1 Free throw', ftMiss: 'Missed free throw', twoMade: '+2 Field goal', twoMiss: 'Missed 2PT', threeMade: '+3 Three-pointer', threeMiss: 'Missed 3PT', assists: 'Assist', rebounds: 'Rebound', steals: 'Steal', blocks: 'Block', turnovers: 'Turnover', fouls: 'Personal foul' })[s] || s }
    function logStat(stat) { const g = activeGame(); if (!g || g.endedAt) return; ensurePeriod(g, g.activePeriod); g.periods[g.activePeriod][stat] = (g.periods[g.activePeriod][stat] || 0) + 1; g.events.push({ id: id(), stat, period: g.activePeriod, at: Date.now() }); const reward = checkReward(g); save(); renderGame(); vibrate(); if (reward) showReward(reward) }
    function deleteEvent(eid) { const g = activeGame(); if (!g || g.endedAt) return; const i = g.events.findIndex(e => e.id === eid); if (i < 0) return; const e = g.events[i]; if (g.periods[e.period] && g.periods[e.period][e.stat] > 0) g.periods[e.period][e.stat]--; g.events.splice(i, 1); save(); renderGame(); vibrate([20, 30, 20]) }
    function togglePlaying() { const g = activeGame(); if (!g || g.endedAt || !state.settings.playTime) return; if (g.isPlaying) { g.playTimeMs += Date.now() - g.playStartedAt; g.isPlaying = false; g.playStartedAt = null } else { g.isPlaying = true; g.playStartedAt = Date.now() } save(); renderGame() }
    function readScoreInput(id) { const v = $(id).value.trim(); return v === '' ? '' : Math.max(0, Math.floor(+v || 0)) }
    function saveFinalScore() { const g = activeGame(); if (!g) return; g.teamScore = readScoreInput('teamScoreInput'); g.opponentScore = readScoreInput('opponentScoreInput'); save(); $('finalScoreSaved').textContent = 'Saved'; renderHome(); renderHistory() }
    async function requestWake() { if (!state.settings.wakeLock || !activeGame() || activeGame().endedAt || !('wakeLock' in navigator)) return; try { wakeLock = await navigator.wakeLock.request('screen') } catch { } }
    async function releaseWake() { try { await wakeLock?.release() } catch { } wakeLock = null }
    function renderSeason() { const seasons = unique('seasonName'), leagues = unique('leagueName'); fillSelect($('seasonFilter'), seasons, state.filters.season, 'All seasons'); fillSelect($('seasonLeagueFilter'), leagues, state.filters.seasonLeague, 'All leagues'); const gs = scopedGames(state.filters.season, state.filters.seasonLeague), a = agg(gs); const record = completed(gs).reduce((r, g) => { if (g.teamScore === '' || g.opponentScore === '') return r; if (g.teamScore > g.opponentScore) r.wins++; else if (g.teamScore < g.opponentScore) r.losses++; else r.ties++; return r }, { wins: 0, losses: 0, ties: 0 }); $('seasonRecord').innerHTML = `<div><strong>${record.wins}-${record.losses}${record.ties ? `-${record.ties}` : ''}</strong><span class="eyebrow">TEAM RECORD</span></div>`; $('seasonSummary').innerHTML = statCard('Games', a.games.length) + statCard('PPG', f1(a.avg('points'))) + statCard('RPG', f1(a.avg('rebounds'))) + statCard('APG', f1(a.avg('assists'))) + statCard('FG%', fp(a.fgPct)) + statCard('3PT%', fp(a.threePct)); const ordered = completed(gs).slice().sort((x, y) => (y.date || '').localeCompare(x.date || '')), recent = agg(ordered.slice(0, 5)), previous = agg(ordered.slice(5, 10)); $('recentComparison').innerHTML = [['Last 5', recent], ['Previous 5', previous]].map(([label, x]) => `<div class="league-card"><h3>${label}</h3><div class="meta-row"><span class="pill">${x.games.length} GP</span><span class="pill">${f1(x.avg('points'))} PPG</span><span class="pill">${f1(x.avg('rebounds'))} RPG</span><span class="pill">${f1(x.avg('assists'))} APG</span><span class="pill">${fp(x.fgPct)} FG</span></div></div>`).join(''); const byLeague = unique('leagueName').map(l => [l, agg(scopedGames(state.filters.season, l))]).filter(([, x]) => x.games.length); $('leagueComparison').innerHTML = byLeague.map(([l, x]) => `<div class="league-card"><h3>${esc(l)}</h3><div class="meta-row"><span class="pill">${x.games.length} GP</span><span class="pill">${f1(x.avg('points'))} PPG</span><span class="pill">${f1(x.avg('rebounds'))} RPG</span><span class="pill">${f1(x.avg('assists'))} APG</span><span class="pill">${fp(x.fgPct)} FG</span></div></div>`).join('') || '<div class="empty">No league data.</div>'; const counts = {}; for (const g of completed(gs)) for (const [name] of achievementList(g)) counts[name] = (counts[name] || 0) + 1; $('achievementSummary').innerHTML = Object.entries(counts).map(([n, c]) => `<div class="achievement-card"><h3>${esc(n)}</h3><strong>${c}</strong><div class="muted small">game${c === 1 ? '' : 's'}</div></div>`).join('') || '<div class="empty">No achievements yet.</div>' }
    function historyGames() { let gs = state.games.filter(g => (!state.filters.historySeason || g.seasonName === state.filters.historySeason) && (!state.filters.historyLeague || g.leagueName === state.filters.historyLeague) && (!state.filters.favoritesOnly || g.favorite)); const q = state.filters.historySearch.trim().toLowerCase(); if (q) gs = gs.filter(g => (g.opponent + ' ' + g.notes + ' ' + g.teamName).toLowerCase().includes(q)); const s = state.filters.historySort; return gs.sort((a, b) => s === 'oldest' ? (a.date || '').localeCompare(b.date || '') : s === 'points' ? totals(b).points - totals(a).points : s === 'opponent' ? a.opponent.localeCompare(b.opponent) : (b.date || '').localeCompare(a.date || '')) }
    function renderHistory() { fillSelect($('historySeasonFilter'), unique('seasonName'), state.filters.historySeason, 'All seasons'); fillSelect($('historyLeagueFilter'), unique('leagueName'), state.filters.historyLeague, 'All leagues'); $('historySort').value = state.filters.historySort; $('favoritesOnly').checked = state.filters.favoritesOnly; $('historySearch').value = state.filters.historySearch; $('historyList').innerHTML = historyGames().map(g => gameCard(g, true)).join('') || '<div class="empty">No games match these filters.</div>'; updateCompareBtn() }
    function renderCardBuilder() { const games = completed(state.games).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')), seasons = unique('seasonName'), type = $('cardTypeSelect').value; $('cardGameSelect').innerHTML = games.map(g => `<option value="${g.id}">${fmtDate(g.date)} vs ${esc(g.opponent)}</option>`).join('') || '<option value="">No completed games</option>'; $('cardSeasonSelect').innerHTML = seasons.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('') || '<option value="">No seasons</option>'; $('cardGameWrap').classList.toggle('hidden', type !== 'game'); $('cardSeasonWrap').classList.toggle('hidden', type !== 'season') }
    function updateCompareBtn() { const n = $$('[data-compare]:checked').length; $('compareBtn').disabled = n !== 2; $('compareBtn').textContent = n === 2 ? 'Compare 2 games' : 'Compare selected' }
    function renderSettings() { $('settingsPlayer').value = state.playerName; $('settingsJersey').value = state.jerseyNumber; const preview = $('settingsPhotoPreview'); setImage(preview, state.playerPhoto); $('removeProfilePhotoBtn').classList.toggle('hidden', !state.playerPhoto); $('settingsSeason').value = state.seasonName; $('settingsLeague').value = state.leagueName; $('settingsTeam').value = state.teamName; $('themeSelect').value = state.settings.theme; $('hapticsToggle').checked = state.settings.haptics; $('wakeLockToggle').checked = state.settings.wakeLock; $('playTimeToggle').checked = state.settings.playTime }
    function startGame() { const player = state.playerName.trim(); if (!player) { alert('Set the player name in Settings first.'); return } const g = { id: id(), playerName: player, jerseyNumber: state.jerseyNumber, playerPhoto: state.playerPhoto, opponent: $('opponentInput').value.trim(), date: $('gameDateInput').value, seasonName: $('gameSeasonInput').value.trim() || 'Unassigned', leagueName: $('gameLeagueInput').value.trim() || 'Unassigned', teamName: $('gameTeamInput').value.trim() || 'Unassigned', notes: '', favorite: false, teamScore: '', opponentScore: '', periods: { Q1: basePeriod(), Q2: basePeriod(), Q3: basePeriod(), Q4: basePeriod() }, activePeriod: 'Q1', events: [], achievements: {}, createdAt: Date.now(), endedAt: null, playTimeMs: 0, isPlaying: false, playStartedAt: null }; state.games.push(g); state.activeGameId = g.id; save(); $('newGameDialog').close(); setView('game') }
    function endGame() {
        const g = activeGame(); if (!g || g.endedAt) return;
        g.teamScore = readScoreInput('teamScoreInput');
        g.opponentScore = readScoreInput('opponentScoreInput');
        if (g.isPlaying) { g.playTimeMs += Date.now() - g.playStartedAt; g.isPlaying = false; g.playStartedAt = null; }
        g.endedAt = Date.now();
        $('finalScoreSaved').textContent = 'Saved';
        save(); releaseWake(); renderAll(); showSummary(g);
    }
    function renderSummary(g) {
        const line = totals(g), result = resultText(g);
        $('summaryResult').classList.toggle('hidden', !result);
        $('summaryResult').textContent = result;
        $('summaryResult').dataset.result = result.toLowerCase();
        $('summaryFinalScore').classList.toggle('hidden', !result);
        $('summaryFinalScore').textContent = result ? `${g.teamScore}–${g.opponentScore}` : '';
        if (result) $('summaryFinalScore').setAttribute('aria-label', finalScoreText(g));
        else $('summaryFinalScore').removeAttribute('aria-label');
        $('summaryMissingScore').classList.toggle('hidden', !!result);
        $('summaryOpponent').textContent = `vs. ${g.opponent || 'Opponent'}`;
        $('summaryPlayer').textContent = g.playerName || 'Player';
        $('summaryJersey').textContent = g.jerseyNumber || 'HT';
        $('summaryPlayerMeta').textContent = [g.jerseyNumber ? `#${g.jerseyNumber}` : '', g.teamName === 'Unassigned' ? '' : g.teamName, fmtDate(g.date)].filter(Boolean).join(' · ');
        setImage($('summaryPhoto'), g.playerPhoto || state.playerPhoto);
        $('summaryStats').innerHTML = [['Points', line.points], ['Rebounds', line.rebounds], ['Assists', line.assists]].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('');
        $('summaryBadges').innerHTML = achievementBadges(g);
        $('summaryExtraStats').innerHTML = statCard('STL', line.steals) + statCard('BLK', line.blocks) + statCard('TO', line.turnovers) + statCard('PF', line.fouls) + statCard('MIN', f1(line.minutes));
        $('summaryShooting').innerHTML = `<h3>Shooting</h3>${shootingCards(line)}`;
        $('summaryPeriods').innerHTML = `<table><caption>Period breakdown</caption><thead><tr><th scope="col">Period</th><th scope="col">PTS</th><th scope="col">FG</th><th scope="col">3PT</th><th scope="col">FT</th><th scope="col">REB</th><th scope="col">AST</th><th scope="col">STL</th><th scope="col">BLK</th><th scope="col">TO</th><th scope="col">PF</th></tr></thead><tbody>${periodOrder(g).map(k => { const p = g.periods[k], fg = p.twoMade + p.threeMade; return `<tr><th scope="row">${esc(k)}</th><td>${periodPoints(p)}</td><td>${fg}/${fg + p.twoMiss + p.threeMiss}</td><td>${p.threeMade}/${p.threeMade + p.threeMiss}</td><td>${p.ftMade}/${p.ftMade + p.ftMiss}</td><td>${p.rebounds}</td><td>${p.assists}</td><td>${p.steals}</td><td>${p.blocks}</td><td>${p.turnovers}</td><td>${p.fouls}</td></tr>`; }).join('')}</tbody></table>`;
        $('summaryNotesWrap').classList.toggle('hidden', !g.notes.trim());
        $('summaryNotes').textContent = g.notes;
        $('summaryScoreAction').textContent = result ? 'Edit final score' : 'Add final score';
        $('summaryTeamScore').value = g.teamScore;
        $('summaryOpponentScore').value = g.opponentScore;
        $('summaryResume').classList.toggle('hidden', !g.endedAt);
    }
    function showSummary(g) {
        $('summaryBoxScore').open = false;
        $('summaryScoreEditor').open = false;
        $('summaryScoreStatus').textContent = '';
        renderSummary(g);
        if (!$('summaryDialog').open) $('summaryDialog').showModal();
    }
    function shareText(g) { const t = totals(g), score = finalScoreText(g); return `HoopTrack — ${g.playerName}\nvs ${g.opponent} • ${fmtDate(g.date)}\n${g.seasonName} • ${g.leagueName} • ${g.teamName}${score ? `\nFinal: ${score}${resultText(g) ? ` • ${resultText(g)}` : ''}` : ''}\n\nPTS ${t.points} | REB ${t.rebounds} | AST ${t.assists} | STL ${t.steals} | BLK ${t.blocks} | TO ${t.turnovers} | PF ${t.fouls}\nFG ${t.fgMade}/${t.fgAtt} (${fp(t.fgPct)}) | 3PT ${t.threeMade}/${t.threeAtt} (${fp(t.threePct)}) | FT ${t.ftMade}/${t.ftAtt} (${fp(t.ftPct)})\n${achievementList(g).map(x => x[0]).join(' • ')}${g.notes ? `\n\nNotes:\n${g.notes}` : ''}` }
    async function shareGame(g) { const text = shareText(g); try { if (navigator.share) await navigator.share({ title: `HoopTrack vs ${g.opponent}`, text }); else { await navigator.clipboard.writeText(text); alert('Game summary copied.') } } catch { } }
    function loadImageSource(src) { return new Promise((resolve, reject) => { if (!src) return resolve(null); const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src }) }
    function graphicDefaults() { return { primary: '#153a70', secondary: '#0b1f3a', accent: '#ff7a1a' } }
    function colorDistance(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) }
    function photoColors(image) {
        if (!image?.naturalWidth) return graphicDefaults();
        const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
        c.width = c.height = 72;
        ctx.drawImage(image, 0, 0, c.width, c.height);
        const buckets = new Map();
        for (let i = 0, px = ctx.getImageData(0, 0, c.width, c.height).data; i < px.length; i += 4) {
            const [r, g, b] = [px[i], px[i + 1], px[i + 2]], max = Math.max(r, g, b), min = Math.min(r, g, b), saturation = max - min, lightness = (max + min) / 510;
            if (saturation < 28 || lightness < .08 || lightness > .92) continue;
            const key = [r >> 4, g >> 4, b >> 4].join(',');
            buckets.set(key, (buckets.get(key) || 0) + saturation * (1 - Math.abs(lightness - .52)));
        }
        const colors = [...buckets.entries()].sort((a, b) => b[1] - a[1]).map(([key]) => key.split(',').map(x => +x * 16 + 8));
        const pick = (fallback, previous = []) => colors.find(color => previous.every(prior => colorDistance(color, prior) > 75)) || fallback;
        const primary = pick([21, 58, 112]), secondary = pick([11, 31, 58], [primary]), accent = pick([255, 122, 26], [primary, secondary]);
        const hex = color => '#' + color.map(value => value.toString(16).padStart(2, '0')).join('');
        return { primary: hex(primary), secondary: hex(secondary), accent: hex(accent) };
    }
    function setGraphicColors(colors, persist = false) { const next = { ...graphicDefaults(), ...colors }; $('graphicPrimaryColor').value = next.primary; $('graphicSecondaryColor').value = next.secondary; $('graphicAccentColor').value = next.accent; if (persist) { state.settings.graphicColors = next; save() } }
    function graphicColors() { return { primary: $('graphicPrimaryColor').value, secondary: $('graphicSecondaryColor').value, accent: $('graphicAccentColor').value } }
    function graphicData(g) {
        const t = totals(g), score = hasFinalScore(g) ? `${g.teamScore} - ${g.opponentScore}` : '';
        return {
            player: g.playerName || state.playerName || 'Player', jersey: g.jerseyNumber || state.jerseyNumber || '', team: g.teamName || state.teamName || 'Team', opponent: g.opponent || 'Opponent', date: fmtDate(g.date), league: g.leagueName || state.leagueName || '', season: g.seasonName || state.seasonName || '',
            points: t.points, finalScore: score, result: resultText(g).toUpperCase(), notes: g.notes || '', achievements: achievementList(g).map(item => item[0]),
            stats: [['REB', t.rebounds], ['AST', t.assists], ['STL', t.steals], ['BLK', t.blocks], ['TO', t.turnovers], ['PF', t.fouls]].filter(([, value]) => value !== '' && value != null), logo: cardLogo
        };
    }
    function renderGraphic() {
        if (!graphicGame || !window.HoopTrackGraphicRenderer) return;
        window.HoopTrackGraphicRenderer.render($('graphicCanvas'), graphicData(graphicGame), { template: $('graphicTemplateSelect').value, colors: graphicColors(), photo: graphicPhoto, photoTransform: { x: +$('graphicPhotoX').value, y: +$('graphicPhotoY').value, scale: +$('graphicPhotoScale').value } });
    }
    async function useGraphicPhoto(source) {
        try {
            const image = typeof source === 'string' ? await loadImageSource(source) : await loadImage(source);
            if (!image) return;
            graphicOriginalPhoto = image;
            graphicPhoto = image;
            setGraphicColors(photoColors(image), true);
            $('graphicStatus').textContent = 'Theme colors matched to photo.';
            renderGraphic();
        } catch { $('graphicStatus').textContent = 'Could not read that photo. Try a different image.'; }
    }
    async function openGraphic(g) {
        if (!g?.endedAt) return;
        graphicGame = g;
        $('graphicTitle').textContent = `vs ${g.opponent}`;
        $('graphicTemplateSelect').value = state.settings.graphicTemplate || 'bold';
        setGraphicColors(state.settings.graphicColors || graphicDefaults());
        $('graphicPhotoX').value = 0; $('graphicPhotoY').value = 0; $('graphicPhotoScale').value = 1;
        $('graphicStatus').textContent = '';
        graphicPhoto = null;
        graphicOriginalPhoto = null;
        $('graphicPhotoInput').value = '';
        const profile = g.playerPhoto || state.playerPhoto;
        if (profile) await useGraphicPhoto(profile); else renderGraphic();
        if (!$('graphicDialog').open) $('graphicDialog').showModal();
    }
    function resetGraphicPhoto() { $('graphicPhotoX').value = 0; $('graphicPhotoY').value = 0; $('graphicPhotoScale').value = 1; renderGraphic() }
    async function removeGraphicBackground() {
        if (!graphicPhoto?.naturalWidth) { $('graphicStatus').textContent = 'Add a player photo before removing its background.'; return; }
        $('graphicStatus').textContent = 'Removing background locally…';
        await new Promise(resolve => setTimeout(resolve, 20));
        try {
            const max = 1200, ratio = Math.min(1, max / Math.max(graphicPhoto.naturalWidth, graphicPhoto.naturalHeight)), w = Math.max(1, Math.round(graphicPhoto.naturalWidth * ratio)), h = Math.max(1, Math.round(graphicPhoto.naturalHeight * ratio));
            const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
            c.width = w; c.height = h; ctx.drawImage(graphicPhoto, 0, 0, w, h);
            const imageData = ctx.getImageData(0, 0, w, h), pixels = imageData.data, samples = [];
            for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]]) for (let dy = 0; dy < 18; dy++) for (let dx = 0; dx < 18; dx++) { const px = Math.min(w - 1, Math.max(0, x + (x ? -dx : dx))), py = Math.min(h - 1, Math.max(0, y + (y ? -dy : dy))), i = (py * w + px) * 4; samples.push([pixels[i], pixels[i + 1], pixels[i + 2]]); }
            const background = samples.reduce((sum, sample) => sum.map((v, i) => v + sample[i]), [0, 0, 0]).map(v => v / samples.length);
            for (let i = 0; i < pixels.length; i += 4) { const distance = Math.hypot(pixels[i] - background[0], pixels[i + 1] - background[1], pixels[i + 2] - background[2]); if (distance < 35) pixels[i + 3] = 0; else if (distance < 70) pixels[i + 3] = Math.round((distance - 35) / 35 * 255); }
            ctx.putImageData(imageData, 0, 0);
            const blob = await new Promise(resolve => c.toBlob(resolve, 'image/png'));
            if (!blob) throw new Error('No image output');
            graphicPhoto = await loadImageSource(URL.createObjectURL(blob));
            $('graphicStatus').textContent = 'Background cleaned locally. You can reset by choosing the photo again.';
            renderGraphic();
        } catch { $('graphicStatus').textContent = 'Background cleanup was unavailable. The original photo is still usable.'; graphicPhoto = graphicOriginalPhoto; renderGraphic(); }
    }
    function graphicFilename() { const slug = value => String(value || 'player').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''); return `hooptrack-${slug(graphicGame?.playerName || state.playerName)}-vs-${slug(graphicGame?.opponent)}-${graphicGame?.date || 'graphic'}.png` }
    async function saveGraphic() { const blob = await new Promise(resolve => $('graphicCanvas').toBlob(resolve, 'image/png')); if (blob) download(graphicFilename(), blob, 'image/png') }
    async function shareGraphic() {
        const blob = await new Promise(resolve => $('graphicCanvas').toBlob(resolve, 'image/png'));
        if (!blob || !graphicGame) return;
        const t = totals(graphicGame), file = new File([blob], graphicFilename(), { type: 'image/png' }), text = `${graphicGame.playerName} vs ${graphicGame.opponent}\n${t.points} PTS${t.rebounds ? ` • ${t.rebounds} REB` : ''}${t.assists ? ` • ${t.assists} AST` : ''}`;
        try { if (navigator.canShare?.({ files: [file] }) && navigator.share) await navigator.share({ title: 'HoopTrack Game Performance', text, files: [file] }); else await saveGraphic() } catch { }
    }
    function backup() { download(`hooptrack-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ ...state, exportedAt: new Date().toISOString(), appVersion: VERSION }, null, 2), 'application/json') }
    function csv() { const rows = [['Date', 'Player', 'Season', 'League', 'Team', 'Opponent', 'Team Score', 'Opponent Score', 'Result', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'TO', 'PF', 'FGM', 'FGA', 'FG%', '3PM', '3PA', '3P%', 'FTM', 'FTA', 'FT%', 'Minutes', 'Favorite', 'Notes']]; for (const g of completed(state.games)) { const t = totals(g); rows.push([g.date, g.playerName, g.seasonName, g.leagueName, g.teamName, g.opponent, g.teamScore, g.opponentScore, resultText(g), t.points, t.rebounds, t.assists, t.steals, t.blocks, t.turnovers, t.fouls, t.fgMade, t.fgAtt, f1(t.fgPct), t.threeMade, t.threeAtt, f1(t.threePct), t.ftMade, t.ftAtt, f1(t.ftPct), f1(t.minutes), g.favorite ? 'Yes' : 'No', g.notes]) } download('hooptrack-games.csv', rows.map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\n'), 'text/csv') }
    function download(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }
    function restore(file) { const r = new FileReader(); r.onload = () => { try { const p = JSON.parse(r.result); if (!Array.isArray(p.games)) throw 0; if (!confirm(`Restore ${p.games.length} games? This replaces current HoopTrack data.`)) return; state = { ...clone(initial), ...p, settings: { ...initial.settings, ...p.settings }, filters: { ...initial.filters, ...p.filters }, games: p.games.map(normalizeGame) }; save(); applyTheme(); renderAll(); alert('HoopTrack backup restored.') } catch { alert('That file is not a valid HoopTrack backup.') } }; r.readAsText(file) }
    function compareSelected() { const ids = $$('[data-compare]:checked').map(x => x.dataset.compare), gs = ids.map(x => state.games.find(g => g.id === x)).filter(Boolean); if (gs.length !== 2) return; const metrics = [['Final', 'final'], ['Result', 'result'], ['PTS', 'points'], ['REB', 'rebounds'], ['AST', 'assists'], ['STL', 'steals'], ['BLK', 'blocks'], ['TO', 'turnovers'], ['FG%', 'fgPct'], ['3PT%', 'threePct']]; $('compareContent').innerHTML = `<table class="compare-table"><thead><tr><th>Stat</th>${gs.map(g => `<th>vs ${esc(g.opponent)}<br><span class="muted small">${fmtDate(g.date)}</span></th>`).join('')}</tr></thead><tbody>${metrics.map(([l, k]) => `<tr><td>${l}</td>${gs.map(g => `<td>${k === 'final' ? (finalScoreText(g) || '--') : k === 'result' ? (resultText(g) || '--') : k.includes('Pct') ? fp(totals(g)[k]) : totals(g)[k]}</td>`).join('')}</tr>`).join('')}</tbody></table>`; $('compareDialog').showModal() }
    function loadImage(file) { return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = URL.createObjectURL(file) }) }
    function drawCover(ctx, img, x, y, w, h) { const s = Math.max(w / img.width, h / img.height), dw = img.width * s, dh = img.height * s; ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh) }
    function drawText(ctx, text, x, y, maxWidth, size, weight = '800', color = '#f8fafc', align = 'left') { ctx.font = `${weight} ${size}px Impact, Haettenschweiler, Arial Narrow, sans-serif`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; let s = String(text ?? ''); while (ctx.measureText(s).width > maxWidth && size > 18) { size -= 2; ctx.font = `${weight} ${size}px Impact, Haettenschweiler, Arial Narrow, sans-serif` } ctx.fillText(s, x, y) }
    function drawCardScore(ctx, text, x, y, maxWidth) { const s = { ...CARD_SCORE_STYLE }, value = String(text ?? ''), spacing = Number(s.letterSpacing) || 0; let size = Math.min(Number(s.fontSize) || 100, 110); const setFont = () => { ctx.font = `${s.fontStyle} ${s.fontWeight} ${size}px ${s.fontFamily}` }; setFont(); const width = () => [...value].reduce((total, char) => total + ctx.measureText(char).width, 0) + Math.max(0, value.length - 1) * spacing; while (width() > maxWidth && size > 18) { size -= 2; setFont() } ctx.fillStyle = '#122a4b'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; if (!spacing) ctx.fillText(value, x, y); else { let cursor = x; for (const char of value) { ctx.fillText(char, cursor, y); cursor += ctx.measureText(char).width + spacing } } }
    function drawWrappedText(ctx, text, x, y, maxWidth, size, lineHeight, maxLines = 2, weight = '800', color = '#0f172a', align = 'left') { const words = String(text ?? '').trim().split(/\s+/), lines = []; ctx.font = `${weight} ${size}px Impact, Haettenschweiler, Arial Narrow, sans-serif`; for (const word of words) { const test = lines.length ? `${lines.at(-1)} ${word}` : word; if (lines.length && ctx.measureText(test).width > maxWidth) { if (lines.length === maxLines) break; lines.push(word) } else if (lines.length) lines[lines.length - 1] = test; else lines.push(word) } if (words.length && lines.length === maxLines) { while (ctx.measureText(lines.at(-1)).width > maxWidth && size > 18) { size -= 2; ctx.font = `${weight} ${size}px Impact, Haettenschweiler, Arial Narrow, sans-serif` } } ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; lines.slice(0, maxLines).forEach((line, i) => ctx.fillText(line, x, y + i * lineHeight)); return y + (Math.min(lines.length, maxLines) - 1) * lineHeight }
    function shadeColor(hex, amount) { const n = parseInt(hex.slice(1), 16), r = Math.max(0, Math.min(255, (n >> 16) + amount)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount)), b = Math.max(0, Math.min(255, (n & 255) + amount)); return `rgb(${r},${g},${b})` }
    function statFilled(value) { return value !== '' && value != null && Number(value) !== 0 }
    function cardMilestones(g) { const t = totals(g), names = achievementList(g).map(x => x[0]); if (t.rebounds >= 5 && t.rebounds < 10) names.push('5+ Rebounds'); if (t.assists >= 5 && t.assists < 10) names.push('5+ Assists'); if (t.steals >= 3 && t.steals < 5) names.push('3+ Steals'); if (t.blocks >= 3 && t.blocks < 5) names.push('3+ Blocks'); return names.slice(0, 5) }
    function cardStats() { const type = $('cardTypeSelect').value; if (type === 'game') { const g = state.games.find(x => x.id === $('cardGameSelect').value); if (!g) return null; const t = totals(g), hasScore = g.teamScore !== '' && g.opponentScore !== ''; return { type: 'GAME CARD', team: g.teamName || 'Team', opponent: g.opponent || 'Opponent', player: g.playerName || state.playerName || 'Player', jersey: g.jerseyNumber || state.jerseyNumber || '', photo: g.playerPhoto || state.playerPhoto, score: hasScore ? `${g.teamScore} - ${g.opponentScore}` : 'FINAL', matchup: `${g.teamName || 'Team'} vs ${g.opponent || 'Opponent'}`, date: fmtDate(g.date), league: g.leagueName || 'League', season: g.seasonName || '', badges: cardMilestones(g), stats: [['PTS', t.points], ['REB', t.rebounds], ['AST', t.assists], ['STL', t.steals], ['BLK', t.blocks]].filter(([, v]) => statFilled(v)) } } const season = $('cardSeasonSelect').value, gs = scopedGames(season, ''), a = agg(gs), badgeCounts = {}; for (const g of completed(gs)) for (const [name] of achievementList(g)) badgeCounts[name] = (badgeCounts[name] || 0) + 1; const badgeNames = Object.entries(badgeCounts).map(([name, count]) => `${count} ${name}${count !== 1 && !name.endsWith('s') ? 's' : ''}`); return { type: 'SEASON CARD', team: state.teamName || 'Team', opponent: 'Season totals', player: state.playerName || 'Player', jersey: state.jerseyNumber || '', photo: state.playerPhoto, score: (() => { const record = completed(gs).reduce((r, g) => { if (g.teamScore === '' || g.opponentScore === '') return r; g.teamScore > g.opponentScore ? r.wins++ : g.teamScore < g.opponentScore ? r.losses++ : r.ties++; return r }, { wins: 0, losses: 0, ties: 0 }); return record.wins + '-' + record.losses + (record.ties ? '-' + record.ties : '') })(), matchup: season || 'All seasons', date: season || 'Season', league: state.leagueName || 'League', season, badges: badgeNames.slice(0, 5), stats: [['PPG', f1(a.avg('points'))], ['RPG', f1(a.avg('rebounds'))], ['APG', f1(a.avg('assists'))], ['SPG', f1(a.avg('steals'))], ['BPG', f1(a.avg('blocks'))]].filter(([, v]) => statFilled(v)) } }
    function aiPromptStat(label, value) { return value === '' || value == null ? '' : `- ${label}: ${value}` }
    function cardAIPrompt() {
        const data = cardStats();
        if (!data) return '';
        const isGame = $('cardTypeSelect').value === 'game';
        let performance = [], result = [], highlights = data.badges.length ? data.badges.map(b => `- ${b}`).join('\n') : '- No verified achievements to display.';
        if (isGame) {
            const g = state.games.find(x => x.id === $('cardGameSelect').value), t = totals(g), hasScore = hasFinalScore(g);
            performance = [
                aiPromptStat('Points', t.points), aiPromptStat('Rebounds', t.rebounds), aiPromptStat('Assists', t.assists), aiPromptStat('Steals', t.steals), aiPromptStat('Blocks', t.blocks), aiPromptStat('Turnovers', t.turnovers), aiPromptStat('Personal fouls', t.fouls),
                aiPromptStat('Field goals', `${t.fgMade}/${t.fgAtt} (${fp(t.fgPct)})`), aiPromptStat('3-pointers', `${t.threeMade}/${t.threeAtt} (${fp(t.threePct)})`), aiPromptStat('Free throws', `${t.ftMade}/${t.ftAtt} (${fp(t.ftPct)})`)
            ].filter(Boolean);
            result = hasScore ? [`Final score: ${data.team} ${g.teamScore} - ${data.opponent} ${g.opponentScore}`, `Result: ${resultText(g).toUpperCase()}`] : ['No final score was recorded. Do not invent one.'];
        } else {
            const season = $('cardSeasonSelect').value, a = agg(scopedGames(season, ''));
            performance = [
                aiPromptStat('Completed games', a.games.length), aiPromptStat('Points per game', f1(a.avg('points'))), aiPromptStat('Rebounds per game', f1(a.avg('rebounds'))), aiPromptStat('Assists per game', f1(a.avg('assists'))), aiPromptStat('Steals per game', f1(a.avg('steals'))), aiPromptStat('Blocks per game', f1(a.avg('blocks'))),
                aiPromptStat('Season points', a.sum.points), aiPromptStat('Season rebounds', a.sum.rebounds), aiPromptStat('Season assists', a.sum.assists), aiPromptStat('Season steals', a.sum.steals), aiPromptStat('Season blocks', a.sum.blocks), aiPromptStat('Field-goal percentage', fp(a.fgPct)), aiPromptStat('3-point percentage', fp(a.threePct)), aiPromptStat('Free-throw percentage', fp(a.ftPct))
            ].filter(Boolean);
            result = [`Team record: ${data.score}`, 'This is a season card, so do not display a single-game final score.'];
        }
        return `Create a premium HoopTrack ${isGame ? 'post-game basketball performance graphic' : 'basketball season performance graphic'} using the uploaded player photograph and the verified information below.\n\nOUTPUT\n- Exact 1:1 square composition, high resolution, optimized for social media.\n- Keep the player photorealistic. Preserve their face, skin tone, hair, body proportions, uniform, jersey number, and visible accessories.\n- Do not invent statistics, achievements, team logos, scores, or jersey details.\n\nPLAYER AND ${isGame ? 'GAME' : 'SEASON'} INFORMATION\nPlayer name: ${data.player}\nJersey number: ${data.jersey ? '#' + data.jersey : 'Not provided'}\nTeam: ${data.team}\nLeague: ${data.league}\nSeason: ${data.season || 'Not provided'}\n${isGame ? `Opponent: ${data.opponent}\nGame date: ${data.date || 'Not provided'}` : `Season: ${data.date || 'Not provided'}`}\n${result.join('\n')}\n\n${isGame ? 'GAME' : 'SEASON'} STATS\n${performance.join('\n')}\n\nVERIFIED HIGHLIGHTS\n${highlights}\n\nDESIGN DIRECTION\nUse the player as the dominant visual element. Derive the color palette from the jersey, with professional basketball-photo treatment, subtle rim lighting, clean shadows, layered sport graphics, restrained textures, and bold condensed athletic type. Make points the largest statistic for a game card; for a season card, make the season record and points-per-game prominent. Present supporting stats in clear circles or panels. Keep every word readable on a phone screen and avoid overcrowding.\n\nBRANDING\nInclude a small HoopTrack footer with “HOOPTRACK” and “GAME PERFORMANCE” for game cards or “SEASON PERFORMANCE” for season cards, plus the league or season name. If an official HoopTrack logo is uploaded, use it exactly as supplied. The finished graphic should feel like part of a consistent premium HoopTrack series while adapting to the player’s team colors.`;
    }
    async function copyCardPrompt() {
        const prompt = cardAIPrompt();
        if (!prompt) { alert('Choose a completed game or season first.'); return; }
        try {
            if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(prompt);
            else {
                const area = document.createElement('textarea');
                area.value = prompt;
                area.style.position = 'fixed';
                area.style.opacity = '0';
                document.body.append(area);
                area.select();
                document.execCommand('copy');
                area.remove();
            }
            const button = $('copyCardPromptBtn'), label = button.textContent;
            button.textContent = 'Copied!';
            setTimeout(() => { button.textContent = label }, 1800);
        } catch { alert('Could not copy the prompt. Please try again.'); }
    }
    function drawHighlightLabel(ctx, label, x, y, maxWidth, color) {
        // Keep the text inside its own area, clear of the icon and pill edges.
        const parts = String(label).trim().split(/\s+/), count = parts.shift() || '', text = parts.join(' ').toUpperCase();
        let size = 18;
        ctx.save();
        ctx.font = `900 ${size}px Impact, Haettenschweiler, Arial Narrow, sans-serif`;
        while (ctx.measureText(`${count} ${text}`).width > maxWidth && size > 10) {
            size -= 0.5;
            ctx.font = `900 ${size}px Impact, Haettenschweiler, Arial Narrow, sans-serif`;
        }
        ctx.fillStyle = color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(count, x, y - 7);
        ctx.fillText(text, x + 25, y - 7, maxWidth - 25);
        ctx.restore();
    }
    function generateCard() { const data = cardStats(), c = $('cardCanvas'), ctx = c.getContext('2d'); if (!data) { alert('Choose a completed game or season first.'); return } if (!cardBackgroundImage.complete || !cardBackgroundImage.naturalWidth) { cardBackgroundImage.onload = () => generateCard(); return } const format = $('cardFormatSelect').value, templateW = 1254, templateH = 1254, W = format === 'portrait' ? 1254 : format === 'square' ? 1254 : 1600, H = format === 'portrait' ? 1600 : 1254, ox = (W - templateW) / 2, oy = (H - templateH) / 2, ink = '#122a4b', navy = '#163b70', orange = '#f26522', paper = '#ffffff'; c.width = W; c.height = H; ctx.clearRect(0, 0, W, H); ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H); ctx.drawImage(cardBackgroundImage, ox, oy, templateW, templateH); ctx.textBaseline = 'alphabetic'; drawText(ctx, data.type, ox + 74, oy + 94, 270, 30, '900', orange); data.type === 'SEASON CARD' ? drawText(ctx, data.score, ox + 186, oy + 470, 220, 90, '900', ink, 'center') : drawCardScore(ctx, data.score, ox + 76, oy + 470, 230); ctx.strokeStyle = orange; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(76 + ox, 490 + oy); ctx.lineTo(300 + ox, 490 + oy); ctx.stroke(); drawText(ctx, data.team.toUpperCase(), ox + 186, oy + 556, 220, 30, '800', ink, 'center'); drawText(ctx, 'VS', ox + 186, oy + 594, 220, 24, '900', orange, 'center'); drawText(ctx, data.opponent.toUpperCase(), ox + 186, oy + 632, 220, 30, '800', ink, 'center'); const photoX = ox + 368, photoY = oy + 78, photoW = 560, photoH = 750; ctx.save(); ctx.beginPath(); ctx.moveTo(photoX + PHOTO_FRAME_CHAMFERS.topLeft, photoY); ctx.lineTo(photoX + photoW - 24, photoY); ctx.lineTo(photoX + photoW, photoY + 24); ctx.lineTo(photoX + photoW, photoY + photoH - PHOTO_FRAME_CHAMFERS.bottomRight); ctx.lineTo(photoX + photoW - PHOTO_FRAME_CHAMFERS.bottomRight, photoY + photoH); ctx.lineTo(photoX + 24, photoY + photoH); ctx.lineTo(photoX, photoY + photoH - 24); ctx.lineTo(photoX, photoY + 24); ctx.closePath(); ctx.clip(); if (data.photo && !cardPhoto) { const img = new Image(); img.onload = () => { cardPhoto = img; generateCard() }; img.src = data.photo } if (cardPhoto) drawCover(ctx, cardPhoto, photoX, photoY, photoW, photoH); else { ctx.fillStyle = '#dfe7ef'; ctx.fillRect(photoX, photoY, photoW, photoH); drawText(ctx, 'UPLOAD PLAYER PHOTO', photoX + photoW / 2, photoY + photoH / 2, photoW - 70, 38, '900', ink, 'center') } const photoBlend = ctx.createLinearGradient(photoX, photoY, photoX, photoY + photoH); photoBlend.addColorStop(0, 'rgba(255,255,255,.18)'); photoBlend.addColorStop(.08, 'rgba(255,255,255,0)'); photoBlend.addColorStop(.92, 'rgba(255,255,255,0)'); photoBlend.addColorStop(1, 'rgba(255,255,255,.2)'); ctx.fillStyle = photoBlend; ctx.fillRect(photoX, photoY, photoW, photoH); const edgeShade = ctx.createLinearGradient(photoX, photoY, photoX + photoW, photoY); edgeShade.addColorStop(0, 'rgba(18,42,75,.16)'); edgeShade.addColorStop(.06, 'rgba(18,42,75,0)'); edgeShade.addColorStop(.94, 'rgba(18,42,75,0)'); edgeShade.addColorStop(1, 'rgba(18,42,75,.16)'); ctx.fillStyle = edgeShade; ctx.fillRect(photoX, photoY, photoW, photoH); ctx.restore(); const stats = data.stats, statsX = ox + 378, statsY = oy + 865, statsW = 550, step = statsW / Math.max(stats.length, 1), radius = 45; stats.forEach(([label, value], i) => { const x = statsX + step * (i + .5), y = statsY + 88; const ring = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius); ring.addColorStop(0, navy); ring.addColorStop(.52, orange); ring.addColorStop(1, navy); ctx.fillStyle = paper; ctx.beginPath(); ctx.arc(x, y, radius + 7, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = ring; ctx.lineWidth = 8; ctx.stroke(); drawText(ctx, value, x, y + 14, radius * 1.55, 44, '900', ink, 'center'); drawText(ctx, label, x, y + 82, radius * 1.7, 20, '900', ink, 'center') }); drawText(ctx, data.date.toUpperCase(), ox + 650, oy + 1110, 500, 42, '900', ink, 'center'); drawText(ctx, data.league.toUpperCase(), ox + 650, oy + 1208, 500, 34, '800', ink, 'center'); drawText(ctx, 'PLAYER', ox + 1017, oy + 100, 205, 26, '900', orange); drawWrappedText(ctx, data.player.toUpperCase(), ox + 1108, oy + 190, 170, 42, 48, 2, '900', ink, 'center'); drawText(ctx, data.jersey ? '#' + data.jersey : '', ox + 1017, oy + 350, 200, 78, '900', ink); drawText(ctx, data.team.toUpperCase(), ox + 1017, oy + 432, 210, 34, '800', '#53677f'); drawText(ctx, 'HIGHLIGHTS', ox + 1017, oy + 535, 205, 27, '900', orange); data.badges.slice(0, 4).forEach((badge, i) => { const y = oy + 650 + i * 100, x = ox + 990, w = 220, h = 46; ctx.fillStyle = i % 3 === 0 ? '#fff7ed' : i % 3 === 1 ? '#eff6ff' : '#f0fdf4'; ctx.strokeStyle = i % 3 === 0 ? '#fdba74' : i % 3 === 1 ? '#93c5fd' : '#86efac'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x, y - 32, w, h, 23); ctx.fill(); ctx.stroke(); drawText(ctx, badge.includes('Double') ? '★' : badge.includes('Point') ? '🔥' : badge.includes('Assist') ? '🎁' : badge.includes('Steal') ? '🖐' : badge.includes('Block') ? '🧱' : '🏆', x + 25, y - 2, 25, 22, '900', orange, 'center'); drawHighlightLabel(ctx, badge, x + 46, y - 2, w - 60, ink) }); drawText(ctx, data.season.toUpperCase(), ox + 1110, oy + 1110, 220, 34, '900', ink, 'center'); drawText(ctx, 'HOOPTRACK ORIGINAL', ox + 1110, oy + 1150, 210, 17, '800', '#53677f', 'center'); c.toBlob(b => { cardBlob = b; $('downloadCardBtn').disabled = !b; $('shareCardBtn').disabled = !b }, 'image/png') }
    function downloadCard() { if (!cardBlob) return; download(`hooptrack-card-${Date.now()}.png`, cardBlob, 'image/png') }
    async function shareCard() { if (!cardBlob) return; const file = new File([cardBlob], `hooptrack-card-${Date.now()}.png`, { type: 'image/png' }); try { if (navigator.canShare?.({ files: [file] }) && navigator.share) await navigator.share({ files: [file], title: 'HoopTrack card' }); else downloadCard() } catch { } }
    function bind() {
        $$('.bottom-nav button').forEach(b => b.addEventListener('click', () => setView(b.dataset.view))); $('goHistoryBtn').onclick = () => setView('history'); $('newGameBtn').onclick = () => { if (!state.playerName) { setView('settings'); $('settingsPlayer').focus(); return } $('opponentInput').value = ''; $('gameDateInput').value = new Date().toISOString().slice(0, 10); $('gameSeasonInput').value = state.seasonName; $('gameLeagueInput').value = state.leagueName; $('gameTeamInput').value = state.teamName; $('newGameDialog').showModal() }; $('cancelNewGame').onclick = () => $('newGameDialog').close(); $('newGameForm').addEventListener('submit', e => { e.preventDefault(); startGame() });
        document.addEventListener('click', e => { const button = e.target.closest('[data-create-graphic]'); if (button) openGraphic(state.games.find(game => game.id === button.dataset.createGraphic)); });
        $('closeGraphicBtn').onclick = () => $('graphicDialog').close(); $('closeGraphicFooterBtn').onclick = () => $('graphicDialog').close(); $('graphicTemplateSelect').onchange = e => { state.settings.graphicTemplate = e.target.value; save(); renderGraphic() }; ['graphicPrimaryColor', 'graphicSecondaryColor', 'graphicAccentColor'].forEach(id => $(id).oninput = () => { state.settings.graphicColors = graphicColors(); save(); renderGraphic() }); $('resetGraphicColorsBtn').onclick = () => { setGraphicColors(photoColors(graphicOriginalPhoto || graphicPhoto), true); renderGraphic() }; $('graphicPhotoInput').onchange = e => e.target.files[0] && useGraphicPhoto(e.target.files[0]); $('graphicRemoveBgBtn').onclick = removeGraphicBackground; ['graphicPhotoX', 'graphicPhotoY', 'graphicPhotoScale'].forEach(id => $(id).oninput = renderGraphic); $('resetGraphicPhotoBtn').onclick = resetGraphicPhoto; $('saveGraphicBtn').onclick = saveGraphic; $('shareGraphicBtn').onclick = shareGraphic;
        $('backFromGameBtn').onclick = () => setView('home');
        const toggleGameDetails = () => setGameDetails($('liveGameDetails').hidden, true);
        $('toggleGameDetailsBtn').onclick = toggleGameDetails;
        $('openGameDetails').onclick = () => {
          const opening = $('liveGameDetails').hidden;
          setGameDetails(opening, true);
          if (!opening) $('openGameDetails').focus();
        };
        $('gameView').addEventListener('click', e => { const s = e.target.closest('[data-stat]'); if (s) logStat(s.dataset.stat); const p = e.target.closest('[data-period]'); if (p) { const g = activeGame(); if (g && !g.endedAt) { g.activePeriod = p.dataset.period; save(); renderGame() } } const de = e.target.closest('[data-delete-event]'); if (de) deleteEvent(de.dataset.deleteEvent); if (e.target.id === 'addOTBtn') { const g = activeGame(); if (!g || g.endedAt) return; const n = Math.max(0, ...periodOrder(g).filter(x => x.startsWith('OT')).map(x => Number(x.slice(2)) || 0)) + 1, pk = 'OT' + n; ensurePeriod(g, pk); g.activePeriod = pk; save(); renderGame(); $('addOTBtn').scrollIntoView({ block: 'nearest', inline: 'nearest' }); $('addOTBtn').focus({ preventScroll: true }) } });
        $('teamScoreInput').addEventListener('input', () => { $('finalScoreSaved').textContent = 'Unsaved' }); $('opponentScoreInput').addEventListener('input', () => { $('finalScoreSaved').textContent = 'Unsaved' }); $('saveFinalScoreBtn').onclick = saveFinalScore; $('gameNotes').addEventListener('input', e => { const g = activeGame(); if (g && !g.endedAt) { g.notes = e.target.value; save(); $('notesSaved').textContent = 'Saved' } }); $('undoBtn').onclick = () => { const g = activeGame(); if (g?.events.length) deleteEvent(g.events.at(-1).id) }; $('togglePlayBtn').onclick = togglePlaying; $('endGameBtn').onclick = endGame; $('resumeGameBtn').onclick = () => { const g = activeGame(); if (g) { g.endedAt = null; save(); renderGame(); requestWake() } }; $('favoriteBtn').onclick = () => { const g = activeGame(); if (g) { g.favorite = !g.favorite; save(); renderGame() } };
        let returnToRecap = null;
        $('summaryDone').onclick = () => { $('summaryDialog').close(); setView('home'); };
        $('closeSummary').onclick = () => $('summaryDialog').close();
        $('summaryResume').onclick = () => {
            const g = activeGame();
            if (g) { g.endedAt = null; save(); $('summaryDialog').close(); renderGame(); requestWake(); }
        };
        $('summaryPhoto').addEventListener('error', () => $('summaryPhoto').classList.add('hidden'));
        $('summaryShare').onclick = () => { const g = activeGame(); if (g) shareGame(g); };
        $('summaryScoreForm').addEventListener('submit', event => {
            event.preventDefault();
            const g = activeGame(); if (!g?.endedAt) return;
            g.teamScore = readScoreInput('summaryTeamScore');
            g.opponentScore = readScoreInput('summaryOpponentScore');
            save(); renderAll(); renderSummary(g);
            $('summaryScoreEditor').open = false;
            $('summaryScoreAction').focus();
            $('summaryScoreStatus').textContent = hasFinalScore(g) ? 'Final score saved.' : 'Saved without a complete final score.';
        });
        $('summaryShareCard').onclick = async () => {
            const g = activeGame(); if (!g?.endedAt) return;
            returnToRecap = g.id;
            $('summaryDialog').close();
            await openGraphic(g);
        };
        $('graphicDialog').addEventListener('close', () => {
            const g = activeGame();
            if (g?.endedAt && g.id === returnToRecap) {
                $('summaryDialog').showModal();
                $('summaryShareCard').focus();
            }
            returnToRecap = null;
        });
        $('closeCompare').onclick = () => $('compareDialog').close();
        $('profileForm').addEventListener('submit', e => { e.preventDefault(); state.playerName = $('settingsPlayer').value.trim(); state.jerseyNumber = $('settingsJersey').value.trim(); state.seasonName = $('settingsSeason').value.trim(); state.leagueName = $('settingsLeague').value.trim(); state.teamName = $('settingsTeam').value.trim(); save(); renderAll(); alert('Profile saved.') });
        $('themeSelect').onchange = e => { state.settings.theme = e.target.value; save(); applyTheme() }; $('quickThemeBtn').onclick = () => { state.settings.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; save(); applyTheme() }; $('hapticsToggle').onchange = e => { state.settings.haptics = e.target.checked; save() }; $('wakeLockToggle').onchange = e => { state.settings.wakeLock = e.target.checked; save(); e.target.checked ? requestWake() : releaseWake() }; $('playTimeToggle').onchange = e => { state.settings.playTime = e.target.checked; save(); renderGame() }; $('backupBtn').onclick = backup; $('csvBtn').onclick = csv; $('restoreInput').onchange = e => e.target.files[0] && restore(e.target.files[0]);
        const filterMap = { dashboardSeasonFilter: 'dashboardSeason', dashboardLeagueFilter: 'dashboardLeague', seasonFilter: 'season', seasonLeagueFilter: 'seasonLeague', historySeasonFilter: 'historySeason', historyLeagueFilter: 'historyLeague', historySort: 'historySort' }; for (const [el, k] of Object.entries(filterMap)) $(el).onchange = e => { state.filters[k] = e.target.value; save(); renderAll() }; $('favoritesOnly').onchange = e => { state.filters.favoritesOnly = e.target.checked; save(); renderHistory() }; $('historySearch').oninput = e => { state.filters.historySearch = e.target.value; save(); renderHistory() }; $('trendMetric').onchange = () => renderHome(); $('compareBtn').onclick = compareSelected;
        $('removeProfilePhotoBtn').onclick = () => { state.playerPhoto = ''; $('settingsPhoto').value = ''; setProfilePhoto(''); save(); renderSettings(); renderHome(); renderGame(); if (cardStats()) generateCard() }; $('settingsPhoto').onchange = e => { const file = e.target.files[0]; if (!file) return; const reader = new FileReader(); reader.onload = () => { state.playerPhoto = reader.result; setProfilePhoto(state.playerPhoto); save(); renderSettings(); if (cardStats()) generateCard() }; reader.readAsDataURL(file) }; $('cardTypeSelect').onchange = () => renderCardBuilder(); $('cardFormatSelect').onchange = () => { cardBlob = null; $('downloadCardBtn').disabled = true; $('shareCardBtn').disabled = true; if (cardStats()) generateCard() }; $('cardGameSelect').onchange = () => cardStats() && generateCard(); $('cardSeasonSelect').onchange = () => cardStats() && generateCard(); $('removeCardPhotoBtn').onclick = () => { cardPhoto = null; $('cardPhotoInput').value = ''; $('removeCardPhotoBtn').classList.add('hidden'); if (cardStats()) generateCard() }; $('cardPhotoInput').onchange = async e => { const file = e.target.files[0]; if (file) { cardPhoto = await loadImage(file); $('removeCardPhotoBtn').classList.remove('hidden'); cardBlob = null; $('downloadCardBtn').disabled = true; $('shareCardBtn').disabled = true; generateCard() } }; $('generateCardBtn').onclick = generateCard; $('copyCardPromptBtn').onclick = copyCardPrompt; $('downloadCardBtn').onclick = downloadCard; $('shareCardBtn').onclick = shareCard;
        $('historyList').addEventListener('click', e => { const v = e.target.closest('[data-view-game]'), sh = e.target.closest('[data-share-game]'), fav = e.target.closest('[data-favorite-game]'), del = e.target.closest('[data-delete-game]'); if (v) { state.activeGameId = v.dataset.viewGame; save(); setView('game'); const g = activeGame(); if (g?.endedAt) showSummary(g) } if (sh) { const g = state.games.find(x => x.id === sh.dataset.shareGame); if (g) shareGame(g) } if (fav) { const g = state.games.find(x => x.id === fav.dataset.favoriteGame); if (g) { g.favorite = !g.favorite; save(); renderHistory() } } if (del) { const g = state.games.find(x => x.id === del.dataset.deleteGame); if (g && confirm(`Delete game vs ${g.opponent}?`)) { state.games = state.games.filter(x => x.id !== g.id); if (state.activeGameId === g.id) state.activeGameId = null; save(); renderAll() } } }); $('historyList').addEventListener('change', e => { if (e.target.matches('[data-compare]')) { const checked = $$('[data-compare]:checked'); if (checked.length > 2) e.target.checked = false; updateCompareBtn() } });
        $('recentGames').addEventListener('click', e => { const v = e.target.closest('[data-view-game]'), sh = e.target.closest('[data-share-game]'), del = e.target.closest('[data-delete-game]'); if (v) { state.activeGameId = v.dataset.viewGame; save(); setView('game'); const g = activeGame(); if (g?.endedAt) showSummary(g) } if (sh) { const g = state.games.find(x => x.id === sh.dataset.shareGame); if (g) shareGame(g) } if (del) { const g = state.games.find(x => x.id === del.dataset.deleteGame); if (g && confirm(`Delete game vs ${g.opponent}?`)) { state.games = state.games.filter(x => x.id !== g.id); if (state.activeGameId === g.id) state.activeGameId = null; save(); renderAll() } } });
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && currentView === 'game') requestWake() }); matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => state.settings.theme === 'system' && applyTheme());
    }
    async function registerSW() { if ('serviceWorker' in navigator) try { await navigator.serviceWorker.register('./sw.js', { scope: './' }) } catch (e) { console.warn(e) } }
    function init() { applyTheme(); bind(); renderAll(); setView(state.activeGameId ? 'game' : 'home'); timerHandle = setInterval(() => { if (currentView === 'game' && activeGame()?.isPlaying) renderLiveClock(activeGame()) }, 1000); registerSW() }
    init();
})();
