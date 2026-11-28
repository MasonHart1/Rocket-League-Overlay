
const WebSocket = require("ws");
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");

// =========================
// CONFIGURATION
// =========================

const GAME_URL = "ws://127.0.0.1:49124";
const PORT = 3000;

const MY_ID =
    "Epic|b07e029dc4c445be9a3d3508f546ec61|0";

const logPath = path.join(
    os.homedir(),
    "OneDrive",
    "Documents",
    "My Games",
    "Rocket League",
    "TAGame",
    "Logs",
    "Launch.log"
);

const statsFile = path.join(__dirname, "stats.json");

const playlistIDs = {
    "1v1": 10,
    "2v2": 11,
    "3v3": 13,
    "Hoops": 27,
    "Rumble": 28,
    "Dropshot": 29,
    "Snow Day": 30,
    "Heatseeker": 63
};

// =========================
// STATS
// =========================

function loadStats() {
    try {
        return JSON.parse(fs.readFileSync(statsFile, "utf8"));
    } catch {
        return {
            wins: 0,
            losses: 0,
            streakType: "",
            streakCount: 0,
            processedMatches: [],
            currentMMR: null,
            currentGamemode: null
        };
    }
}

let stats = loadStats();
let browserClients = [];

function saveStats() {
    fs.writeFileSync(
        statsFile,
        JSON.stringify(stats, null, 2)
    );
}

function broadcast() {
    const data = JSON.stringify(stats);

    browserClients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(data);
        }
    });
}

// =========================
// MMR TRACKING
// =========================


let currentMMR = stats.currentMMR ?? null;
let currentGamemode = stats.currentGamemode ?? null;

function readMMR() {
    try {
        const log = fs.readFileSync(logPath, "utf8");
        const lines = log.split(/\r?\n/);

        let latestMMR = null;
        let latestGamemode = null;

        for (let i = 0; i < lines.length; i++) {
            const match = lines[i].match(
                /Post-divide PartyLeaderMMR:\s*([\d.]+)/
            );

            if (!match) continue;

            // Search farther ahead for the playlist
            const context = lines.slice(i, i + 10).join("\n");

            const playlist = context.match(
                /StartMatchmaking at .*? playlists (\d+)/
            );

            if (!playlist) continue;

            latestMMR = Math.round(
                Number(match[1]) * 20 + 100
            );

            latestGamemode = Number(playlist[1]);
        }

        if (latestMMR === null) return;

        const gamemodeName = Object.keys(playlistIDs).find(
            key => playlistIDs[key] === latestGamemode
        );

        if (!gamemodeName) return;

        if (
            latestMMR !== currentMMR ||
            latestGamemode !== currentGamemode
        ) {
            currentMMR = latestMMR;
            currentGamemode = latestGamemode;

            stats.currentMMR = currentMMR;
            stats.currentGamemode = currentGamemode;
            stats.currentGamemodeName = gamemodeName;

            saveStats();
            broadcast();

            console.log(
                `Updated ${gamemodeName} MMR:`,
                currentMMR
            );
        }

    } catch (error) {
        console.log(
            "Could not read Rocket League log:",
            error.message
        );
    }
}

setInterval(readMMR, 10000);


// =========================
// MATCH TRACKING
// =========================

function processMatch(data) {
    const game = data.Game;

    if (!game || !game.bHasWinner) return;

    const matchId = data.MatchGuid;

    if (
        !matchId ||
        stats.processedMatches.includes(matchId)
    ) return;

    const me = data.Players?.find(
        player => player.PrimaryId === MY_ID
    );

    if (!me) return;

    const won =
        (game.Winner === "Blue" && me.TeamNum === 0) ||
        (game.Winner === "Orange" && me.TeamNum === 1);

    const result = won ? "W" : "L";

    if (won) {
        stats.wins++;
        console.log("🏆 YOU WON!");
    } else {
        stats.losses++;
        console.log("❌ YOU LOST!");
    }

    // Update streak
    stats.streakCount =
        stats.streakType === result
            ? stats.streakCount + 1
            : 1;

    stats.streakType = result;

    // Save processed match
    stats.processedMatches.push(matchId);

    stats.processedMatches =
        stats.processedMatches.slice(-500);

    saveStats();
    broadcast();

    const totalGames = stats.wins + stats.losses;

    console.log("-------------------------");
    console.log("Wins:", stats.wins);
    console.log("Losses:", stats.losses);

    console.log(
        "Win Rate:",
        ((stats.wins / totalGames) * 100).toFixed(1) + "%"
    );

    console.log(
        "Streak:",
        stats.streakType,
        stats.streakCount
    );

    console.log(
        "Current MMR:",
        stats.currentMMR ?? "Waiting..."
    );

    console.log("-------------------------\n");
}

// =========================
// HTTP SERVER
// =========================

const server = http.createServer((req, res) => {

    // RESET STATS
    if (
        req.method === "POST" &&
        req.url === "/reset"
    ) {
        stats.wins = 0;
        stats.losses = 0;
        stats.streakType = "";
        stats.streakCount = 0;

        // Keep match IDs to prevent duplicates
        saveStats();
        broadcast();

        res.writeHead(200, {
            "Content-Type": "application/json"
        });

        return res.end(JSON.stringify({
            success: true
        }));
    }

    // GET STATS
    if (req.url === "/stats") {
        res.writeHead(200, {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*"
        });

        return res.end(JSON.stringify(stats));
    }

    // OVERLAY
    if (
        req.url === "/" ||
        req.url === "/overlay.html"
    ) {
        res.writeHead(200, {
            "Content-Type": "text/html"
        });

        return res.end(
            fs.readFileSync(
                path.join(__dirname, "overlay.html")
            )
        );
    }

    res.writeHead(404);
    res.end("Not found");
});

// =========================
// BROWSER WEBSOCKET
// =========================

const wss = new WebSocket.Server({ server });

wss.on("connection", client => {
    browserClients.push(client);

    client.send(JSON.stringify(stats));

    client.on("close", () => {
        browserClients = browserClients.filter(
            c => c !== client
        );
    });
});

// =========================
// START SERVER
// =========================

server.listen(PORT, "127.0.0.1", () => {
    console.log(
        `Overlay running at http://127.0.0.1:${PORT}`
    );
});

// =========================
// ROCKET LEAGUE CONNECTION
// =========================

function connectToGame() {
    console.log("Connecting to Rocket League...");

    const gameSocket = new WebSocket(GAME_URL);

    gameSocket.on("open", () => {
        console.log("Connected to Rocket League!");
        console.log("Waiting for match results...\n");
    });

    gameSocket.on("message", raw => {
        try {
            const message = JSON.parse(raw);

            const data =
                typeof message.Data === "string"
                    ? JSON.parse(message.Data)
                    : message.Data;

            if (
                message.Event === "UpdateState" ||
                message.Event === "MatchEnded"
            ) {
                processMatch(data);
            }

        } catch (error) {
            console.log(
                "Event parsing error:",
                error.message
            );
        }
    });

    gameSocket.on("close", () => {
        console.log(
            "Game connection closed. Retrying in 5 seconds..."
        );

        setTimeout(connectToGame, 5000);
    });

    gameSocket.on("error", error => {
        console.log(
            "Game connection error:",
            error.message
        );
    });
}

connectToGame();
