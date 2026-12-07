(() => {
    'use strict';

    const STORAGE_KEY = 'pixel-arcade-coins';
    const STARTING_COINS = 500;
    const MAX_COINS = Number.MAX_SAFE_INTEGER;
    const MODAL = document.getElementById('game-modal');
    const CONTAINER = document.getElementById('game-container');
    const TITLE = document.getElementById('game-modal-title');
    const INSTRUCTIONS = document.getElementById('game-instructions');
    let activeGame = null;
    let toastTimer = null;
    let bonusClaimed = false;

    function readBalance() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw === null) return STARTING_COINS;
            const value = Number(raw);
            return Number.isSafeInteger(value) && value >= 0 ? value : STARTING_COINS;
        } catch (error) {
            console.warn('Wallet storage is unavailable; using an in-memory balance.', error);
            return STARTING_COINS;
        }
    }

    let userCoins = readBalance();
    try {
        bonusClaimed = localStorage.getItem('pixel-arcade-bonus-claimed') === 'true';
    } catch (error) {
        console.warn('Bonus claim state is unavailable; using an in-memory claim flag.', error);
    }

    function saveBalance() {
        try {
            localStorage.setItem(STORAGE_KEY, String(userCoins));
        } catch (error) {
            console.warn('Could not persist the wallet balance.', error);
        }
    }

    function updateCoinDisplay() {
        const element = document.getElementById('coin-balance');
        if (!element) return;
        element.textContent = String(userCoins);
        element.classList.remove('coin-animate');
        void element.offsetWidth;
        element.classList.add('coin-animate');
        window.setTimeout(() => element.classList.remove('coin-animate'), 400);
    }

    function showToast(title, description) {
        const toast = document.getElementById('coin-toast');
        if (!toast) return;
        document.getElementById('toast-title').textContent = title;
        document.getElementById('toast-desc').textContent = description;
        toast.classList.remove('translate-y-24', 'opacity-0');
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => {
            toast.classList.add('translate-y-24', 'opacity-0');
        }, 3000);
    }

    function isValidCoinAmount(amount) {
        return Number.isSafeInteger(amount) && amount > 0;
    }

    function addCoins(amount, title = 'MÜNDID LISATUD!', description = null) {
        if (!isValidCoinAmount(amount) || userCoins > MAX_COINS - amount) return false;
        userCoins += amount;
        saveBalance();
        updateCoinDisplay();
        showToast(title, description || `+${amount} münti lisatud sinu rahakotti!`);
        return true;
    }

    function deductCoins(amount) {
        if (!isValidCoinAmount(amount) || amount > userCoins) return false;
        userCoins -= amount;
        saveBalance();
        updateCoinDisplay();
        return true;
    }

    function claimBonusCoins() {
        if (bonusClaimed) {
            showToast('BOONUS JUBA KASUTATUD', 'Tasuta +250 mündi boonus on ühekordne.');
            return false;
        }
        if (!addCoins(250, 'BOONUS LISATUD!', '+250 virtuaalset münti lisati sinu rahakotti.')) return false;
        bonusClaimed = true;
        try {
            localStorage.setItem('pixel-arcade-bonus-claimed', 'true');
        } catch (error) {
            console.warn('Could not persist the one-time bonus claim.', error);
        }
        return true;
    }

    function isTyping(target) {
        return target instanceof Element &&
            (target.matches('input, textarea, select') || target.isContentEditable);
    }

    function createSession(type) {
        const listeners = [];
        const intervals = [];
        const frames = new Set();
        const cleanups = [];
        let frameHandler = null;
        let frameId = null;
        const session = {
            type,
            stopped: false,
            ended: false,
            listen(target, eventName, handler, options) {
                target.addEventListener(eventName, handler, options);
                listeners.push(() => target.removeEventListener(eventName, handler, options));
            },
            interval(handler, delay) {
                const id = window.setInterval(() => {
                    if (isCurrent(session)) handler();
                }, delay);
                intervals.push(id);
                return id;
            },
            frame(handler) {
                frameHandler = handler;
                session.resume();
            },
            resume() {
                if (!frameHandler || frameId !== null || !isCurrent(session) || session.ended) return;
                let previousTime = 0;
                const tick = (time) => {
                    if (frameId !== null) frames.delete(frameId);
                    frameId = null;
                    if (!isCurrent(session)) return;
                    if (session.ended) return;
                    const delta = previousTime ? Math.min(time - previousTime, 50) : 16.67;
                    previousTime = time;
                    frameHandler(delta, time);
                    if (isCurrent(session) && !session.ended) {
                        frameId = window.requestAnimationFrame(tick);
                        frames.add(frameId);
                    }
                };
                frameId = window.requestAnimationFrame(tick);
                frames.add(frameId);
            },
            reward(amount, title, description) {
                if (!isCurrent(session) || session.ended) return false;
                return addCoins(amount, title, description);
            },
            onCleanup(callback) {
                cleanups.push(callback);
            },
            finish() {
                if (!isCurrent(session) || session.ended) return false;
                session.ended = true;
                if (frameId !== null) {
                    window.cancelAnimationFrame(frameId);
                    frames.delete(frameId);
                    frameId = null;
                }
                return true;
            },
            cleanup() {
                if (session.stopped) return;
                session.stopped = true;
                intervals.forEach(window.clearInterval);
                frames.forEach(window.cancelAnimationFrame);
                listeners.forEach((remove) => remove());
                cleanups.forEach((cleanup) => cleanup());
                if (activeGame === session) activeGame = null;
            }
        };
        return session;
    }

    function isCurrent(session) {
        return activeGame === session && !session.stopped;
    }

    function cleanupActiveGame() {
        if (activeGame) activeGame.cleanup();
        CONTAINER.replaceChildren();
    }

    function closeGameModal() {
        cleanupActiveGame();
        MODAL.classList.add('hidden');
    }

    function launchGame(type) {
        const games = {
            mines: ['MINES — MÜNDIPANUS', 'Vali mündipanus ja miinide arv. Iga turvaruut suurendab võimalikku väljamakset; miin kaotab panuse.'],
            flappy: ['FLAPPY BIRD RETRO', 'Tühik, klõps või puudutus: lenda. Iga läbitud toru annab 5 münti.'],
            tetris: ['TETRIS KLASSIKA', 'A/D või nooled liigutavad; S või alla-nooleklahv langetab; W või üles-nooleklahv pöörab. Iga eemaldatud rida annab 10 münti.'],
            pong: ['VANA PING PONG', 'Nooled/W/S või liiguta sõrme väljal. Esimesena 5 punktini; matši võit annab 100 münti.'],
            snake: ['SNAKE — MÜNDIKÜTUS', 'Nooled/WASD või pühkimine. Iga toit annab 3 münti.'],
            breakout: ['BREAKOUT — RETRO PURU', 'Nooled/A/D, hiir või puudutus liigutab aerut. Tellis: 2 münti; taseme bonus: 25 münti.'],
            '2048': ['2048 — ARKAADI PUSLE', 'Nooled/WASD või pühkimine. Samad arvud ühinevad. Saavutusklotsid annavad münte.'],
            plinko: ['PLINKO / PALLILANGUS', 'Vali mündipanus ja lase pall lauale. Maandumistsooni kordaja määrab väljamakse; 0× kaotab panuse.']
        };
        if (!Object.prototype.hasOwnProperty.call(games, type)) return;

        cleanupActiveGame();
        activeGame = createSession(type);
        const session = activeGame;
        TITLE.textContent = games[type][0];
        INSTRUCTIONS.textContent = games[type][1];
        MODAL.classList.remove('hidden');

        if (type === 'mines') initMinesGame(session);
        if (type === 'flappy') initFlappyBird(session);
        if (type === 'tetris') initTetris(session);
        if (type === 'pong') initPong(session);
        if (type === 'snake') initSnake(session);
        if (type === 'breakout') initBreakout(session);
        if (type === '2048') init2048(session);
        if (type === 'plinko') initPlinko(session);
    }

    function showGameCategory(category) {
        if (category !== 'skill' && category !== 'luck') return;
        const skillGames = document.getElementById('skill-games');
        const luckGames = document.getElementById('luck-games');
        skillGames.classList.toggle('hidden', category !== 'skill');
        luckGames.classList.toggle('hidden', category !== 'luck');
        document.querySelectorAll('[data-game-category]').forEach((button) => {
            const selected = button.dataset.gameCategory === category;
            button.setAttribute('aria-pressed', String(selected));
            button.classList.toggle('text-arcade-neonCyan', selected && category === 'skill');
            button.classList.toggle('text-arcade-neonPink', selected && category === 'luck');
            button.classList.toggle('text-gray-300', !selected);
        });
        const target = category === 'skill' ? skillGames : luckGames;
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    function toggleCRT() {
        document.body.classList.toggle('off');
        document.getElementById('crt-btn').textContent =
            document.body.classList.contains('off') ? 'KUVAEFEKT: VÄLJAS' : 'KUVAEFEKT: SEES';
    }

    function openCoinModal() {
        document.getElementById('coin-modal').classList.remove('hidden');
    }

    function closeCoinModal() {
        document.getElementById('coin-modal').classList.add('hidden');
    }

    function addControlButton(label, className, handler) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.className = className;
        button.addEventListener('click', handler);
        return button;
    }

    function initMinesGame(session) {
        CONTAINER.innerHTML = `
            <div class="w-full h-full min-h-[300px] bg-slate-950 flex flex-col p-3 sm:p-4 justify-between gap-3" id="mines-area">
                <div class="flex flex-wrap justify-between items-center gap-3 bg-black/60 p-2.5 rounded-xl border border-purple-900">
                    <label class="flex items-center gap-2 text-xs text-gray-300 font-arcade">MÜNDIPANUS:
                        <input type="number" id="mines-bet" value="25" min="1" max="1000" step="1" inputmode="numeric" class="w-20 bg-zinc-900 text-arcade-neonYellow font-vt text-xl px-2 py-1 rounded border border-purple-700 text-center">
                    </label>
                    <label class="flex items-center gap-2 text-xs text-gray-300 font-arcade">MIINID:
                        <select id="mines-count" class="bg-zinc-900 text-arcade-neonPink font-vt text-lg px-2 py-1 rounded border border-purple-700">
                            <option value="3">3 miini</option><option value="5">5 miini</option>
                            <option value="10" selected>10 miini</option><option value="15">15 miini</option><option value="20">20 miini</option>
                        </select>
                    </label>
                </div>
                <div id="mines-grid" class="grid grid-cols-5 gap-1.5 sm:gap-2 my-auto max-w-[380px] mx-auto w-full" aria-label="Miinilaud"></div>
                <div class="flex flex-wrap items-center justify-between gap-3 bg-black/60 p-3 rounded-xl border border-purple-900">
                    <div><div class="text-[10px] text-gray-400 font-arcade">VÕIMALIK VÄLJAMAKSE</div>
                        <div id="mines-multiplier" class="text-arcade-neonYellow font-vt text-2xl">0,10&times; &middot; 2 m&uuml;nti</div></div>
                    <button id="mines-action-btn" type="button" class="px-4 sm:px-6 py-3 bg-arcade-neonYellow text-black font-arcade text-[10px] sm:text-xs rounded-xl neon-box-yellow font-bold">ALUSTA VOORU</button>
                </div>
                <p id="mines-status" class="text-center text-sm text-gray-300" aria-live="polite">Miin kaotab panuse. Turvaruudud suurendavad võimalikku mündiväljamakset.</p>
            </div>`;

        const grid = document.getElementById('mines-grid');
        const betInput = document.getElementById('mines-bet');
        const mineSelect = document.getElementById('mines-count');
        const multiplierEl = document.getElementById('mines-multiplier');
        const statusEl = document.getElementById('mines-status');
        const actionButton = document.getElementById('mines-action-btn');
        const state = { playing: false, ended: false, bet: 25, mineCount: 3, mines: new Set(), revealed: 0, multiplier: 0.1 };

        function payout() {
            return Math.floor(state.bet * state.multiplier);
        }

        function updateMultiplier() {
            multiplierEl.textContent = `${state.multiplier.toFixed(2)}× · ${payout()} münti`;
        }

        function buildGrid() {
            grid.replaceChildren();
            for (let index = 0; index < 25; index++) {
                const cell = document.createElement('button');
                cell.type = 'button';
                cell.dataset.index = String(index);
                cell.setAttribute('aria-label', `Ruut ${index + 1}`);
                cell.className = 'aspect-square min-h-10 bg-purple-950/40 border-2 border-purple-800/60 rounded-lg flex items-center justify-center text-xl hover:border-arcade-neonCyan';
                cell.innerHTML = '<i class="fa-solid fa-gem text-purple-800/50 text-sm"></i>';
                cell.addEventListener('click', () => revealCell(index));
                grid.appendChild(cell);
            }
        }

        function finishRound(won, message) {
            if (!state.playing || state.ended) return;
            session.finish();
            state.playing = false;
            state.ended = true;
            betInput.disabled = false;
            mineSelect.disabled = false;
            actionButton.textContent = 'UUS VOOR';
            statusEl.textContent = message;
        }

        function revealAllMines() {
            for (const index of state.mines) {
                const cell = grid.querySelector(`[data-index="${index}"]`);
                if (cell && !cell.disabled) {
                    cell.disabled = true;
                    cell.className = 'aspect-square min-h-10 bg-rose-950/80 border-2 border-rose-600 rounded-lg flex items-center justify-center text-rose-400 text-lg';
                    cell.innerHTML = '<i class="fa-solid fa-bomb"></i>';
                }
            }
        }

        function revealCell(index) {
            if (!isCurrent(session) || !state.playing || state.ended) return;
            const cell = grid.querySelector(`[data-index="${index}"]`);
            if (!cell || cell.disabled) return;
            cell.disabled = true;

            if (state.mines.has(index)) {
                cell.className = 'aspect-square min-h-10 bg-rose-950 border-2 border-arcade-neonPink rounded-lg flex items-center justify-center text-arcade-neonPink text-lg';
                cell.innerHTML = '<i class="fa-solid fa-bomb"></i>';
                revealAllMines();
                finishRound(false, 'Miin! Voor lõppes ja panustatud mündid läksid kaotsi.');
                return;
            }

            state.revealed++;
            cell.className = 'aspect-square min-h-10 bg-cyan-950/80 border-2 border-arcade-neonCyan rounded-lg flex items-center justify-center text-arcade-neonCyan text-lg';
            cell.innerHTML = '<i class="fa-solid fa-gem"></i>';
            const growthPerSafeTile = 0.125 + state.mineCount * 0.025;
            state.multiplier = 0.1 + state.revealed * growthPerSafeTile;
            updateMultiplier();
                statusEl.textContent = `${state.revealed} turvalist ruutu. Võimalik väljamakse on ${payout()} münti.`;
            if (state.revealed === 25 - state.mineCount) cashOut();
        }

        function startRound() {
            if (!isCurrent(session) || state.playing) return;
            const bet = Number(betInput.value);
            const mineCount = Number(mineSelect.value);
            if (!Number.isInteger(bet) || bet < 1 || bet > 1000) {
                statusEl.textContent = 'Mündipanus peab olema täisarv vahemikus 1–1000.';
                betInput.focus();
                return;
            }
            if (bet > userCoins) {
                statusEl.textContent = `Sul on ainult ${userCoins} münti. Vähenda panust või teeni münte oskusmängudest.`;
                betInput.focus();
                return;
            }
            if (![3, 5, 10, 15, 20].includes(mineCount)) {
                statusEl.textContent = 'Vali loendist kehtiv miinide arv.';
                return;
            }
            if (!deductCoins(bet)) {
                statusEl.textContent = 'Panust ei saanud rahakotist maha võtta. Proovi uuesti.';
                return;
            }
            state.playing = true;
            state.ended = false;
            session.ended = false;
            state.bet = bet;
            state.mineCount = mineCount;
            state.revealed = 0;
            state.multiplier = 0.1;
            state.mines.clear();
            while (state.mines.size < mineCount) state.mines.add(Math.floor(Math.random() * 25));
            betInput.disabled = true;
            mineSelect.disabled = true;
            actionButton.textContent = 'VÕTA SKOOR';
            statusEl.textContent = `Voor käib. ${bet} münti on panustatud; turvaruudud suurendavad väljamakset.`;
            buildGrid();
            updateMultiplier();
        }

        function cashOut() {
            if (!isCurrent(session) || !state.playing || state.ended) return;
            const amount = payout();
            if (amount > 0) addCoins(amount, 'MINESI VÕIT', `${amount} münti lisati rahakotti.`);
            finishRound(true, `Võtsid väljamakse ${amount} münti.`);
        }

        actionButton.addEventListener('click', () => {
            if (state.playing) cashOut();
            else startRound();
        });
        buildGrid();
        updateMultiplier();
        session.onCleanup(() => {
            if (state.playing && !state.ended) {
                state.playing = false;
                state.ended = true;
                addCoins(state.bet, 'MINESI PANUS TAGASTATUD', 'Pooleli jäänud vooru panus tagastati.');
            }
        });
    }

    function initFlappyBird(session) {
        CONTAINER.innerHTML = `
            <div class="relative w-full h-full min-h-[260px] bg-gradient-to-b from-sky-950 to-indigo-950 overflow-hidden cursor-pointer select-none" id="flappy-area" role="button" aria-label="Tap to flap" tabindex="0" style="touch-action:none;min-height:min(260px,52dvh)">
                <div id="fb-score" class="absolute top-3 left-3 font-arcade text-xs sm:text-sm text-arcade-neonYellow z-10">PUNKTE: 0</div>
                <div id="fb-bird" class="absolute w-10 h-8 flex flex-col justify-between p-1 rounded-sm shadow-xl" style="background:#ffe600;border:2px solid #000" aria-hidden="true">
                    <div class="flex justify-between items-center"><div class="w-2.5 h-2.5 bg-black rounded-full"></div><div class="w-3.5 h-2 bg-orange-500"></div></div>
                    <div class="w-3 h-2 bg-yellow-300 self-end"></div>
                </div>
                <div id="fb-start-msg" class="absolute inset-0 flex items-center justify-center font-arcade text-xs sm:text-sm text-white text-center px-4 bg-black/60">
                    VAJUTA TÜHIKUT VÕI KLIKI ALUSTAMISEKS
                </div>
                <button id="fb-flap" type="button" class="absolute bottom-3 right-3 z-20 px-5 py-4 rounded-lg bg-arcade-neonYellow text-black font-arcade text-[10px] shadow-lg active:scale-95">LEND!</button>
            </div>`;

        const area = document.getElementById('flappy-area');
        const bird = document.getElementById('fb-bird');
        const scoreEl = document.getElementById('fb-score');
        const startMessage = document.getElementById('fb-start-msg');
        const flapButton = document.getElementById('fb-flap');
        const pipes = [];
        let birdY = 0;
        let velocity = 0;
        let score = 0;
        let playing = false;
        let lastSpawn = 0;

        function dimensions() {
            return { width: area.clientWidth, height: area.clientHeight };
        }

        function birdX() {
            return Math.max(12, dimensions().width * 0.2);
        }

        function placeBird() {
            bird.style.left = `${birdX()}px`;
            bird.style.top = `${birdY}px`;
        }

        function spawnPipe() {
            const { width, height } = dimensions();
            const gap = Math.min(155, Math.max(105, height * 0.34));
            const margin = 18;
            const topHeight = margin + Math.random() * Math.max(1, height - gap - margin * 2);
            const pipeWidth = 52;
            const top = document.createElement('div');
            const bottom = document.createElement('div');
            top.className = 'absolute bg-emerald-500 border-2 border-emerald-300';
            bottom.className = top.className;
            top.style.cssText = `width:${pipeWidth}px;height:${topHeight}px;top:0`;
            bottom.style.cssText = `width:${pipeWidth}px;height:${height - topHeight - gap}px;bottom:0`;
            area.append(top, bottom);
            pipes.push({ top, bottom, x: width + 10, topHeight, gap, width: pipeWidth, passed: false });
        }

        function showEndMessage(text) {
            startMessage.innerHTML = `${text}<br><span class="text-[10px] text-arcade-neonYellow mt-2 block">Klõpsa või vajuta tühikut uuesti alustamiseks</span>`;
            startMessage.style.display = 'flex';
        }

        function endGame() {
            if (!playing || !session.finish()) return;
            playing = false;
            showEndMessage(`MÄNG LÄBI! PUNKTE: ${score}`);
        }

        function startGame() {
            if (playing) {
                velocity = -Math.sqrt(dimensions().height) * 0.42;
                return;
            }
            if (session.ended) session.ended = false;
            playing = true;
            score = 0;
            session.resume();
            velocity = -Math.sqrt(dimensions().height) * 0.42;
            birdY = dimensions().height * 0.42;
            scoreEl.textContent = 'PUNKTE: 0';
            startMessage.style.display = 'none';
            pipes.splice(0).forEach((pipe) => { pipe.top.remove(); pipe.bottom.remove(); });
            placeBird();
            spawnPipe();
            lastSpawn = performance.now();
        }

        function flap() {
            if (!playing) startGame();
            else velocity = -Math.sqrt(dimensions().height) * 0.42;
        }

        function intersectsBird(pipe) {
            const birdRect = {
                left: birdX() + 3,
                right: birdX() + bird.offsetWidth - 3,
                top: birdY + 3,
                bottom: birdY + bird.offsetHeight - 3
            };
            const overlapsX = birdRect.right > pipe.x && birdRect.left < pipe.x + pipe.width;
            return overlapsX && (birdRect.top < pipe.topHeight || birdRect.bottom > pipe.topHeight + pipe.gap);
        }

        session.listen(area, 'pointerdown', (event) => {
            if (event.target === flapButton) return;
            event.preventDefault();
            flap();
        });
        session.listen(flapButton, 'pointerdown', (event) => {
            event.preventDefault();
            event.stopPropagation();
            flap();
        });
        session.listen(window, 'keydown', (event) => {
            if (isTyping(event.target)) return;
            if (event.code === 'Space') {
                event.preventDefault();
                flap();
            }
        });

        session.frame((delta, time) => {
            const { width, height } = dimensions();
            if (!playing) return;
            const scale = delta / 16.67;
            velocity += 0.42 * scale;
            birdY += velocity * scale;
            placeBird();
            if (birdY < 0 || birdY + bird.offsetHeight > height) {
                endGame();
                return;
            }
            if (time - lastSpawn >= 1550) {
                spawnPipe();
                lastSpawn = time;
            }
            const speed = 2.6 * scale;
            for (let index = pipes.length - 1; index >= 0; index--) {
                const pipe = pipes[index];
                pipe.x -= speed;
                pipe.top.style.left = `${pipe.x}px`;
                pipe.bottom.style.left = `${pipe.x}px`;
                if (intersectsBird(pipe)) {
                    endGame();
                    return;
                }
                if (!pipe.passed && pipe.x + pipe.width < birdX()) {
                    pipe.passed = true;
                    score++;
                    scoreEl.textContent = `PUNKTE: ${score}`;
                    session.reward(5, 'FLAPPY PUNKT!', '+5 münti torust möödumise eest.');
                }
                if (pipe.x + pipe.width < 0) {
                    pipe.top.remove();
                    pipe.bottom.remove();
                    pipes.splice(index, 1);
                }
            }
        });
        session.onCleanup(() => {
            playing = false;
            pipes.forEach((pipe) => { pipe.top.remove(); pipe.bottom.remove(); });
        });
    }

    function initTetris(session) {
        CONTAINER.innerHTML = `
            <div class="relative w-full h-full min-h-[300px] bg-slate-950 flex flex-col items-center justify-center p-2">
                <div class="w-full max-w-[530px] flex justify-between items-center mb-2">
                    <div id="tetris-score" class="font-arcade text-[10px] text-arcade-neonYellow">PUNKTE: 0</div>
                    <div id="tetris-lines" class="font-arcade text-[10px] text-arcade-neonCyan">RIDA: 0</div>
                </div>
                <div id="tetris-board" class="grid grid-cols-10 gap-px bg-black p-1 border-2 border-purple-800" style="height:min(62dvh,620px);width:auto;aspect-ratio:10/20"></div>
                <div id="tetris-menu" class="absolute inset-0 flex flex-col items-center justify-center bg-black/85 font-arcade text-xs text-white text-center p-4 gap-3">
                    <span class="text-arcade-neonYellow text-sm">TETRIS KLASSIKA</span>
                    <p class="text-gray-300 text-[11px] font-sans">Vali langemiskiirus</p>
                    <div id="tetris-difficulties" class="flex flex-wrap justify-center gap-2"></div>
                </div>
                <div id="tetris-controls" class="flex items-center gap-2 mt-2"></div>
            </div>`;

        const boardEl = document.getElementById('tetris-board');
        const scoreEl = document.getElementById('tetris-score');
        const linesEl = document.getElementById('tetris-lines');
        const menu = document.getElementById('tetris-menu');
        const difficultyButtons = document.getElementById('tetris-difficulties');
        const controls = document.getElementById('tetris-controls');
        const columns = 10;
        const rows = 20;
        const shapes = [
            [[1, 1, 1, 1]], [[1, 1], [1, 1]], [[0, 1, 0], [1, 1, 1]],
            [[1, 0, 0], [1, 1, 1]], [[0, 0, 1], [1, 1, 1]],
            [[1, 1, 0], [0, 1, 1]], [[0, 1, 1], [1, 1, 0]]
        ];
        const colors = ['', 'bg-cyan-400', 'bg-yellow-400', 'bg-purple-500', 'bg-orange-500', 'bg-blue-500', 'bg-emerald-400', 'bg-rose-500'];
        let board;
        let piece;
        let score = 0;
        let lineCount = 0;
        let fallSpeed = 550;
        let accumulator = 0;
        let running = false;

        function randomPiece() {
            return { shape: shapes[Math.floor(Math.random() * shapes.length)], color: Math.floor(Math.random() * 7) + 1, x: 3, y: 0 };
        }

        function collides(candidate = piece) {
            for (let y = 0; y < candidate.shape.length; y++) {
                for (let x = 0; x < candidate.shape[y].length; x++) {
                    if (!candidate.shape[y][x]) continue;
                    const boardX = candidate.x + x;
                    const boardY = candidate.y + y;
                    if (boardX < 0 || boardX >= columns || boardY >= rows) return true;
                    if (boardY >= 0 && board[boardY][boardX]) return true;
                }
            }
            return false;
        }

        function draw() {
            boardEl.replaceChildren();
            for (let y = 0; y < rows; y++) {
                for (let x = 0; x < columns; x++) {
                    const cell = document.createElement('div');
                    let color = board[y][x];
                    const localY = y - piece.y;
                    const localX = x - piece.x;
                    if (localY >= 0 && localY < piece.shape.length && localX >= 0 &&
                        localX < piece.shape[localY].length && piece.shape[localY][localX]) color = piece.color;
                    cell.className = `w-full h-full rounded-sm ${color ? colors[color] : 'bg-slate-900/50'}`;
                    boardEl.appendChild(cell);
                }
            }
        }

        function endGame() {
            if (!running || !session.finish()) return;
            running = false;
            menu.innerHTML = `<span class="text-arcade-neonPink text-sm">MÄNG LÄBI</span><p>PUNKTE: ${score}</p><button id="tetris-restart" type="button" class="px-4 py-3 bg-arcade-neonYellow text-black rounded text-[10px] font-arcade">UUS MÄNG</button>`;
            menu.style.display = 'flex';
            document.getElementById('tetris-restart').addEventListener('click', () => showMenu());
        }

        function lockPiece() {
            for (let y = 0; y < piece.shape.length; y++) {
                for (let x = 0; x < piece.shape[y].length; x++) {
                    if (piece.shape[y][x]) board[piece.y + y][piece.x + x] = piece.color;
                }
            }
            let cleared = 0;
            for (let y = rows - 1; y >= 0; y--) {
                if (board[y].every(Boolean)) {
                    board.splice(y, 1);
                    board.unshift(Array(columns).fill(0));
                    cleared++;
                    y++;
                }
            }
            if (cleared) {
                lineCount += cleared;
                score += cleared * 100;
                scoreEl.textContent = `PUNKTE: ${score}`;
                linesEl.textContent = `RIDA: ${lineCount}`;
                session.reward(cleared * 10, 'TETRISE RIDA!', `${cleared} rida × 10 münti = ${cleared * 10} münti.`);
            }
            piece = randomPiece();
            if (collides()) endGame();
        }

        function moveDown() {
            if (!running) return;
            piece.y++;
            if (collides()) {
                piece.y--;
                lockPiece();
            }
            draw();
        }

        function moveHorizontal(amount) {
            if (!running) return;
            piece.x += amount;
            if (collides()) piece.x -= amount;
            draw();
        }

        function rotate() {
            if (!running) return;
            const shape = piece.shape;
            const rotated = shape[0].map((_, index) => shape.map((row) => row[index]).reverse());
            piece.shape = rotated;
            if (collides()) piece.shape = shape;
            draw();
        }

        function showMenu() {
            board = Array.from({ length: rows }, () => Array(columns).fill(0));
            piece = randomPiece();
            score = 0;
            lineCount = 0;
            accumulator = 0;
            running = false;
            session.ended = false;
            scoreEl.textContent = 'PUNKTE: 0';
            linesEl.textContent = 'RIDA: 0';
            menu.replaceChildren();
            const title = document.createElement('span');
            title.className = 'text-arcade-neonYellow text-sm';
            title.textContent = 'TETRIS KLASSIKA';
            const description = document.createElement('p');
            description.className = 'text-gray-300 text-[11px] font-sans';
            description.textContent = 'Vali langemiskiirus. Liiguta A/D või nooltega, langeta S-iga ja pööra W-ga.';
            menu.append(title, description, difficultyButtons);
            menu.style.display = 'flex';
            draw();
        }

        function startGame(speed) {
            if (!isCurrent(session)) return;
            fallSpeed = speed;
            board = Array.from({ length: rows }, () => Array(columns).fill(0));
            piece = randomPiece();
            score = 0;
            lineCount = 0;
            accumulator = 0;
            running = true;
            session.ended = false;
            session.resume();
            scoreEl.textContent = 'PUNKTE: 0';
            linesEl.textContent = 'RIDA: 0';
            menu.style.display = 'none';
            draw();
        }

        [
            ['RAHULIK', 700, 'bg-emerald-500 text-black'],
            ['KESKMINE', 500, 'bg-arcade-neonYellow text-black'],
            ['KIIRE', 300, 'bg-arcade-neonPink text-white']
        ].forEach(([label, speed, color]) => {
            const button = addControlButton(label, `px-3 py-3 rounded text-[9px] font-arcade ${color}`, () => startGame(Number(speed)));
            difficultyButtons.appendChild(button);
        });
        [
            ['◀', () => moveHorizontal(-1)], ['▼', moveDown], ['↻', rotate], ['▶', () => moveHorizontal(1)]
        ].forEach(([label, action]) => controls.appendChild(addControlButton(label, 'min-w-12 min-h-11 px-3 bg-purple-950 border border-arcade-neonCyan text-arcade-neonCyan rounded-lg text-lg', action)));

        session.listen(window, 'keydown', (event) => {
            if (isTyping(event.target) || !running) return;
            if (event.code === 'ArrowLeft' || event.code === 'KeyA') { event.preventDefault(); moveHorizontal(-1); }
            else if (event.code === 'ArrowRight' || event.code === 'KeyD') { event.preventDefault(); moveHorizontal(1); }
            else if (event.code === 'ArrowDown' || event.code === 'KeyS') { event.preventDefault(); moveDown(); }
            else if (event.code === 'ArrowUp' || event.code === 'KeyW') { event.preventDefault(); rotate(); }
        });
        session.frame((delta) => {
            if (!running) return;
            accumulator += delta;
            while (accumulator >= fallSpeed && running) {
                accumulator -= fallSpeed;
                moveDown();
            }
        });
        session.onCleanup(() => { running = false; });
        showMenu();
    }

    function initSnake(session) {
        CONTAINER.innerHTML = `
            <div class="w-full h-full min-h-[260px] bg-slate-950 flex flex-col items-center justify-center p-3 gap-2 relative select-none">
                <div class="w-full max-w-[420px] flex justify-between font-arcade text-[10px]">
                    <span id="snake-score" class="text-emerald-400">PUNKTE: 0</span><span id="snake-coins" class="text-arcade-neonYellow">MÜNDID: 0</span>
                </div>
                <canvas id="snake-canvas" width="400" height="330" class="max-w-[720px] border-2 border-emerald-700 bg-black" style="width:min(100%,72.73dvh);height:auto;touch-action:none"></canvas>
                <div id="snake-menu" class="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-4 gap-3 text-center">
                    <span id="snake-menu-title" class="font-arcade text-sm text-emerald-400">SNAKE</span>
                    <button id="snake-start" type="button" class="px-5 py-3 bg-emerald-500 text-black font-arcade text-[10px] rounded neon-box-cyan">ALUSTA</button>
                </div>
                <div id="snake-controls" class="grid grid-cols-3 gap-1">
                    <span></span><button data-dir="up" class="snake-dir w-11 h-9 bg-emerald-950 border border-emerald-600 rounded">▲</button><span></span>
                    <button data-dir="left" class="snake-dir w-11 h-9 bg-emerald-950 border border-emerald-600 rounded">◀</button><button data-dir="down" class="snake-dir w-11 h-9 bg-emerald-950 border border-emerald-600 rounded">▼</button><button data-dir="right" class="snake-dir w-11 h-9 bg-emerald-950 border border-emerald-600 rounded">▶</button>
                </div>
            </div>`;
        const canvas = document.getElementById('snake-canvas');
        const ctx = canvas.getContext('2d');
        const scoreEl = document.getElementById('snake-score');
        const coinsEl = document.getElementById('snake-coins');
        const menu = document.getElementById('snake-menu');
        const gridSize = 20;
        let snake, food, direction, queuedDirection, score, earned, running, accumulator, stepTime, touchStart;

        function reset() {
            snake = [{x:10,y:8},{x:9,y:8},{x:8,y:8}]; direction = {x:1,y:0}; queuedDirection = {x:1,y:0};
            score = 0; earned = 0; running = false; accumulator = 0; stepTime = 140;
            scoreEl.textContent = 'PUNKTE: 0'; coinsEl.textContent = 'MÜNDID: 0'; spawnFood(); draw();
            menu.innerHTML = '<span id="snake-menu-title" class="font-arcade text-sm text-emerald-400">SNAKE</span><button id="snake-start" type="button" class="px-5 py-3 bg-emerald-500 text-black font-arcade text-[10px] rounded neon-box-cyan">ALUSTA</button>';
            document.getElementById('snake-start').addEventListener('click', start);
        }
        function spawnFood() {
            do { food = {x:Math.floor(Math.random()*20), y:Math.floor(Math.random()*16)}; }
            while (snake && snake.some(part => part.x === food.x && part.y === food.y));
        }
        function setDirection(next) {
            if (!running) return;
            if (queuedDirection.x !== direction.x || queuedDirection.y !== direction.y) return;
            if (next.x === -direction.x && next.y === -direction.y) return;
            queuedDirection = next;
        }
        function draw() {
            ctx.fillStyle = '#020617'; ctx.fillRect(0,0,canvas.width,canvas.height);
            ctx.strokeStyle = 'rgba(16,185,129,.12)'; ctx.lineWidth=1;
            for(let x=0;x<=canvas.width;x+=gridSize){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.stroke();}
            for(let y=0;y<=canvas.height;y+=gridSize){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(canvas.width,y);ctx.stroke();}
            ctx.fillStyle='#ffe600'; ctx.fillRect(food.x*gridSize+4,food.y*gridSize+4,gridSize-8,gridSize-8);
            snake.forEach((part,index)=>{ctx.fillStyle=index===0?'#34d399':'#10b981';ctx.fillRect(part.x*gridSize+1,part.y*gridSize+1,gridSize-2,gridSize-2);});
        }
        function endGame() {
            if (!running) return; running=false; session.finish();
            menu.innerHTML = `<span class="font-arcade text-sm text-arcade-neonPink">MÄNG LÄBI</span><p class="font-vt text-xl">PUNKTE: ${score} · MÜNDID: ${earned}</p><button id="snake-restart" type="button" class="px-5 py-3 bg-emerald-500 text-black font-arcade text-[10px] rounded">UUS MÄNG</button>`;
            menu.style.display='flex'; document.getElementById('snake-restart').addEventListener('click', reset);
        }
        function step() {
            if (!running) return;
            direction=queuedDirection;
            const head={x:snake[0].x+direction.x,y:snake[0].y+direction.y};
            const eating=head.x===food.x&&head.y===food.y;
            const bodyForCollision=eating?snake:snake.slice(0,-1);
            if(head.x<0||head.x>=20||head.y<0||head.y>=16||bodyForCollision.some(part=>part.x===head.x&&part.y===head.y)){endGame();return;}
            snake.unshift(head);
            if(eating){
                score++; earned+=3; scoreEl.textContent=`PUNKTE: ${score}`; coinsEl.textContent=`MÜNDID: ${earned}`;
                if(session.reward(3,'SNAKE TOIT!','Iga toidu eest +3 münti.')){};
                spawnFood(); stepTime=Math.max(55,140-score*4);
            }else snake.pop();
            draw();
        }
        function start(){ running=true; session.ended=false; menu.style.display='none'; accumulator=0; session.resume(); }
        session.listen(window,'keydown',(event)=>{
            if(isTyping(event.target)||!isCurrent(session))return;
            const map={ArrowUp:{x:0,y:-1},KeyW:{x:0,y:-1},ArrowDown:{x:0,y:1},KeyS:{x:0,y:1},ArrowLeft:{x:-1,y:0},KeyA:{x:-1,y:0},ArrowRight:{x:1,y:0},KeyD:{x:1,y:0}};
            if(map[event.code]){event.preventDefault();setDirection(map[event.code]);}
        });
        canvas.addEventListener('pointerdown',(event)=>{touchStart={x:event.clientX,y:event.clientY};canvas.setPointerCapture(event.pointerId);event.preventDefault();});
        canvas.addEventListener('pointerup',(event)=>{if(!touchStart)return;const dx=event.clientX-touchStart.x,dy=event.clientY-touchStart.y;touchStart=null;if(Math.max(Math.abs(dx),Math.abs(dy))<18)return;setDirection(Math.abs(dx)>Math.abs(dy)?{x:Math.sign(dx),y:0}:{x:0,y:Math.sign(dy)});event.preventDefault();});
        canvas.addEventListener('pointercancel',()=>{touchStart=null;});
        document.querySelectorAll('#snake-controls .snake-dir').forEach(button=>button.addEventListener('pointerdown',(event)=>{event.preventDefault();const dirs={up:{x:0,y:-1},down:{x:0,y:1},left:{x:-1,y:0},right:{x:1,y:0}};setDirection(dirs[button.dataset.dir]);}));
        session.frame((delta)=>{if(!running)return;accumulator+=delta;if(accumulator>=stepTime){accumulator-=stepTime;step();}});
        session.onCleanup(()=>{running=false}); reset();
    }

    function initBreakout(session) {
        CONTAINER.innerHTML = `
            <div class="relative w-full h-full min-h-[300px] bg-slate-950 flex flex-col items-center p-2">
                <div class="w-full max-w-[430px] flex justify-between font-arcade text-[9px] mb-1"><span id="breakout-score" class="text-orange-400">PUNKTE: 0</span><span id="breakout-lives" class="text-arcade-neonPink">ELUD: 3</span><span id="breakout-level" class="text-arcade-neonCyan">TASE: 1</span></div>
                <canvas id="breakout-canvas" width="430" height="330" class="max-w-[860px] border-2 border-orange-700 bg-black" style="width:min(100%,83.4dvh);height:auto;touch-action:none"></canvas>
                <div id="breakout-menu" class="absolute inset-0 flex flex-col items-center justify-center bg-black/85 p-4 gap-3 text-center"><span class="font-arcade text-sm text-orange-400">BREAKOUT</span><button id="breakout-start" type="button" class="px-5 py-3 bg-orange-500 text-black font-arcade text-[10px] rounded">ALUSTA</button></div>
            </div>`;
        const canvas=document.getElementById('breakout-canvas'),ctx=canvas.getContext('2d'),scoreEl=document.getElementById('breakout-score'),livesEl=document.getElementById('breakout-lives'),levelEl=document.getElementById('breakout-level'),menu=document.getElementById('breakout-menu');
        let paddle,ball,bricks,score,lives,level,running,earned,levelBonusPaid;
        function resetBall(){ball={x:215,y:290,radius:7,vx:Math.min(6,3.2+(level-1)*.25),vy:-Math.min(8,4+(level-1)*.25)};}
        function buildBricks(){const cols=8,rows=4+(level-1)%3,gap=5,w=(430-gap*(cols+1))/cols,h=20;bricks=[];for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){if(level>=2&&r===0&&c%2===0)continue;bricks.push({x:gap+c*(w+gap),y:35+r*(h+gap),w,h,alive:true,color:['#ff007f','#ff8a00','#ffe600','#00f0ff'][r%4]});}}
        function draw(){ctx.fillStyle='#020617';ctx.fillRect(0,0,430,330);bricks.forEach(b=>{if(!b.alive)return;ctx.fillStyle=b.color;ctx.fillRect(b.x,b.y,b.w,b.h);});ctx.fillStyle='#00f0ff';ctx.fillRect(paddle.x,paddle.y,paddle.w,paddle.h);ctx.fillStyle='#ffe600';ctx.beginPath();ctx.arc(ball.x,ball.y,ball.radius,0,Math.PI*2);ctx.fill();}
        function startLevel(){paddle={x:170,y:305,w:90,h:12};resetBall();buildBricks();levelBonusPaid=false;draw();}
        function showMenu(end=false){running=false;session.finish();menu.innerHTML=`<span class="font-arcade text-sm ${end?'text-arcade-neonPink':'text-orange-400'}">${end?'MÄNG LÄBI':'BREAKOUT'}</span><p class="font-vt text-xl">PUNKTE: ${score||0} · ELUD: ${lives||0}</p><button id="breakout-restart" type="button" class="px-5 py-3 bg-orange-500 text-black font-arcade text-[10px] rounded">UUS MÄNG</button>`;menu.style.display='flex';document.getElementById('breakout-restart').addEventListener('click',resetGame);}
        function resetGame(){score=0;earned=0;lives=3;level=1;scoreEl.textContent='PUNKTE: 0';livesEl.textContent='ELUD: 3';levelEl.textContent='TASE: 1';running=true;session.ended=false;menu.style.display='none';startLevel();session.resume();}
        function setPaddle(clientX){const x=(clientX-canvas.getBoundingClientRect().left-canvas.clientLeft)*430/canvas.clientWidth;paddle.x=Math.max(0,Math.min(430-paddle.w,x-paddle.w/2));}
        session.listen(window,'keydown',(event)=>{if(isTyping(event.target)||!running)return;if(event.code==='ArrowLeft'||event.code==='KeyA'){event.preventDefault();paddle.x=Math.max(0,paddle.x-24);}else if(event.code==='ArrowRight'||event.code==='KeyD'){event.preventDefault();paddle.x=Math.min(430-paddle.w,paddle.x+24);}});
        canvas.addEventListener('pointermove',(event)=>{if(running&&event.buttons){event.preventDefault();setPaddle(event.clientX);}});canvas.addEventListener('pointerdown',(event)=>{if(running){canvas.setPointerCapture(event.pointerId);event.preventDefault();setPaddle(event.clientX);}});
        session.frame((delta)=>{if(!running)return;const scale=Math.min(delta/16.67,2);ball.x+=ball.vx*scale;ball.y+=ball.vy*scale;if(ball.x-ball.radius<0){ball.x=ball.radius;ball.vx=Math.abs(ball.vx);}if(ball.x+ball.radius>430){ball.x=430-ball.radius;ball.vx=-Math.abs(ball.vx);}if(ball.y-ball.radius<0){ball.y=ball.radius;ball.vy=Math.abs(ball.vy);}if(ball.y+ball.radius>=paddle.y&&ball.y-ball.radius<=paddle.y+paddle.h&&ball.vy>0&&ball.x+ball.radius>=paddle.x&&ball.x-ball.radius<=paddle.x+paddle.w){ball.y=paddle.y-ball.radius;ball.vy=-Math.abs(ball.vy);const hit=(ball.x-(paddle.x+paddle.w/2))/(paddle.w/2);ball.vx=hit*6;}for(const b of bricks){if(!b.alive)continue;if(ball.x+ball.radius>b.x&&ball.x-ball.radius<b.x+b.w&&ball.y+ball.radius>b.y&&ball.y-ball.radius<b.y+b.h){b.alive=false;score+=100;scoreEl.textContent=`PUNKTE: ${score}`;earned+=2;session.reward(2,'TELLIS PURUSTATUD!','Iga tellise eest +2 münti.');const overlapLeft=Math.abs(ball.x+ball.radius-b.x),overlapRight=Math.abs(b.x+b.w-(ball.x-ball.radius)),overlapTop=Math.abs(ball.y+ball.radius-b.y),overlapBottom=Math.abs(b.y+b.h-(ball.y-ball.radius));const min=Math.min(overlapLeft,overlapRight,overlapTop,overlapBottom);if(min===overlapLeft||min===overlapRight)ball.vx*=-1;else ball.vy*=-1;break;}}if(bricks.every(b=>!b.alive)&&!levelBonusPaid){levelBonusPaid=true;session.reward(25,'TASE LÄBITUD!','Taseme lõpetamise eest +25 münti.');level++;levelEl.textContent=`TASE: ${level}`;startLevel();}if(ball.y-ball.radius>330){lives--;livesEl.textContent=`ELUD: ${lives}`;if(lives<=0){showMenu(true);return;}resetBall();}draw();});
        document.getElementById('breakout-start').addEventListener('click',resetGame);session.onCleanup(()=>{running=false});paddle={x:170,y:305,w:90,h:12};ball={x:215,y:290,radius:7,vx:3,vy:-4};bricks=[];level=1;score=0;lives=3;running=false;buildBricks();draw();
    }

    function init2048(session) {
        CONTAINER.innerHTML = `
            <div class="relative w-full h-full min-h-[300px] bg-slate-950 flex flex-col items-center p-3 gap-2 select-none">
                <div class="w-full max-w-[530px] flex justify-between gap-2">
                    <div class="px-3 py-2 bg-purple-950 border border-purple-700 rounded"><div class="text-[9px] text-gray-400 font-arcade">SKOOR</div><div id="2048-score" class="font-vt text-2xl text-arcade-neonYellow">0</div></div>
                    <div class="px-3 py-2 bg-purple-950 border border-purple-700 rounded"><div class="text-[9px] text-gray-400 font-arcade">PARIM</div><div id="2048-best" class="font-vt text-2xl text-arcade-neonCyan">0</div></div>
                    <button id="2048-restart" type="button" class="px-3 py-2 bg-fuchsia-500 text-white font-arcade text-[9px] rounded self-center">ALUSTA UUESTI</button>
                </div>
                <div id="2048-board" class="relative grid grid-cols-4 gap-2 w-full max-w-[530px] aspect-square p-2 bg-purple-950/70 border-2 border-fuchsia-700/60 rounded-xl" style="width:min(60dvh,100%,530px);touch-action:none"></div>
                <div id="2048-gameover" class="hidden absolute inset-0 z-20 flex-col items-center justify-center bg-black/85 gap-3"><span class="font-arcade text-sm text-arcade-neonPink">MÄNG LÄBI</span><button id="2048-restart-over" type="button" class="px-5 py-3 bg-fuchsia-500 text-white font-arcade text-[10px] rounded">UUS MÄNG</button></div>
                <div class="grid grid-cols-3 gap-1 w-[132px]"><span></span><button data-dir="up" class="two048-dir h-8 bg-fuchsia-950 border border-fuchsia-600 rounded">▲</button><span></span><button data-dir="left" class="two048-dir h-8 bg-fuchsia-950 border border-fuchsia-600 rounded">◀</button><button data-dir="down" class="two048-dir h-8 bg-fuchsia-950 border border-fuchsia-600 rounded">▼</button><button data-dir="right" class="two048-dir h-8 bg-fuchsia-950 border border-fuchsia-600 rounded">▶</button></div>
            </div>`;
        const boardEl=document.getElementById('2048-board'),scoreEl=document.getElementById('2048-score'),bestEl=document.getElementById('2048-best'),gameOver=document.getElementById('2048-gameover');
        let board,score,best,reached=new Set(),running=true,touchStart;
        try{const saved=Number(localStorage.getItem('pixel-arcade-2048-best'));best=Number.isSafeInteger(saved)&&saved>=0?saved:0;}catch(error){best=0;}
        bestEl.textContent=String(best);
        const tileColors={2:'bg-slate-700 text-white',4:'bg-sky-800 text-white',8:'bg-orange-700 text-white',16:'bg-orange-600 text-white',32:'bg-rose-600 text-white',64:'bg-rose-500 text-white',128:'bg-yellow-500 text-black',256:'bg-emerald-500 text-black',512:'bg-cyan-500 text-black',1024:'bg-fuchsia-500 text-white',2048:'bg-arcade-neonYellow text-black'};
        function emptyCells(){const cells=[];board.forEach((row,r)=>row.forEach((value,c)=>{if(!value)cells.push({r,c});}));return cells;}
        function addTile(){const cells=emptyCells();if(!cells.length)return;const cell=cells[Math.floor(Math.random()*cells.length)];board[cell.r][cell.c]=Math.random()<.9?2:4;}
        function render(){boardEl.replaceChildren();for(let r=0;r<4;r++)for(let c=0;c<4;c++){const value=board[r][c],tile=document.createElement('div');tile.className=`flex items-center justify-center rounded-lg border border-purple-800/50 font-arcade text-sm sm:text-xl ${value?tileColors[value]||'bg-arcade-neonPink text-white':'bg-black/25 text-transparent'}`;tile.textContent=value||'';boardEl.appendChild(tile);}scoreEl.textContent=String(score);if(score>best){best=score;try{localStorage.setItem('pixel-arcade-2048-best',String(best));}catch(error){console.warn('Could not save 2048 best score.',error);}bestEl.textContent=String(best);} }
        function canMove(){for(let r=0;r<4;r++)for(let c=0;c<4;c++){if(!board[r][c])return true;if(c<3&&board[r][c]===board[r][c+1])return true;if(r<3&&board[r][c]===board[r+1][c])return true;}return false;}
        function transformLine(line){const compact=line.filter(Boolean),result=[];let gained=0;for(let i=0;i<compact.length;i++){if(i+1<compact.length&&compact[i]===compact[i+1]){const merged=compact[i]*2;result.push(merged);gained+=merged;i++;}else result.push(compact[i]);}while(result.length<4)result.push(0);return {line:result,gained};}
        function move(direction){if(!running||session.ended)return;let gained=0,changed=false;for(let i=0;i<4;i++){let line=[];if(direction==='left'||direction==='right'){line=board[i].slice();}else{line=board.map(row=>row[i]);}if(direction==='right'||direction==='down')line.reverse();const transformed=transformLine(line);gained+=transformed.gained;let output=direction==='right'||direction==='down'?transformed.line.reverse():transformed.line;if(direction==='left'||direction==='right'){if(board[i].join(',')!==output.join(','))changed=true;board[i]=output;}else{for(let r=0;r<4;r++){if(board[r][i]!==output[r])changed=true;board[r][i]=output[r];}}}if(!changed)return;score+=gained;addTile();render();const milestones={128:10,256:20,512:40,1024:80,2048:150};for(const [tile,reward]of Object.entries(milestones)){const value=Number(tile);if(!reached.has(value)&&board.flat().includes(value)){reached.add(value);session.reward(reward,`2048 · ${tile}!`,`Uue klotsi ${tile} saavutuse eest +${reward} münti.`);}}if(!canMove()){running=false;session.finish();gameOver.classList.remove('hidden');gameOver.classList.add('flex');}}
        function newGame(){board=Array.from({length:4},()=>Array(4).fill(0));score=0;running=true;session.ended=false;gameOver.classList.add('hidden');gameOver.classList.remove('flex');addTile();addTile();render();}
        session.listen(window,'keydown',(event)=>{if(isTyping(event.target)||!isCurrent(session))return;const map={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down'};if(map[event.code]){event.preventDefault();move(map[event.code]);}});
        boardEl.addEventListener('pointerdown',(event)=>{touchStart={x:event.clientX,y:event.clientY};event.preventDefault();});boardEl.addEventListener('pointerup',(event)=>{if(!touchStart)return;const dx=event.clientX-touchStart.x,dy=event.clientY-touchStart.y;touchStart=null;if(Math.max(Math.abs(dx),Math.abs(dy))<24)return;move(Math.abs(dx)>Math.abs(dy)?(dx>0?'right':'left'):(dy>0?'down':'up'));event.preventDefault();});boardEl.addEventListener('pointercancel',()=>{touchStart=null;});
        document.querySelectorAll('.two048-dir').forEach(button=>button.addEventListener('pointerdown',(event)=>{event.preventDefault();move(button.dataset.dir);}));
        document.getElementById('2048-restart').addEventListener('click',newGame);document.getElementById('2048-restart-over').addEventListener('click',newGame);session.onCleanup(()=>{running=false});newGame();
    }

    function initPlinko(session) {
        CONTAINER.innerHTML = `
            <div class="relative w-full h-full min-h-[300px] bg-slate-950 flex flex-col items-center p-2 gap-2">
                <div class="w-full max-w-[430px] flex flex-wrap justify-between items-center gap-2 font-arcade text-[9px]">
                    <span id="plinko-status" class="text-arcade-neonPink">VALMIS</span>
                    <span id="plinko-score" class="text-arcade-neonYellow">VÕIT: —</span>
                    <label class="flex items-center gap-2 text-gray-300">MÜNDIPANUS:
                        <input id="plinko-bet" type="number" value="25" min="1" max="1000" step="1" inputmode="numeric" class="w-20 bg-zinc-900 text-arcade-neonYellow font-vt text-xl px-2 py-1 rounded border border-purple-700 text-center">
                    </label>
                </div>
                <canvas id="plinko-canvas" width="430" height="380" class="max-w-[640px] border-2 border-pink-700 bg-black" style="width:min(100%,67.9dvh);height:auto;touch-action:none"></canvas>
                <button id="plinko-play" type="button" class="px-5 py-3 bg-arcade-neonPink text-white font-arcade text-[10px] rounded-xl neon-box-pink">ALUSTA VOORU</button>
            </div>`;

        const canvas=document.getElementById('plinko-canvas');
        const ctx=canvas.getContext('2d');
        const statusEl=document.getElementById('plinko-status');
        const scoreEl=document.getElementById('plinko-score');
        const betInput=document.getElementById('plinko-bet');
        const playButton=document.getElementById('plinko-play');
        const multipliers=[10,5,3,2,1,0.5,0.3,0.5,1,2,3,5,10];
        const zoneColors=multipliers.map((value)=>value>=5?'#f97316':value>=2?'#db2777':value>=1?'#9333ea':'#2563eb');
        const pegs=[];
        for(let row=0;row<12;row++){
            const count=row+1;
            for(let i=0;i<count;i++){
                const spacing=30;
                pegs.push({x:215-(count-1)*spacing/2+i*spacing,y:24+row*21,r:4});
            }
        }
        let ball=null;
        let running=false;
        let bet=25;

        function draw(){
            ctx.fillStyle='#020617';ctx.fillRect(0,0,430,380);
            ctx.strokeStyle='#7c3aed';ctx.lineWidth=2;
            ctx.beginPath();ctx.moveTo(215,18);ctx.lineTo(40,300);ctx.moveTo(215,18);ctx.lineTo(390,300);ctx.stroke();
            pegs.forEach(p=>{ctx.fillStyle='#00f0ff';ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();ctx.strokeStyle='rgba(0,240,255,.35)';ctx.stroke();});
            const zoneWidth=430/multipliers.length;
            multipliers.forEach((value,index)=>{const x=index*zoneWidth;ctx.fillStyle=zoneColors[index];ctx.fillRect(x,300,zoneWidth-2,65);ctx.fillStyle='#ffffff';ctx.font='bold 10px monospace';ctx.textAlign='center';ctx.fillText(value+'x',x+zoneWidth/2,336);});
            if(ball){ctx.fillStyle='#ffe600';ctx.beginPath();ctx.arc(ball.x,ball.y,4,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#ff007f';ctx.lineWidth=1.5;ctx.stroke();}
        }

        function finish(){
            if(!ball||!running)return;
            running=false;
            const zoneWidth=430/multipliers.length;
            const index=Math.max(0,Math.min(multipliers.length-1,Math.floor(ball.x/zoneWidth)));
            const multiplier=multipliers[index];
            const payout=Math.floor(bet*multiplier);
            if(payout>0)addCoins(payout,'PLINKO VÕIT',`${payout} münti lisati rahakotti.`);
            statusEl.textContent=multiplier===0?'MAANDUS: 0× · PANUS KAOTATUD':`MAANDUS: ${multiplier}×`;
            scoreEl.textContent=`VÄLJAMAKSE: ${payout} MÜNTI`;
            betInput.disabled=false;
            playButton.textContent='UUS VOOR';
            playButton.disabled=false;
            session.finish();
        }

        function start(){
            const requestedBet=Number(betInput.value);
            if(!Number.isInteger(requestedBet)||requestedBet<1||requestedBet>1000){statusEl.textContent='Mündipanus peab olema täisarv vahemikus 1–1000.';betInput.focus();return;}
            if(requestedBet>userCoins){statusEl.textContent=`Sul on ainult ${userCoins} münti. Vähenda panust või teeni münte oskusmängudest.`;betInput.focus();return;}
            if(!deductCoins(requestedBet)){statusEl.textContent='Panust ei saanud rahakotist maha võtta. Proovi uuesti.';return;}
            bet=requestedBet;
            session.ended=false;
            running=true;
            ball={x:215+(Math.random()*6-3),y:19,vx:(Math.random()*.4-.2),vy:1.8};
            statusEl.textContent='PALL LANGEB · PANUS ON MÄNGUS';
            scoreEl.textContent='VÄLJAMAKSE: ?';
            betInput.disabled=true;
            playButton.textContent='LANGEB';
            playButton.disabled=true;
            draw();
            session.resume();
        }

        session.listen(playButton,'click',()=>{if(!running)start();});
        session.frame((delta)=>{
            if(!running||!ball)return;
            const scale=Math.min(delta/16.67,2);
            ball.vy+=0.025*scale;
            ball.x+=ball.vx*scale;
            ball.y+=ball.vy*scale;
            if(ball.x<16){ball.x=16;ball.vx=Math.abs(ball.vx)*.75;}
            if(ball.x>414){ball.x=414;ball.vx=-Math.abs(ball.vx)*.75;}
            for(const peg of pegs){
                const dx=ball.x-peg.x,dy=ball.y-peg.y;
                const distance=Math.sqrt(dx*dx+dy*dy);
                if(distance<8.5){
                    const nx=distance?dx/distance:1,ny=distance?dy/distance:-1;
                    const dot=ball.vx*nx+ball.vy*ny;
                    ball.vx-=1.8*dot*nx;
                    ball.vy-=1.8*dot*ny;
                    ball.vx+=(Math.random()-.5)*.45;
                    if(ball.vy<1)ball.vy=1;
                    ball.x=peg.x+nx*8.5;ball.y=peg.y+ny*8.5;
                }
            }
            const funnelHalfWidth=Math.min(175,Math.max(12,(ball.y-20)*0.62));
            const leftRail=215-funnelHalfWidth+4;
            const rightRail=215+funnelHalfWidth-4;
            if(ball.x<leftRail){ball.x=leftRail;ball.vx=Math.abs(ball.vx)*.55;}
            if(ball.x>rightRail){ball.x=rightRail;ball.vx=-Math.abs(ball.vx)*.55;}
            if(ball.y>=292){ball.y=292;ball.vy=0;ball.vx*=.75;}
            if(ball.y>=292&&(Math.abs(ball.vx)<.35||ball.x<20||ball.x>410)){finish();}
            draw();
        });

        session.onCleanup(()=>{if(running){running=false;addCoins(bet,'PLINKO PANUS TAGASTATUD','Pooleli jäänud vooru panus tagastati.');}ball=null;});
        draw();
    }

    function initPong(session) {
        CONTAINER.innerHTML = `
            <div class="relative w-full h-full min-h-[300px] bg-black flex flex-col items-center justify-center p-3">
                <div id="pong-score" class="font-arcade text-[10px] sm:text-sm text-arcade-neonCyan mb-2">SINA: 0 – ARVUTI: 0</div>
                <canvas id="pongCanvas" width="400" height="350" style="width:min(100%,calc(68.57dvh - 62.86px));height:auto;aspect-ratio:8/7" class="max-w-[700px] border border-purple-800 bg-zinc-950 rounded"></canvas>
                <div id="pong-menu" class="absolute inset-0 flex flex-col items-center justify-center bg-black/85 font-arcade text-xs text-white text-center p-4 gap-3">
                    <span class="text-arcade-neonCyan text-sm">VANA PING PONG</span>
                    <p class="text-gray-300 text-[11px] font-sans">Vali arvuti raskus; liiguta hiire või sõrmega</p>
                    <div id="pong-difficulties" class="flex flex-wrap justify-center gap-2"></div>
                </div>
            </div>`;

        const canvas = document.getElementById('pongCanvas');
        const ctx = canvas.getContext('2d');
        const scoreEl = document.getElementById('pong-score');
        const menu = document.getElementById('pong-menu');
        const difficultyButtons = document.getElementById('pong-difficulties');
        const width = canvas.width;
        const height = canvas.height;
        let player;
        let ai;
        let ball;
        let playerScore = 0;
        let aiScore = 0;
        let aiSpeed = 0.075;
        let playing = false;
        let rewardPaid = false;

        function resetBall(direction) {
            ball = { x: width / 2, y: height / 2, radius: 8, vx: direction * 3.5, vy: (Math.random() - 0.5) * 3 };
        }

        function draw() {
            ctx.fillStyle = '#05020a';
            ctx.fillRect(0, 0, width, height);
            ctx.strokeStyle = '#3b0764';
            ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(width / 2, 0);
            ctx.lineTo(width / 2, height);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = '#00f0ff';
            ctx.fillRect(player.x, player.y, player.w, player.h);
            ctx.fillStyle = '#ff007f';
            ctx.fillRect(ai.x, ai.y, ai.w, ai.h);
            ctx.fillStyle = '#ffe600';
            ctx.beginPath();
            ctx.arc(ball.x, ball.y, ball.radius, 0, Math.PI * 2);
            ctx.fill();
        }

        function setPlayerY(clientY) {
            const rect = canvas.getBoundingClientRect();
            const canvasY = (clientY - rect.top - canvas.clientTop) * height / canvas.clientHeight;
            player.y = Math.max(0, Math.min(height - player.h, canvasY - player.h / 2));
        }

        function endMatch(won) {
            if (!playing || session.ended) return;
            playing = false;
            if (won && !rewardPaid) {
                rewardPaid = true;
                session.reward(100, 'PING PONGI VÕIT!', 'Matši võidu eest +100 münti.');
            }
            session.finish();
            menu.innerHTML = `<span class="${won ? 'text-arcade-neonCyan' : 'text-arcade-neonPink'} text-sm">${won ? 'MATŠ VÕIDETUD!' : 'MATŠ LÄBI'}</span><p>SINA ${playerScore} – ARVUTI ${aiScore}</p><button id="pong-restart" type="button" class="px-4 py-3 bg-arcade-neonYellow text-black rounded text-[10px] font-arcade">UUS MATŠ</button>`;
            menu.style.display = 'flex';
            document.getElementById('pong-restart').addEventListener('click', () => showMenu());
        }

        function showMenu() {
            playerScore = 0;
            aiScore = 0;
            player = { x: 12, y: (height - 76) / 2, w: 12, h: 76, speed: 6 };
            ai = { x: width - 24, y: (height - 76) / 2, w: 12, h: 76 };
            resetBall(1);
            playing = false;
            rewardPaid = false;
            session.ended = false;
            scoreEl.textContent = 'SINA: 0 – ARVUTI: 0';
            menu.replaceChildren();
            const title = document.createElement('span');
            title.className = 'text-arcade-neonCyan text-sm';
            title.textContent = 'VANA PING PONG';
            const instructions = document.createElement('p');
            instructions.className = 'text-gray-300 text-[11px] font-sans';
            instructions.textContent = 'Esimesena 5 punktini · vali arvuti raskus';
            menu.append(title, instructions, difficultyButtons);
            menu.style.display = 'flex';
            draw();
        }

        function startGame(speed) {
            aiSpeed = speed;
            playerScore = 0;
            aiScore = 0;
            rewardPaid = false;
            player = { x: 12, y: (height - 76) / 2, w: 12, h: 76, speed: 6 };
            ai = { x: width - 24, y: (height - 76) / 2, w: 12, h: 76 };
            resetBall(Math.random() < 0.5 ? -1 : 1);
            playing = true;
            session.ended = false;
            session.resume();
            scoreEl.textContent = 'SINA: 0 – ARVUTI: 0';
            menu.style.display = 'none';
            draw();
        }

        function movePaddle(deltaY) {
            if (!playing) return;
            player.y = Math.max(0, Math.min(height - player.h, player.y + deltaY));
        }

        [
            ['KERGE', 0.045, 'bg-emerald-500 text-black'],
            ['KESKMINE', 0.075, 'bg-arcade-neonYellow text-black'],
            ['RASKE', 0.12, 'bg-arcade-neonPink text-white']
        ].forEach(([label, speed, color]) => {
            difficultyButtons.appendChild(addControlButton(label, `px-3 py-3 rounded text-[9px] font-arcade ${color}`, () => startGame(Number(speed))));
        });

        session.listen(window, 'keydown', (event) => {
            if (isTyping(event.target) || !playing) return;
            if (event.code === 'ArrowUp' || event.code === 'KeyW') { event.preventDefault(); movePaddle(-player.speed); }
            else if (event.code === 'ArrowDown' || event.code === 'KeyS') { event.preventDefault(); movePaddle(player.speed); }
        });
        session.listen(canvas, 'pointermove', (event) => {
            if (!playing) return;
            event.preventDefault();
            setPlayerY(event.clientY);
        });
        session.listen(canvas, 'pointerdown', (event) => {
            if (playing) {
                canvas.setPointerCapture(event.pointerId);
                event.preventDefault();
                setPlayerY(event.clientY);
            }
        });

        session.frame((delta) => {
            if (!playing) return;
            const frameScale = delta / 16.67;
            const previousX = ball.x;
            ball.x += ball.vx * frameScale;
            ball.y += ball.vy * frameScale;
            if (ball.y - ball.radius < 0) {
                ball.y = ball.radius;
                ball.vy = Math.abs(ball.vy);
            } else if (ball.y + ball.radius > height) {
                ball.y = height - ball.radius;
                ball.vy = -Math.abs(ball.vy);
            }
            ai.y += (ball.y - (ai.y + ai.h / 2)) * aiSpeed * frameScale;
            ai.y = Math.max(0, Math.min(height - ai.h, ai.y));

            const paddleHit = (paddle) => {
                const closestY = Math.max(paddle.y, Math.min(ball.y, paddle.y + paddle.h));
                const distanceY = ball.y - closestY;
                return Math.abs(distanceY) <= ball.radius &&
                    ball.y + ball.radius >= paddle.y && ball.y - ball.radius <= paddle.y + paddle.h;
            };
            if (ball.vx < 0 && previousX - ball.radius >= player.x + player.w &&
                ball.x - ball.radius <= player.x + player.w && paddleHit(player)) {
                ball.x = player.x + player.w + ball.radius;
                ball.vx = Math.min(7, Math.abs(ball.vx) * 1.04);
                ball.vy = Math.max(-5, Math.min(5, ((ball.y - (player.y + player.h / 2)) / (player.h / 2)) * 4.5));
            } else if (ball.vx > 0 && previousX + ball.radius <= ai.x &&
                ball.x + ball.radius >= ai.x && paddleHit(ai)) {
                ball.x = ai.x - ball.radius;
                ball.vx = -Math.min(7, Math.abs(ball.vx) * 1.04);
                ball.vy = Math.max(-5, Math.min(5, ((ball.y - (ai.y + ai.h / 2)) / (ai.h / 2)) * 4.5));
            }

            if (ball.x + ball.radius < 0) {
                aiScore++;
                scoreEl.textContent = `SINA: ${playerScore} – ARVUTI: ${aiScore}`;
                if (aiScore >= 5) { endMatch(false); return; }
                resetBall(1);
            } else if (ball.x - ball.radius > width) {
                playerScore++;
                scoreEl.textContent = `SINA: ${playerScore} – ARVUTI: ${aiScore}`;
                if (playerScore >= 5) { endMatch(true); return; }
                resetBall(-1);
            }
            draw();
        });
        session.onCleanup(() => { playing = false; });
        showMenu();
    }

    window.addEventListener('keydown', (event) => {
        if (event.code === 'Escape' && !MODAL.classList.contains('hidden')) closeGameModal();
        else if (event.code === 'Escape' && !document.getElementById('coin-modal').classList.contains('hidden')) closeCoinModal();
    });
    MODAL.addEventListener('click', (event) => {
        if (event.target === MODAL) closeGameModal();
    });
    document.getElementById('coin-modal').addEventListener('click', (event) => {
        if (event.target.id === 'coin-modal') closeCoinModal();
    });

    document.getElementById('coin-balance').textContent = String(userCoins);
    window.launchGame = launchGame;
    window.showGameCategory = showGameCategory;
    window.closeGameModal = closeGameModal;
    window.toggleCRT = toggleCRT;
    window.addCoins = addCoins;
    window.deductCoins = deductCoins;
    window.openCoinModal = openCoinModal;
    window.closeCoinModal = closeCoinModal;
    window.claimBonusCoins = claimBonusCoins;
})();
