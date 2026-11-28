const fs = require("fs");
const path = require("path");
const os = require("os");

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

let currentMMR = null;
let currentGamemode = null;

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

            const context = lines.slice(i, i + 4).join("\n");
            const playlist = context.match(
                /StartMatchmaking at .*? playlists (\d+)/
            );

            if (!playlist) continue;

            latestMMR = Math.round(Number(match[1]) * 20 + 100);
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

            console.log(`Updated ${gamemodeName} MMR:`, currentMMR);
        }

    } catch (error) {
        console.log("Could not read Rocket League log:", error.message);
    }
}

setInterval(readMMR, 3000);

const WebSocket = require("ws");

const MY_PLAYER_ID =
    "Epic|b07e029dc4c445be9a3d3508f546ec61|0";

const socket = new WebSocket("ws://127.0.0.1:49124");

const processedMatches = new Set();

let wins = 0;
let losses = 0;

socket.on("open", () => {
    console.log("Connected to Rocket League!");
    console.log("Waiting for match results...\n");
});

socket.on("message", (raw) => {
    try {
        const message = JSON.parse(raw);

        const data = typeof message.Data === "string"
            ? JSON.parse(message.Data)
            : message.Data;
        if (message.Event !== "UpdateState") return;
        if (!data.Game?.bHasWinner) return;

        const matchId = data.MatchGuid;

        if (!matchId || processedMatches.has(matchId)) return;

        const me = data.Players.find(
            player => player.PrimaryId === MY_PLAYER_ID
        );

        if (!me) return;

        processedMatches.add(matchId);

        const winner = data.Game.Winner;
        const myTeam = me.TeamNum;

        const won =
            (winner === "Blue" && myTeam === 0) ||
            (winner === "Orange" && myTeam === 1);

        if (won) {
            wins++;
            console.log("🏆 YOU WON!");
        } else {
            losses++;
            console.log("❌ YOU LOST!");
        }

        console.log("-------------------------");
        console.log("Wins:", wins);
        console.log("Losses:", losses);
        console.log(
            "Win Rate:",
            ((wins / (wins + losses)) * 100).toFixed(1) + "%"
        );
        console.log("Current MMR:", currentMMR ?? "Waiting...");
        console.log("-------------------------\n");


    } catch (error) {
        console.log("Error:", error.message);
    }
});

socket.on("error", error => {
    console.log("Connection error:", error.message);
});
