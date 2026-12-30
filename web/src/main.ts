import Phaser from "phaser";
import { VIEW, type GameMode } from "@beumerang/shared";
import { GameScene } from "./game.js";
import { WebSocketClient } from "./network.js";
import "./style.css";

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) {
    throw new Error(`Élément HTML introuvable : ${id}`);
  }
  return found as T;
}

const menu = element<HTMLElement>("menu");
const gameShell = element<HTMLElement>("game-shell");
const playerInput = element<HTMLInputElement>("player-name");
const serverInput = element<HTMLInputElement>("server-url");
const menuStatus = element<HTMLElement>("menu-status");
const gameStatus = element<HTMLElement>("game-status");
const soloButton = element<HTMLButtonElement>("solo");
const onlineButton = element<HTMLButtonElement>("online");
const leaveButton = element<HTMLButtonElement>("leave");

let game: Phaser.Game | null = null;
let network: WebSocketClient | null = null;

const configuredUrl = import.meta.env.VITE_WEBSOCKET_URL;
const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);
serverInput.value = configuredUrl ?? (isLocal ? "ws://127.0.0.1:9080/ws" : "");
serverInput.placeholder = "wss://votre-serveur.cloudfront.net/ws";

function setMenuStatus(message: string): void {
  menuStatus.textContent = message;
}

function setGameStatus(message: string): void {
  gameStatus.textContent = message;
}

function stopGame(): void {
  network?.close();
  network = null;
  if (game) {
    game.destroy(true);
    game = null;
  }
}

function returnToMenu(): void {
  stopGame();
  gameShell.hidden = true;
  menu.hidden = false;
  setMenuStatus("Choisissez Solo ou En ligne.");
}

function launch(mode: GameMode): void {
  const playerName = playerInput.value.trim() || "Joueur";
  let websocketUrl: string | undefined;
  if (mode === "online") {
    try {
      const parsed = new URL(serverInput.value.trim());
      if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
        throw new Error("protocol");
      }
      if (window.location.protocol === "https:" && parsed.protocol === "ws:") {
        setMenuStatus("Une page HTTPS exige une URL wss://.");
        return;
      }
      websocketUrl = parsed.toString();
    } catch {
      setMenuStatus("Renseignez une URL WebSocket valide (ws:// ou wss://).");
      return;
    }
  }

  stopGame();
  menu.hidden = true;
  gameShell.hidden = false;
  setGameStatus(mode === "solo" ? "Mode solo" : "Connexion au serveur…");

  let scene: GameScene | null = null;
  if (mode === "online" && websocketUrl) {
    const client = new WebSocketClient(websocketUrl, playerName, {
      onStatus: setGameStatus,
      onWelcome: () => setGameStatus("Connecté"),
      onSnapshot: (snapshot) => scene?.receiveSnapshot(snapshot),
      onEvent: (event) => scene?.showEvent(event),
      onClose: () => setGameStatus("Déconnecté — Échap pour revenir au menu"),
    });
    network = client;
    scene = new GameScene({
      mode,
      playerName,
      network: client,
      onExit: () => window.setTimeout(returnToMenu, 0),
    });
  } else {
    scene = new GameScene({
      mode,
      playerName,
      onExit: () => window.setTimeout(returnToMenu, 0),
    });
  }

  if (!scene) {
    throw new Error("Scène de jeu non initialisée");
  }
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game-container",
    width: VIEW.width,
    height: VIEW.height,
    backgroundColor: "#090c13",
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    render: { antialias: true },
    scene: [scene],
  });

  if (network) {
    try {
      network.connect();
    } catch {
      setGameStatus("URL WebSocket invalide");
      window.setTimeout(returnToMenu, 0);
    }
  }
}

soloButton.addEventListener("click", () => launch("solo"));
onlineButton.addEventListener("click", () => launch("online"));
leaveButton.addEventListener("click", returnToMenu);
window.addEventListener("beforeunload", () => network?.close());
setMenuStatus("Choisissez Solo ou En ligne.");
