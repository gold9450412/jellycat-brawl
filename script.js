document.addEventListener("DOMContentLoaded", () => {
    const startBtn = document.getElementById("start-btn");
    const fightBtn = document.getElementById("fight-btn");
    const restartBtn = document.getElementById("restart-btn");

    const startScreen = document.getElementById("start-screen");
    const selectScreen = document.getElementById("select-screen");
    const battleScreen = document.getElementById("battle-screen");
    const endScreen = document.getElementById("end-screen");

    const timerEl = document.getElementById("timer");
    const winnerText = document.getElementById("winner-text");

    const health1pEl = document.getElementById("health-1p");
    const health2pEl = document.getElementById("health-2p");

    const keys = {};
    const localPlayerKeys = {}; // Tracks inputs generated locally
    let p2Keys = { "w": false, "a": false, "s": false, "d": false, " ": false }; // Remote P2 inputs

    const round1 = (n) => Math.round(n * 10) / 10;

    let showDebug = false;

    window.addEventListener("blur", () => {
        for (let k in keys) keys[k] = false;
        for (let k in localPlayerKeys) localPlayerKeys[k] = false;
    });

    document.addEventListener("keydown", (e) => {
        // Prevent default browser behavior for game controls to stop scrolling or button clicking
        if ([" ", "Enter", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
            e.preventDefault();
        }

        if (e.key === "p" || e.key === "P") {
            showDebug = !showDebug;
            let debugEl = document.getElementById("debug-overlay");
            if (debugEl) {
                debugEl.style.display = showDebug ? "block" : "none";
            }
        }

        // Prevent OS key-repeat auto-spam
        if (!localPlayerKeys[e.key]) {
            keys[e.key] = true;
            localPlayerKeys[e.key] = true;

            if (gameMode === "client") sendClientInputs();
        }
    }, { passive: false });

    document.addEventListener("keyup", (e) => {
        keys[e.key] = false;
        localPlayerKeys[e.key] = false;
        if (gameMode === "client") sendClientInputs();
    });

    // Helper to send JSON string directly for max WebRTC speed
    function sendData(payload) {
        if (conn && conn.open) {
            conn.send(JSON.stringify(payload));
        }
    }

    function sendClientInputs() {
        // Map Client's local Arrow Keys/Enter to P2's WASD/Space
        let inputs = {
            "w": !!localPlayerKeys["ArrowUp"],
            "a": !!localPlayerKeys["ArrowLeft"],
            "s": !!localPlayerKeys["ArrowDown"],
            "d": !!localPlayerKeys["ArrowRight"],
            " ": !!localPlayerKeys["Enter"]
        };
        sendData({
            type: "input_sync",
            inputs,
            lastAttackTime: p2.lastAttack,
            x: round1(p2.x),
            y: round1(p2.y),
            facingRight: p2.facingRight
        });
    }

    // --- HOST SYNC LOGIC ---
    let lastGameState = {};

    function broadcastGameState() {
        if (gameMode !== "host" || !conn || !conn.open) return;

        // Serialize state
        const state = {
            type: "game_state",
            p1: { x: round1(p1.x), y: round1(p1.y), hp: p1.hp, facingRight: p1.facingRight, atk: p1.isAttacking },
            p2: { x: round1(p2.x), y: round1(p2.y), hp: p2.hp, facingRight: p2.facingRight, atk: p2.isAttacking },
            t: timeLeft,
            end: (timeLeft <= 0 || p1.hp <= 0 || p2.hp <= 0) ? determineWinner() : null
        };

        if (state.p1.x !== lastGameState.p1?.x || state.p1.y !== lastGameState.p1?.y || state.p1.atk ||
            state.p2.x !== lastGameState.p2?.x || state.p2.y !== lastGameState.p2?.y || state.p2.atk ||
            state.p1.hp !== lastGameState.p1?.hp || state.p2.hp !== lastGameState.p2?.hp ||
            state.t !== lastGameState.t) {

            sendData(state);
            lastGameState = state;
            // Clear attack flags after sending so we don't spam attack triggers
            p1.isAttacking = false;
            p2.isAttacking = false;
        }
    }

    let gameActive = false;
    let gameTimer = null;
    let syncTimer = null;
    let physicsTimer = null;
    let loopId = null;
    let timeLeft = 60;

    // Multiplayer State
    let gameMode = "local"; // "local", "host", "client"
    let peer = null;
    let conn = null;
    let lastStateBroadcast = 0; // Throttle state syncs
    let lastInputBroadcast = 0; // Throttle client inputs syncs

    const SPEED = 8;
    const ATTACK_COOLDOWN = 500;
    const DAMAGE = 10;

    // Bounds
    const minX = 0;
    const minY = 5; // percentage
    const maxY = 40; // percentage

    const p1 = {
        el: document.getElementById("player1"),
        x: 200, y: 12, hp: 100, width: 250,
        facingRight: true, lastAttack: 0, isHit: false, isAttacking: false
    };

    const p2 = {
        el: document.getElementById("player2"),
        x: window.innerWidth - 450, y: 12, hp: 100, width: 250,
        facingRight: false, lastAttack: 0, lastProcessedAttack: 0, isHit: false, isAttacking: false
    };

    const startLocalBtn = document.getElementById("start-local-btn");
    const startOnlineBtn = document.getElementById("start-online-btn");
    const lobbyScreen = document.getElementById("lobby-screen");
    const backLobbyBtn = document.getElementById("back-lobby-btn");
    const hostBtn = document.getElementById("host-btn");
    const joinBtn = document.getElementById("join-btn");
    const joinCodeInput = document.getElementById("join-code-input");
    const roomCodeDisplay = document.getElementById("room-code-display");
    const roomCodeText = document.getElementById("room-code-text");
    const joinStatus = document.getElementById("join-status");

    startLocalBtn.addEventListener("click", () => {
        gameMode = "local";
        startScreen.classList.add("hidden");
        selectScreen.classList.remove("hidden");
        document.getElementById("select-p2").querySelector("h3").innerText = "Player 2";
        fightBtn.innerText = "FIGHT!";
        fightBtn.disabled = false;
    });

    startOnlineBtn.addEventListener("click", () => {
        startScreen.classList.add("hidden");
        lobbyScreen.classList.remove("hidden");
    });

    backLobbyBtn.addEventListener("click", () => {
        lobbyScreen.classList.add("hidden");
        startScreen.classList.remove("hidden");
        if (peer) {
            peer.destroy();
            peer = null;
        }
    });

    // --- ONLINE LOBBY LOGIC ---
    hostBtn.addEventListener("click", () => {
        hostBtn.disabled = true;
        peer = new Peer();

        peer.on("open", (id) => {
            roomCodeText.innerText = id;
            roomCodeDisplay.classList.remove("hidden");
        });

        peer.on("connection", (connection) => {
            conn = connection;
            gameMode = "host";

            conn.on("close", () => console.warn("CONNECTION CLOSED by Client"));
            conn.on("error", (err) => console.error("CONNECTION ERROR (Host):", err));

            setupConnection();

            // Host naturally plays as P1 because they created the room
            document.getElementById("select-p1").querySelector("h3").innerText = "You (P1)";
            document.getElementById("select-p2").querySelector("h3").innerText = "Opponent (P2)";

            // Host uses default P1 controls (Arrows/Enter)
            document.getElementById("select-p1").querySelector("p").innerText = "Move: Arrows | Attack: Enter";
            document.getElementById("select-p2").querySelector("p").innerText = "Move: Arrows | Attack: Enter (Waiting...)";

            lobbyScreen.classList.add("hidden");
            selectScreen.classList.remove("hidden");

            fightBtn.innerText = "WAITING FOR P2...";
            fightBtn.disabled = true;

            // Send Initial Character Sync
            broadcastCharSync();
        });
    });

    joinBtn.addEventListener("click", () => {
        const roomId = joinCodeInput.value.trim();
        if (!roomId) return;

        joinBtn.disabled = true;
        joinStatus.innerText = "Connecting...";
        joinStatus.classList.remove("hidden");

        peer = new Peer();
        peer.on("open", () => {
            // CRITICAL FIX: Use { reliable: false } for game data to prevent TCP-like head-of-line blocking (stalls)
            conn = peer.connect(roomId, { reliable: false });
            conn.on("open", () => {
                gameMode = "client";
                setupConnection();

                // Client naturally plays as P2
                document.getElementById("select-p1").querySelector("h3").innerText = "Opponent (P1)";
                document.getElementById("select-p2").querySelector("h3").innerText = "You (P2)";

                // Client uses Arrows/Enter (which gets mapped to P2 WASD/Space internally)
                document.getElementById("select-p1").querySelector("p").innerText = "Move: Arrows | Attack: Enter (Waiting...)";
                document.getElementById("select-p2").querySelector("p").innerText = "Move: Arrows | Attack: Enter";

                lobbyScreen.classList.add("hidden");
                selectScreen.classList.remove("hidden");

                fightBtn.innerText = "READY!";
                fightBtn.disabled = false;
            });
            conn.on("error", (err) => {
                joinStatus.innerText = "Connection Failed!";
                joinBtn.disabled = false;
            });
        });
    });

    function setupConnection() {
        conn.on("data", (rawData) => {
            let data = rawData;
            try { if (typeof rawData === "string") data = JSON.parse(rawData); } catch (e) { }

            if (data.type === "char_sync") {
                if (data.p1Char && p1Char !== data.p1Char) {
                    p1Char = data.p1Char;
                    document.getElementById("p1-sprite").className = `sprite-preview ${p1Char}-preview`;
                    document.querySelectorAll(".p1-btn").forEach(b => {
                        b.classList.toggle("active", b.dataset.char === p1Char);
                    });
                }
                if (data.p2Char && p2Char !== data.p2Char) {
                    p2Char = data.p2Char;
                    document.getElementById("p2-sprite").className = `sprite-preview ${p2Char}-preview`;
                    document.querySelectorAll(".p2-btn").forEach(b => {
                        b.classList.toggle("active", b.dataset.char === p2Char);
                    });
                }
            } else if (data.type === "start_game") {
                selectScreen.classList.add("hidden");
                battleScreen.classList.remove("hidden");
                startBattle();
            } else if (data.type === "p2_ready") {
                if (gameMode === "host") {
                    fightBtn.innerText = "FIGHT!";
                    fightBtn.disabled = false;
                }
            } else if (data.type === "end_game") {
                endGame(data.message);
            } else if (data.type === "return_to_select") {
                endScreen.classList.add("hidden");
                selectScreen.classList.remove("hidden");
                fightBtn.innerText = "READY!";
                fightBtn.disabled = false;
            } else if (data.type === "input_sync") {
                // Client sends their inputs to Host for processing
                p2Keys = data.inputs;

                // HOST EVENT LISTENER: if Client explicitly says they attacked recently, instantly execute it!
                if (gameMode === "host" && data.lastAttackTime) {
                    // Only process each unique timestamp exactly once to prevent 1-shot machinegun damage
                    if (data.lastAttackTime !== p2.lastProcessedAttack) {
                        p2.lastProcessedAttack = data.lastAttackTime;
                        // Force the attack
                        p2.isAttacking = true;
                        triggerAttackAnim(p2);
                        if (checkCollision(p2, p1)) takeDamage(p1, DAMAGE);
                    }
                }

                // Trust Client coordinates to prevent background-tab rubberbanding
                if (data.x !== undefined) p2.x = data.x;
                if (data.y !== undefined) p2.y = data.y;
                if (data.facingRight !== undefined) p2.facingRight = data.facingRight;
            } else if (data.type === "game_state") {
                // Host sends the exact game state to Client
                p1.x = data.p1.x; p1.y = data.p1.y;
                p1.hp = data.p1.hp; p1.facingRight = data.p1.facingRight;
                if (data.p1.atk) triggerAttackAnim(p1);

                p2.hp = data.p2.hp;
                // DO NOT trigger P2 attack animation on the Client from the Host's broadcast!
                // The Client predicts its own attacks locally. Triggering it here overwrites p2.lastAttack
                // and creates an infinite one-shot machinegun loop over the network!
                if (data.p2.atk && gameMode !== "client") triggerAttackAnim(p2);

                // Client-Side Prediction: If Client is moving or has moved, ignore Host's coords entirely
                // We only let the Host dictate health and end conditions for P2 now.
                if (gameMode !== "client") {
                    p2.x = data.p2.x;
                    p2.y = data.p2.y;
                    p2.facingRight = data.p2.facingRight;
                }

                timeLeft = data.t;
                timerEl.innerText = timeLeft;
                updateHealthBars();

                if (data.end) {
                    endGame(data.end);
                }
            }
        });
    }

    function broadcastCharSync() {
        if (conn && conn.open) {
            sendData({ type: "char_sync", p1Char, p2Char });
        }
    }
    // --- END ONLINE LOBBY LOGIC ---

    let p1Char = "bunny";
    let p2Char = "dragon";

    const charData = {
        "bunny": { facingLeft: false },
        "dragon": { facingLeft: false },
        "bear": { facingLeft: true },
        "frog": { facingLeft: false }
    };

    document.querySelectorAll(".p1-btn").forEach(btn => {
        btn.addEventListener("click", (e) => {
            // If online client, only allow them to change P2
            if (gameMode === "client") return;

            const currentBtn = e.currentTarget;
            document.querySelectorAll(".p1-btn").forEach(b => b.classList.remove("active"));
            currentBtn.classList.add("active");
            p1Char = currentBtn.dataset.char;
            document.getElementById("p1-sprite").className = `sprite-preview ${p1Char}-preview`;
            broadcastCharSync();
        });
    });

    document.querySelectorAll(".p2-btn").forEach(btn => {
        btn.addEventListener("click", (e) => {
            // If online host, only allow them to change P1
            if (gameMode === "host") return;

            const currentBtn = e.currentTarget;
            document.querySelectorAll(".p2-btn").forEach(b => b.classList.remove("active"));
            currentBtn.classList.add("active");
            p2Char = currentBtn.dataset.char;
            document.getElementById("p2-sprite").className = `sprite-preview ${p2Char}-preview`;
            broadcastCharSync();
        });
    });

    fightBtn.addEventListener("click", () => {
        // In online mode, only the Host can actually start the game to ensure sync
        if (gameMode === "client") {
            sendData({ type: "p2_ready" });
            fightBtn.innerText = "WAITING FOR HOST...";
            fightBtn.disabled = true;
            return;
        }

        selectScreen.classList.add("hidden");
        battleScreen.classList.remove("hidden");

        if (gameMode === "host" && conn && conn.open) {
            sendData({ type: "start_game" });
        }
        startBattle();
    });

    restartBtn.addEventListener("click", () => {
        if (gameMode === "client") {
            restartBtn.innerText = "WAITING FOR HOST...";
            restartBtn.disabled = true;
            return;
        }

        endScreen.classList.add("hidden");
        selectScreen.classList.remove("hidden");

        if (gameMode === "host") {
            fightBtn.innerText = "WAITING FOR P2...";
            fightBtn.disabled = true;
            if (conn && conn.open) {
                sendData({ type: "return_to_select" });
            }
        } else {
            // Local mode
            fightBtn.innerText = "FIGHT!";
            fightBtn.disabled = false;
        }
    });

    function startBattle() {
        timeLeft = 60;
        timerEl.innerText = timeLeft;
        gameActive = true;

        p1.lastAttack = 0;
        p2.lastAttack = 0;
        p2.lastProcessedAttack = 0;

        p1.el.className = `fighter ${p1Char}`;
        p2.el.className = `fighter ${p2Char}`;

        // Remove focus from buttons so space/enter don't trigger them
        document.querySelectorAll("button").forEach(b => b.blur());

        p1.hp = 100;
        p2.hp = 100;
        p1.x = window.innerWidth * 0.2;
        p1.y = 12;
        p2.x = window.innerWidth * 0.8 - p2.width;
        p2.y = 12;

        updateHealthBars();

        if (gameTimer) clearInterval(gameTimer);
        if (syncTimer) clearInterval(syncTimer);
        if (physicsTimer) clearInterval(physicsTimer);

        // Timer only ticks down for Host/Local
        if (gameMode !== "client") {
            gameTimer = setInterval(updateTimer, 1000);
        }

        // Dedicated 30Hz Networking Tickers
        if (gameMode === "host") {
            syncTimer = setInterval(broadcastGameState, 33); // 30fps state broadcasting
        } else if (gameMode === "client") {
            syncTimer = setInterval(sendClientInputs, 33); // 30fps input broadcasting
        }

        physicsTimer = setInterval(physicsLoop, 16); // 60fps physics

        if (loopId) cancelAnimationFrame(loopId);
        renderLoop();
    }

    function updateTimer() {
        if (!gameActive) return;
        timeLeft--;
        timerEl.innerText = timeLeft;

        if (timeLeft <= 0) {
            endGame(determineWinner());
        }
    }

    function determineWinner() {
        if (p1.hp > p2.hp) return "Player 1 Wins!";
        if (p2.hp > p1.hp) return "Player 2 Wins!";
        return "It's a Draw!";
    }

    function endGame(message) {
        if (!gameActive) return;
        gameActive = false;
        clearInterval(gameTimer);
        clearInterval(syncTimer);
        clearInterval(physicsTimer);
        cancelAnimationFrame(loopId);
        winnerText.innerText = message;

        if (gameMode === "host" && conn && conn.open) {
            sendData({ type: "end_game", message: message });
        }

        setTimeout(() => {
            battleScreen.classList.add("hidden");
            endScreen.classList.remove("hidden");

            // Reset restart button for the next game
            restartBtn.innerText = "Restart Game";
            restartBtn.disabled = false;
        }, 1500);
    }

    function updateHealthBars() {
        health1pEl.style.width = p1.hp + "%";
        health2pEl.style.width = p2.hp + "%";

        if (p1.hp <= 30) health1pEl.classList.add("low");
        else health1pEl.classList.remove("low");

        if (p2.hp <= 30) health2pEl.classList.add("low");
        else health2pEl.classList.remove("low");
    }

    function takeDamage(player, amount) {
        player.hp -= amount;
        if (player.hp < 0) player.hp = 0;
        updateHealthBars();

        player.isHit = true;
        player.el.classList.add("hit");
        setTimeout(() => {
            player.isHit = false;
            player.el.classList.remove("hit");
        }, 300);

        // INSTANT HP SYNC: Don't wait for 30fps heartbeat, ping the client immediately!
        if (gameMode === "host") broadcastGameState();

        if (player.hp <= 0 && gameMode !== "client") {
            // Only Host/Local triggers game over logic directly
            endGame(player === p1 ? "Player 2 Wins!" : "Player 1 Wins!");
        }
    }

    function triggerAttackAnim(player) {
        player.lastAttack = performance.now();
        const pScale = player.el.style.transform.includes("(-1)") ? -1 : 1;
        player.el.style.transform = `scaleX(${pScale}) scale(1.1) rotate(${player.facingRight ? 10 : -10}deg)`;
    }

    function checkCollision(attacker, target) {
        const aCenter = attacker.x + attacker.width / 2;
        const tCenter = target.x + target.width / 2;

        const dist = Math.abs(aCenter - tCenter);
        const yDist = Math.abs(attacker.y - target.y);

        // Huge horizontal forgiveness! If their centers are within 375 pixels (1.5 * 250), it hits.
        // P1's center (125) + P2's center (125) = 250 just to touch borders.
        if (dist < attacker.width * 1.5 && yDist < 15) {
            // Check direction: if facingRight, attacker's center must be to the left of target's right edge
            if (attacker.facingRight && aCenter < tCenter + attacker.width * 0.5) return true;
            if (!attacker.facingRight && aCenter > tCenter - attacker.width * 0.5) return true;
        }
        return false;
    }

    function physicsLoop() {
        if (!gameActive) return;

        const maxX = window.innerWidth - p1.width;

        // --- CLIENT PREDICTION ---
        if (gameMode === "client") {
            if (!p2.isHit) {
                if (localPlayerKeys["ArrowLeft"]) { p2.x -= SPEED; p2.facingRight = false; }
                if (localPlayerKeys["ArrowRight"]) { p2.x += SPEED; p2.facingRight = true; }
                if (localPlayerKeys["ArrowUp"]) { p2.y += SPEED * 0.1; }
                if (localPlayerKeys["ArrowDown"]) { p2.y -= SPEED * 0.1; }

                // The Client simulates attacking locally (for animation responsiveness) 
                // Host will still be the authority on damage
                if (localPlayerKeys["Enter"] && performance.now() - p2.lastAttack > ATTACK_COOLDOWN) {
                    p2.isAttacking = true;
                    triggerAttackAnim(p2);
                    // VISUAL PREDICTION: Instantly flash P1 red for zero-latency feel!
                    if (checkCollision(p2, p1)) {
                        p1.isHit = true;
                        p1.el.classList.add("hit");
                        setTimeout(() => { p1.isHit = false; p1.el.classList.remove("hit"); }, 300);
                    }
                }
            }
            p2.x = Math.max(minX, Math.min(p2.x, maxX));
            p2.y = Math.max(minY, Math.min(p2.y, maxY));
        }

        if (gameMode !== "client") {
            let stateChanged = false;

            // Player 1 Movement (Arrows)
            if (!p1.isHit) {
                if (keys["ArrowLeft"]) { p1.x -= SPEED; p1.facingRight = false; stateChanged = true; }
                if (keys["ArrowRight"]) { p1.x += SPEED; p1.facingRight = true; stateChanged = true; }
                if (keys["ArrowUp"]) { p1.y += SPEED * 0.1; stateChanged = true; }
                if (keys["ArrowDown"]) { p1.y -= SPEED * 0.1; stateChanged = true; }

                // Player 1 Attack (Enter)
                if (keys["Enter"] && performance.now() - p1.lastAttack > ATTACK_COOLDOWN) {
                    p1.isAttacking = true;
                    stateChanged = true;
                    triggerAttackAnim(p1);
                    if (checkCollision(p1, p2)) takeDamage(p2, DAMAGE);
                }

            }

            // Player 2 Movement (WASD if Local, p2Keys if Host)
            if (!p2.isHit) {
                const p2Input = gameMode === "host" ? p2Keys : keys;

                if (p2Input["a"] || p2Input["A"]) { p2.x -= SPEED; p2.facingRight = false; stateChanged = true; }
                if (p2Input["d"] || p2Input["D"]) { p2.x += SPEED; p2.facingRight = true; stateChanged = true; }
                if (p2Input["w"] || p2Input["W"]) { p2.y += SPEED * 0.1; stateChanged = true; }
                if (p2Input["s"] || p2Input["S"]) { p2.y -= SPEED * 0.1; stateChanged = true; }

                // Player 2 Attack (Space - Local only, Host relies on Client's lastAttackTime packet)
                if (gameMode !== "host" && keys[" "] && performance.now() - p2.lastAttack > ATTACK_COOLDOWN) {
                    p2.isAttacking = true;
                    stateChanged = true;
                    triggerAttackAnim(p2);
                    if (checkCollision(p2, p1)) takeDamage(p1, DAMAGE);
                }
            }

            // Constraints
            p1.x = Math.max(minX, Math.min(p1.x, maxX));
            p2.x = Math.max(minX, Math.min(p2.x, maxX));
            p1.y = Math.max(minY, Math.min(p1.y, maxY));
            p2.y = Math.max(minY, Math.min(p2.y, maxY));
        } // End if (gameMode !== "client")
    }

    function renderLoop() {
        if (!gameActive) return;

        // --- DEBUG OVERLAY ---
        let debugEl = document.getElementById("debug-overlay");
        if (!debugEl) {
            debugEl = document.createElement("div");
            debugEl.id = "debug-overlay";
            debugEl.style.position = "absolute";
            debugEl.style.top = "10px";
            debugEl.style.left = "10px";
            debugEl.style.color = "yellow";
            debugEl.style.fontSize = "16px";
            debugEl.style.fontFamily = "monospace";
            debugEl.style.backgroundColor = "rgba(0,0,0,0.5)";
            debugEl.style.padding = "10px";
            debugEl.style.zIndex = "9999";
            debugEl.style.pointerEvents = "none";
            debugEl.style.display = showDebug ? "block" : "none"; // Set initial display based on showDebug
            document.body.appendChild(debugEl);
        }

        if (showDebug) { // Wrap debug updates in if (showDebug)
            const tCenter = p1.x + p1.width / 2;
            const aCenter = p2.x + p2.width / 2; // Changed from aFrontEdge to aCenter for consistency with checkCollision
            const dist = Math.abs(aCenter - tCenter);
            const yDist = Math.abs(p2.y - p1.y);
            let colDetail = `dist: ${Math.round(dist)} | yDist: ${Math.round(yDist)}<br>`;
            if (dist < p2.width * 1.5 && yDist < 15) { // Adjusted collision check to match checkCollision function
                if (p2.facingRight && aCenter < tCenter + p2.width * 0.5) colDetail += `[HITTING RIGHT]`;
                else if (!p2.facingRight && aCenter > tCenter - p2.width * 0.5) colDetail += `[HITTING LEFT]`;
                else colDetail += `[WRONG DIRECTION OR TOO FAR]`;
            } else {
                colDetail += `[OUT OF RANGE]`;
            }

            if (gameMode === "host") {
                debugEl.innerHTML = `💻 HOST MODE<br>` +
                    `P1 x: ${Math.round(p1.x)} hp: ${p1.hp}<br>` +
                    `P2 x: ${Math.round(p2.x)} hp: ${p2.hp} fr: ${p2.facingRight}<br>` +
                    `P2 latest atk packet: ${p2.lastProcessedAttack}<br>` + colDetail;
            } else if (gameMode === "client") {
                debugEl.innerHTML = `🌐 CLIENT<br>` +
                    `P2 x: ${Math.round(p2.x)} | lastAtk: ${p2.lastAttack}<br>` + colDetail;
            } else {
                debugEl.innerHTML = `🏠 LOCAL<br>P1 hp: ${p1.hp} | P2 hp: ${p2.hp}<br>` + colDetail;
            }
        } else if (debugEl) { // If debug is off, ensure the element is hidden
            debugEl.style.display = "none";
        }
        // --- END DEBUG OVERLAY ---

        p1.el.style.left = p1.x + "px";
        p1.el.style.bottom = p1.y + "%";
        p1.el.style.zIndex = Math.round(100 - p1.y);

        p2.el.style.left = p2.x + "px";
        p2.el.style.bottom = p2.y + "%";
        p2.el.style.zIndex = Math.round(100 - p2.y);

        let p1NaturalLeft = charData[p1Char].facingLeft;
        let p1Scale = p1.facingRight ? (p1NaturalLeft ? -1 : 1) : (p1NaturalLeft ? 1 : -1);

        let p2NaturalLeft = charData[p2Char].facingLeft;
        let p2Scale = p2.facingRight ? (p2NaturalLeft ? -1 : 1) : (p2NaturalLeft ? 1 : -1);

        if (performance.now() - p1.lastAttack > 200) {
            p1.el.style.transform = `scaleX(${p1Scale})`;
        } else {
            p1.el.style.transform = `scaleX(${p1Scale}) scale(1.1) rotate(${p1.facingRight ? 10 : -10}deg)`;
        }

        if (performance.now() - p2.lastAttack > 200) {
            p2.el.style.transform = `scaleX(${p2Scale})`;
        } else {
            p2.el.style.transform = `scaleX(${p2Scale}) scale(1.1) rotate(${p2.facingRight ? 10 : -10}deg)`;
        }

        loopId = requestAnimationFrame(renderLoop);
    }
});
