import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI } from '@google/genai';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { signUserSessionToken, verifyUserSessionToken } from './src/lib/sessionToken.ts';
import { type AuthRequest, optionalAuth, requireAuth } from './src/middleware/auth.ts';
import {
  adminCreateTournament,
  adminDeleteTournament,
  adminUpdateUser,
  authenticateUserWithPassword,
  claimDailyCoins,
  claimMissionReward,
  claimWelcomeReward,
  createClubNews,
  deleteClubNews,
  ensureDatabaseSchema,
  ensureInitialAdminUser,
  getAdminOverview,
  getAppSetting,
  getLeaderboard,
  getOrCreateUser,
  getPublicPlayerProfile,
  getRecentMatchesForUser,
  getUserByUid,
  getUserMissions,
  getWelcomeRewardStatus,
  insertGlobalChatMessage,
  insertPrivateChatMessage,
  joinTournament,
  listClubNews,
  listGlobalChatMessages,
  listPrivateChatMessages,
  listPrivateConversations,
  listTournaments,
  listUserFriendships,
  markTournamentPreNotified,
  PRIMARY_ADMIN_EMAIL,
  purchaseCosmetic,
  recordMatchResult,
  registerUserWithPassword,
  removeFriendship,
  respondFriendRequest,
  respondTournamentInvite,
  searchSocialPlayers,
  sendFriendRequest,
  setAppSetting,
  updateUserProfile,
} from './src/db/users.ts';
import { DOMINO_SKINS, TABLE_THEMES } from './src/game/catalog.ts';
import {
  advanceToNextRound,
  type BoardSide,
  chooseBestBotMove,
  computeEloDelta,
  createMatchState,
  type DominoMatchState,
  drawFromBoneyardMove,
  type GameMode,
  passTurnMove,
  playTileMove,
  resolveDisconnectForfeit,
  type RoomVisibility,
  type RuleVariant,
} from './src/game/dominoEngine.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// ============================================================================
// Server-Authoritative Multiplayer Rooms
// ============================================================================

interface RoomSeat {
  seat: number;
  uid: string;
  displayName: string;
  avatarUrl: string;
  isBot: boolean;
  connected: boolean;
  disconnectDeadlineMs?: number | null;
  voiceActive?: boolean;
  voiceMuted?: boolean;
  elo: number;
  rankTier: string;
  level: number;
  activeSkin: string;
  ws?: WebSocket;
}

interface ServerRoom {
  roomCode: string;
  title: string;
  mode: GameMode;
  ruleVariant: RuleVariant;
  visibility: RoomVisibility;
  playerCount: 2 | 3 | 4;
  teamMode: boolean;
  targetScore: number;
  anteCoins: number;
  hostUid: string;
  hostName: string;
  tournamentId?: number;
  seats: RoomSeat[];
  spectators: Map<WebSocket, { uid: string; displayName: string }>;
  match: DominoMatchState | null;
  botTimer?: NodeJS.Timeout;
  emptyCleanupTimer?: NodeJS.Timeout;
  reconnectTimers?: Map<string, NodeJS.Timeout>;
  forfeitClosed?: boolean;
  recordedMatch: boolean;
  paseCorridoByUid: Record<string, number>;
  createdAt: number;
}

interface MatchmakingEntry {
  uid: string;
  displayName: string;
  avatarUrl: string;
  elo: number;
  rankTier: string;
  level: number;
  activeSkin: string;
  coins: number | null;
  mode: 'casual' | 'ranked';
  ruleVariant: RuleVariant;
  playerCount: 2 | 3 | 4;
  teamMode: boolean;
  targetScore: number;
  anteCoins: number;
  ws: WebSocket;
  joinedAt: number;
}

// ============================================================================
// Live Club Presence & Messaging Bus
// ============================================================================

const clubSocketsByUid = new Map<string, Set<WebSocket>>();
const userLastActiveMs = new Map<string, number>();

function markUserActive(uid: string) {
  if (!uid || uid.startsWith('bot_') || uid.startsWith('guest_')) return;
  userLastActiveMs.set(uid, Date.now());
}

function getOnlineUserUids(): Set<string> {
  const cutoff = Date.now() - 60_000;
  const set = new Set<string>();
  for (const [uid, sockets] of clubSocketsByUid.entries()) {
    for (const s of sockets) {
      if (s.readyState === WebSocket.OPEN) {
        set.add(uid);
        break;
      }
    }
  }
  for (const [uid, ts] of userLastActiveMs.entries()) {
    if (ts >= cutoff) {
      set.add(uid);
    }
  }
  for (const r of rooms.values()) {
    for (const s of r.seats) {
      if (!s.isBot && s.connected && !s.uid.startsWith('guest_')) {
        set.add(s.uid);
      }
    }
  }
  return set;
}

function broadcastToClubAll(payload: Record<string, unknown>) {
  const encoded = JSON.stringify(payload);
  for (const sockets of clubSocketsByUid.values()) {
    for (const s of sockets) {
      if (s.readyState === WebSocket.OPEN) {
        s.send(encoded);
      }
    }
  }
}

function sendToClubUser(uid: string, payload: Record<string, unknown>) {
  const sockets = clubSocketsByUid.get(uid);
  if (!sockets) return;
  const encoded = JSON.stringify(payload);
  for (const s of sockets) {
    if (s.readyState === WebSocket.OPEN) {
      s.send(encoded);
    }
  }
}

const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_PASSCODE_SETTING_KEY = 'admin_passcode_hash';

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const [salt, hex] = storedHash.split(':');
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(passcode, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function timingSafeComparePlain(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function signAdminSessionToken(uid: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid, email, role: 'admin', exp: Date.now() + 1000 * 60 * 60 * 12 }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(payload).digest('base64url');
  return `adm.${payload}.${sig}`;
}

function verifyAdminSessionToken(token: string): { uid: string; email: string } | null {
  if (!token.startsWith('adm.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed.role !== 'admin' || !parsed.exp || parsed.exp < Date.now()) return null;
    return { uid: String(parsed.uid), email: String(parsed.email) };
  } catch {
    return null;
  }
}

async function resolveAdminToken(token: string): Promise<{ uid: string; email: string } | null> {
  if (!token) return null;
  if (token.startsWith('adm.')) {
    return verifyAdminSessionToken(token);
  }

  if (token.startsWith('usr.')) {
    const session = verifyUserSessionToken(token);
    if (!session) return null;
    try {
      const dbUser = await getUserByUid(session.uid);
      if (dbUser && !dbUser.isBanned && dbUser.role === 'admin') {
        return { uid: dbUser.uid, email: dbUser.email || PRIMARY_ADMIN_EMAIL };
      }
    } catch {
      return null;
    }
    return null;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const dbUser = await getUserByUid(decoded.uid);
    if (dbUser?.isBanned) return null;
    if (
      dbUser?.role === 'admin' ||
      (decoded.email && decoded.email.toLowerCase() === PRIMARY_ADMIN_EMAIL)
    ) {
      return { uid: decoded.uid, email: decoded.email || PRIMARY_ADMIN_EMAIL };
    }
  } catch {
    return null;
  }
  return null;
}

async function resolveAdminIdentity(req: Request): Promise<{ uid: string; email: string } | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length).trim();
  return resolveAdminToken(token);
}

async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const admin = await resolveAdminIdentity(req);
  if (!admin) {
    return res.status(403).json({ error: 'Acceso restringido a administradores.' });
  }
  (req as AuthRequest & { adminUser?: { uid: string; email: string } }).adminUser = admin;
  next();
}

const rooms = new Map<string, ServerRoom>();
const socketRoomBindings = new Map<
  WebSocket,
  { roomCode: string; uid: string; isSpectator?: boolean }
>();
const matchmakingQueues = new Map<string, MatchmakingEntry[]>();

function getMatchmakingBucketKey(opts: {
  mode: 'casual' | 'ranked';
  ruleVariant: RuleVariant;
  playerCount: 2 | 3 | 4;
  teamMode: boolean;
  targetScore: number;
  anteCoins: number;
}): string {
  return `${opts.mode}|${opts.ruleVariant}|${opts.playerCount}|${opts.teamMode ? 1 : 0}|${opts.targetScore}|${opts.anteCoins}`;
}

function computeDefaultAnteCoins(mode: GameMode, targetScore: number): number {
  if (targetScore === 500) return mode === 'ranked' || mode === 'tournament' ? 400 : 250;
  if (targetScore === 200) return mode === 'ranked' || mode === 'tournament' ? 220 : 125;
  if (targetScore === 50) return mode === 'ranked' || mode === 'tournament' ? 100 : 50;
  return mode === 'ranked' || mode === 'tournament' ? 150 : 75;
}

function broadcastMatchmakingStatus(bucketKey: string) {
  const rawBucket = matchmakingQueues.get(bucketKey);
  if (!rawBucket) return;
  const liveBucket = rawBucket.filter((e) => e.ws.readyState === WebSocket.OPEN);
  if (liveBucket.length === 0) {
    matchmakingQueues.delete(bucketKey);
    return;
  }
  matchmakingQueues.set(bucketKey, liveBucket);
  const sample = liveBucket[0];
  const payload = JSON.stringify({
    type: 'matchmaking_status',
    mode: sample.mode,
    ruleVariant: sample.ruleVariant,
    playerCount: sample.playerCount,
    teamMode: sample.teamMode,
    targetScore: sample.targetScore,
    anteCoins: sample.anteCoins,
    neededPlayers: sample.playerCount,
    queuedPlayers: liveBucket.map((e) => ({
      uid: e.uid,
      displayName: e.displayName,
      avatarUrl: e.avatarUrl,
      elo: e.elo,
      rankTier: e.rankTier,
      level: e.level,
      joinedAt: e.joinedAt,
    })),
  });
  for (const entry of liveBucket) {
    if (entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(payload);
    }
  }
}

function removeSocketFromMatchmaking(ws: WebSocket, uid?: string) {
  const affectedKeys: string[] = [];
  for (const [key, bucket] of matchmakingQueues.entries()) {
    const filtered = bucket.filter((e) => e.ws !== ws && (!uid || e.uid !== uid));
    if (filtered.length !== bucket.length) {
      if (filtered.length === 0) {
        matchmakingQueues.delete(key);
      } else {
        matchmakingQueues.set(key, filtered);
        affectedKeys.push(key);
      }
    }
  }
  for (const key of affectedKeys) {
    broadcastMatchmakingStatus(key);
  }
}

const BOT_PROFILES = [
  { name: 'Mateo Habana', elo: 1080, tier: 'Plata', level: 4, skin: 'ivory_classic' },
  { name: 'Sofía Reina', elo: 1240, tier: 'Oro', level: 7, skin: 'obsidian_gold' },
  { name: 'Don Carlos', elo: 1460, tier: 'Platino', level: 11, skin: 'jade_imperial' },
  { name: 'Valeria Cruz', elo: 1120, tier: 'Plata', level: 5, skin: 'amber_carey' },
];

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'DOM-';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function sanitizeMatchForPlayer(match: DominoMatchState, viewerUid: string) {
  return {
    ...match,
    boneyardCount: match.boneyard.length,
    boneyard: [], // Hide boneyard tile identities from clients
    players: match.players.map((p) => {
      const revealHand = p.uid === viewerUid || match.phase === 'round_end' || match.phase === 'match_end';
      return {
        ...p,
        handCount: p.hand.length,
        hand: revealHand ? p.hand : [],
      };
    }),
  };
}

function buildRoomBasePayload(room: ServerRoom) {
  return {
    roomCode: room.roomCode,
    title: room.title,
    mode: room.mode,
    ruleVariant: room.ruleVariant,
    visibility: room.visibility,
    playerCount: room.playerCount,
    teamMode: room.teamMode,
    targetScore: room.targetScore,
    anteCoins: room.anteCoins,
    hostUid: room.hostUid,
    hostName: room.hostName,
    tournamentId: room.tournamentId,
    tableEnded: Boolean(room.forfeitClosed),
    spectatorCount: room.spectators.size,
    seats: room.seats.map(({ ws: _ws, ...rest }) => rest),
  };
}

function broadcastRoomState(room: ServerRoom) {
  const baseRoom = buildRoomBasePayload(room);
  for (const seat of room.seats) {
    if (seat.ws && seat.ws.readyState === WebSocket.OPEN) {
      seat.ws.send(
        JSON.stringify({
          type: 'room_state',
          room: {
            ...baseRoom,
            isSpectator: false,
            match: room.match ? sanitizeMatchForPlayer(room.match, seat.uid) : null,
          },
        }),
      );
    }
  }
  for (const [specWs] of room.spectators.entries()) {
    if (specWs.readyState === WebSocket.OPEN) {
      specWs.send(
        JSON.stringify({
          type: 'room_state',
          room: {
            ...baseRoom,
            isSpectator: true,
            match: room.match ? sanitizeMatchForPlayer(room.match, '__spectator__') : null,
          },
        }),
      );
    } else {
      room.spectators.delete(specWs);
    }
  }
}

function broadcastToRoom(room: ServerRoom, payload: Record<string, unknown>) {
  const msg = JSON.stringify(payload);
  for (const seat of room.seats) {
    if (seat.ws && seat.ws.readyState === WebSocket.OPEN) {
      seat.ws.send(msg);
    }
  }
  for (const specWs of room.spectators.keys()) {
    if (specWs.readyState === WebSocket.OPEN) {
      specWs.send(msg);
    }
  }
}

function disconnectBannedUser(targetUid: string, reason?: string) {
  const banMessage = reason
    ? `Tu cuenta ha sido baneada: ${reason}`
    : 'Tu cuenta ha sido baneada por un administrador.';
  const payload = JSON.stringify({ type: 'account_banned', message: banMessage });

  const clubSet = clubSocketsByUid.get(targetUid);
  if (clubSet) {
    for (const s of clubSet) {
      try {
        if (s.readyState === WebSocket.OPEN) s.send(payload);
        s.close(4003, 'banned');
      } catch {
        // ignore
      }
    }
    clubSocketsByUid.delete(targetUid);
  }
  userLastActiveMs.delete(targetUid);

  const affectedBuckets: string[] = [];
  for (const [key, bucket] of matchmakingQueues.entries()) {
    const filtered = bucket.filter((e) => {
      if (e.uid === targetUid) {
        try {
          if (e.ws.readyState === WebSocket.OPEN) e.ws.send(payload);
          e.ws.close(4003, 'banned');
        } catch {
          // ignore
        }
        return false;
      }
      return true;
    });
    if (filtered.length !== bucket.length) {
      if (filtered.length === 0) matchmakingQueues.delete(key);
      else {
        matchmakingQueues.set(key, filtered);
        affectedBuckets.push(key);
      }
    }
  }
  for (const key of affectedBuckets) {
    broadcastMatchmakingStatus(key);
  }

  for (const [ws, binding] of socketRoomBindings.entries()) {
    if (binding.uid !== targetUid) continue;
    try {
      if (ws.readyState === WebSocket.OPEN) ws.send(payload);
      ws.close(4003, 'banned');
    } catch {
      // ignore
    }
  }
}

async function finalizeMatchPersistence(room: ServerRoom) {
  if (!room.match || room.match.phase !== 'match_end' || room.recordedMatch) return;
  room.recordedMatch = true;
  const match = room.match;
  const winnerSeat = match.winnerSeat ?? 0;
  const winner = match.players[winnerSeat];

  const isWinnerFn = (p: (typeof match.players)[number]) =>
    match.teamMode && match.winnerTeam !== null
      ? p.seat % 2 === match.winnerTeam
      : p.seat === winnerSeat;

  const winners = match.players.filter(isWinnerFn);
  const losers = match.players.filter((p) => !isWinnerFn(p));

  const nonWinnerAvgElo =
    losers.reduce((sum, p) => sum + p.elo, 0) / Math.max(1, losers.length);

  const playerRecords = match.players.map((p) => {
    const isWinner = isWinnerFn(p);
    const shareDivisor = Math.max(1, winners.length);
    const netPotShare = Math.round(match.potCoins / shareDivisor) - match.anteCoins + 80;
    const coinDelta = isWinner ? netPotShare : -match.anteCoins;
    const xpDelta = isWinner ? 140 : 45;
    const eloDelta =
      match.mode === 'ranked' || match.mode === 'tournament'
        ? computeEloDelta(p.elo, isWinner ? nonWinnerAvgElo : winner.elo, isWinner)
        : isWinner
          ? 8
          : 0;
    return {
      uid: p.uid,
      displayName: p.displayName,
      seat: p.seat,
      score: p.score,
      isWinner,
      isBot: p.isBot,
      coinDelta,
      xpDelta,
      eloDelta,
    };
  });

  const winnerRecord = playerRecords[winnerSeat];
  broadcastToRoom(room, {
    type: 'match_rewards',
    rewards: playerRecords.map((r) => ({
      uid: r.uid,
      coinDelta: r.coinDelta,
      xpDelta: r.xpDelta,
      eloDelta: r.eloDelta,
    })),
  });

  try {
    await recordMatchResult({
      roomCode: room.roomCode,
      mode: room.mode,
      teamMode: room.teamMode,
      winnerUid: winner.uid,
      winnerName: winner.displayName,
      potCoins: match.potCoins,
      eloDelta: winnerRecord?.eloDelta ?? 0,
      roundsPlayed: match.roundNumber,
      winReason: match.lastRoundSummary?.reason ?? 'domino',
      paseCorridoByUid: room.paseCorridoByUid,
      players: playerRecords,
    });
  } catch (err) {
    console.error('Failed to persist match result:', err);
  }
}

function scheduleBotTurnIfNeeded(room: ServerRoom) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = undefined;
  }
  const match = room.match;
  if (!match || match.phase !== 'playing') return;

  const activePlayer = match.players[match.currentTurnSeat];
  if (!activePlayer || !activePlayer.isBot) return;

  room.botTimer = setTimeout(async () => {
    try {
      if (!room.match || room.match.phase !== 'playing') return;
      if (room.match.currentTurnSeat !== activePlayer.seat) return;

      const decision = chooseBestBotMove(room.match, activePlayer.seat);
      let result;
      if (decision.action === 'play') {
        result = playTileMove(room.match, activePlayer.seat, decision.tileId, decision.side);
        if (!result.error && result.playedTile) {
          broadcastToRoom(room, {
            type: 'tile_played',
            seat: activePlayer.seat,
            tile: result.playedTile,
            capicua: result.state.lastRoundSummary?.capicua ?? false,
          });
        }
      } else if (decision.action === 'draw') {
        result = drawFromBoneyardMove(room.match, activePlayer.seat);
      } else {
        result = passTurnMove(room.match, activePlayer.seat);
        broadcastToRoom(room, { type: 'player_passed', seat: activePlayer.seat });
        if (!result.error && result.passBonusAwarded) {
          const bonusWinner = result.state.players[result.passBonusAwarded.seat];
          if (bonusWinner?.uid) {
            room.paseCorridoByUid[bonusWinner.uid] = (room.paseCorridoByUid[bonusWinner.uid] ?? 0) + 1;
          }
          broadcastToRoom(room, {
            type: 'pass_bonus',
            seat: result.passBonusAwarded.seat,
            points: result.passBonusAwarded.points,
            displayName: bonusWinner?.displayName || 'Jugador',
          });
        }
      }

      if (result && !result.error) {
        room.match = result.state;
        broadcastRoomState(room);
        if (room.match.phase === 'match_end') {
          await finalizeMatchPersistence(room);
        } else {
          scheduleBotTurnIfNeeded(room);
        }
      }
    } catch (err) {
      console.error('Bot turn timer error:', err);
    }
  }, room.ruleVariant === 'turbo' ? 520 : 850);
}

const RECONNECT_GRACE_MS = 30_000;
const EVENT_PRE_NOTIFY_WINDOW_MS = 5 * 60 * 1000;

function clearAllRoomTimers(room: ServerRoom) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = undefined;
  }
  if (room.emptyCleanupTimer) {
    clearTimeout(room.emptyCleanupTimer);
    room.emptyCleanupTimer = undefined;
  }
  if (room.reconnectTimers) {
    for (const timer of room.reconnectTimers.values()) {
      clearTimeout(timer);
    }
    room.reconnectTimers.clear();
  }
}

function clearSeatReconnectTimer(room: ServerRoom, uid: string) {
  const timer = room.reconnectTimers?.get(uid);
  if (timer) {
    clearTimeout(timer);
    room.reconnectTimers?.delete(uid);
  }
  const seat = room.seats.find((s) => s.uid === uid);
  if (seat) {
    seat.disconnectDeadlineMs = null;
    if (room.match?.players[seat.seat]) {
      room.match.players[seat.seat].connected = seat.connected;
    }
  }
}

function findActiveReconnectRoomForUid(uid: string): { room: ServerRoom; seat: RoomSeat } | null {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (room.forfeitClosed || !room.match || room.match.phase === 'match_end' || room.match.phase === 'waiting') {
      continue;
    }
    const seat = room.seats.find(
      (s) =>
        !s.isBot &&
        s.uid === uid &&
        !s.connected &&
        typeof s.disconnectDeadlineMs === 'number' &&
        s.disconnectDeadlineMs > now,
    );
    if (seat) {
      return { room, seat };
    }
  }
  return null;
}

function scheduleSeatReconnectTimer(room: ServerRoom, seat: RoomSeat) {
  if (
    seat.isBot ||
    room.forfeitClosed ||
    !room.match ||
    room.match.phase === 'match_end' ||
    room.match.phase === 'waiting'
  ) {
    return;
  }

  if (!room.reconnectTimers) {
    room.reconnectTimers = new Map();
  }
  const existing = room.reconnectTimers.get(seat.uid);
  if (existing) clearTimeout(existing);

  const deadlineMs = Date.now() + RECONNECT_GRACE_MS;
  seat.disconnectDeadlineMs = deadlineMs;
  if (room.match.players[seat.seat]) {
    room.match.players[seat.seat].connected = false;
  }

  broadcastToRoom(room, {
    type: 'player_disconnected',
    uid: seat.uid,
    displayName: seat.displayName,
    deadlineMs,
  });

  sendToClubUser(seat.uid, {
    type: 'active_room_reconnect',
    roomCode: room.roomCode,
    title: room.title,
    deadlineMs,
  });

  broadcastRoomState(room);

  const timer = setTimeout(async () => {
    try {
      room.reconnectTimers?.delete(seat.uid);
      const liveRoom = rooms.get(room.roomCode);
      if (!liveRoom || liveRoom !== room || liveRoom.forfeitClosed) return;
      const liveSeat = liveRoom.seats.find((s) => s.uid === seat.uid);
      if (!liveSeat || liveSeat.connected) return;
      if (!liveRoom.match || liveRoom.match.phase === 'match_end') return;

      liveRoom.match = resolveDisconnectForfeit(liveRoom.match, seat.uid);
      liveRoom.forfeitClosed = true;
      clearAllRoomTimers(liveRoom);

      await finalizeMatchPersistence(liveRoom);

      const winnerName = liveRoom.match.lastRoundSummary?.winnerName || 'Oponente';
      const forfeitPayload = {
        type: 'match_forfeited',
        roomCode: liveRoom.roomCode,
        lostUid: seat.uid,
        lostName: liveSeat.displayName,
        winnerName,
        reason: 'timeout_30s',
      };

      broadcastToRoom(liveRoom, forfeitPayload);
      sendToClubUser(seat.uid, forfeitPayload);
      sendToClubUser(seat.uid, { type: 'active_room_cleared', roomCode: liveRoom.roomCode });
      broadcastRoomState(liveRoom);
      broadcastToClubAll({ type: 'rooms_updated' });

      setTimeout(() => {
        const target = rooms.get(liveRoom.roomCode);
        if (target === liveRoom) {
          clearAllRoomTimers(liveRoom);
          rooms.delete(liveRoom.roomCode);
          broadcastToClubAll({ type: 'rooms_updated' });
        }
      }, 4500);
    } catch (err) {
      console.error('Reconnect timeout forfeit error:', err);
    }
  }, RECONNECT_GRACE_MS);

  room.reconnectTimers.set(seat.uid, timer);
}

function startRealMatch(room: ServerRoom) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = undefined;
  }
  if (room.emptyCleanupTimer) {
    clearTimeout(room.emptyCleanupTimer);
    room.emptyCleanupTimer = undefined;
  }
  room.forfeitClosed = false;
  room.seats = room.seats.map((s, idx) => ({ ...s, seat: idx, disconnectDeadlineMs: null }));
  room.recordedMatch = false;
  room.paseCorridoByUid = {};
  room.match = createMatchState({
    roomCode: room.roomCode,
    mode: room.mode,
    ruleVariant: room.ruleVariant,
    playerCount: room.playerCount,
    teamMode: room.teamMode,
    targetScore: room.targetScore,
    anteCoins: room.anteCoins,
    players: room.seats.map(({ ws: _ws, disconnectDeadlineMs: _d, ...rest }) => rest),
  });
  broadcastRoomState(room);
  broadcastToClubAll({ type: 'rooms_updated' });
}

function startMatchWithBots(room: ServerRoom) {
  if (room.mode === 'tournament') {
    return;
  }
  const filledSeats: RoomSeat[] = [...room.seats];
  let botIdx = 0;
  while (filledSeats.length < room.playerCount) {
    const profile = BOT_PROFILES[botIdx % BOT_PROFILES.length];
    filledSeats.push({
      seat: filledSeats.length,
      uid: `bot_${room.roomCode}_${filledSeats.length}`,
      displayName: profile.name,
      avatarUrl: '',
      isBot: true,
      connected: true,
      elo: profile.elo,
      rankTier: profile.tier,
      level: profile.level,
      activeSkin: profile.skin,
    });
    botIdx++;
  }
  room.forfeitClosed = false;
  room.seats = filledSeats.map((s, idx) => ({ ...s, seat: idx, disconnectDeadlineMs: null }));
  room.recordedMatch = false;
  room.paseCorridoByUid = {};
  room.match = createMatchState({
    roomCode: room.roomCode,
    mode: room.mode,
    ruleVariant: room.ruleVariant,
    playerCount: room.playerCount,
    teamMode: room.teamMode,
    targetScore: room.targetScore,
    anteCoins: room.anteCoins,
    players: room.seats.map(({ ws: _ws, disconnectDeadlineMs: _d, ...rest }) => rest),
  });
  broadcastRoomState(room);
  broadcastToClubAll({ type: 'rooms_updated' });
  scheduleBotTurnIfNeeded(room);
}

// ============================================================================
// Express App & Routes
// ============================================================================

async function startServer() {
  try {
    await ensureDatabaseSchema();
  } catch (err) {
    console.error('Database schema check warning:', err);
  }
  try {
    await ensureInitialAdminUser();
  } catch (err) {
    console.error('Initial admin seed warning:', err);
  }

  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const username = String(req.body?.username || '');
      const password = String(req.body?.password || '');
      const displayName =
        typeof req.body?.displayName === 'string' ? req.body.displayName : undefined;
      const user = await registerUserWithPassword({ username, password, displayName });
      const token = signUserSessionToken(user.uid, user.username || '', user.role || 'user');
      res.status(201).json({ token, user });
    } catch (error: any) {
      const msg = String(error?.message || 'No se pudo registrar la cuenta');
      const status = msg.includes('ya existe') ? 409 : 400;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const username = String(req.body?.username || '');
      const password = String(req.body?.password || '');
      const user = await authenticateUserWithPassword({ username, password });
      const token = signUserSessionToken(user.uid, user.username || '', user.role || 'user');
      res.json({ token, user });
    } catch (error: any) {
      res.status(401).json({ error: error?.message || 'Usuario o contraseña incorrectos.' });
    }
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const u = req.user!;
      const existing = await getUserByUid(u.uid);
      if (existing) {
        return res.json({ user: existing });
      }
      const created = await getOrCreateUser(
        u.uid,
        u.email || `${u.uid}@domino.club`,
        u.name || 'Jugador',
        u.picture || '',
      );
      res.json({ user: created });
    } catch (error: any) {
      res.status(500).json({ error: error?.message || 'Error al validar sesión' });
    }
  });

  app.get('/api/players/:uid', async (req, res) => {
    try {
      const uid = String(req.params.uid || '').trim();
      if (!uid) return res.status(400).json({ error: 'Jugador inválido' });
      const player = await getPublicPlayerProfile(uid);
      if (!player) {
        return res.status(404).json({ error: 'Perfil no encontrado' });
      }
      res.json({ player });
    } catch (error: any) {
      res.status(500).json({ error: error?.message || 'Error al consultar perfil' });
    }
  });

  app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const u = req.user!;
      const profile = await getOrCreateUser(
        u.uid,
        u.email || `${u.uid}@domino.club`,
        u.name || req.body?.displayName,
        u.picture || '',
      );
      res.json({ user: profile });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error al sincronizar usuario' });
    }
  });

  app.get('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const u = req.user!;
      const profile = await getOrCreateUser(
        u.uid,
        u.email || `${u.uid}@domino.club`,
        u.name,
        u.picture,
      );
      const recentMatches = await getRecentMatchesForUser(u.uid, 10);
      res.json({ user: profile, recentMatches });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error al obtener perfil' });
    }
  });

  app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const updated = await updateUserProfile(req.user!.uid, {
        displayName: req.body?.displayName,
        avatarUrl: req.body?.avatarUrl,
        activeSkin: req.body?.activeSkin,
        activeTableTheme: req.body?.activeTableTheme,
      });
      if (!updated) return res.status(404).json({ error: 'Usuario no encontrado' });
      res.json({ user: updated });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error al actualizar perfil' });
    }
  });

  app.post('/api/profile/daily', requireAuth, async (req: AuthRequest, res) => {
    try {
      const result = await claimDailyCoins(req.user!.uid);
      if (!result) return res.status(404).json({ error: 'Usuario no encontrado' });
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error al reclamar recompensa' });
    }
  });

  app.post('/api/shop/buy', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { kind, itemId } = req.body as { kind: 'skin' | 'theme'; itemId: string };
      const catalogItem =
        kind === 'skin'
          ? DOMINO_SKINS.find((s) => s.id === itemId)
          : TABLE_THEMES.find((t) => t.id === itemId);

      if (!catalogItem) {
        return res.status(400).json({ error: 'Artículo no válido' });
      }
      const result = await purchaseCosmetic(req.user!.uid, kind, itemId, catalogItem.cost);
      res.json(result);
    } catch (error: any) {
      const status = error.message === 'Monedas insuficientes' ? 400 : 500;
      res.status(status).json({ error: error.message || 'Error al comprar artículo' });
    }
  });

  app.get('/api/leaderboard', async (req, res) => {
    try {
      const sortRaw = String(req.query.sort || 'wins');
      const sortBy = sortRaw === 'coins' ? 'coins' : sortRaw === 'elo' ? 'elo' : 'wins';
      const leaders = await getLeaderboard(30, sortBy);
      res.json({ leaders });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error al cargar clasificación' });
    }
  });

  // Bienvenida 7-day rewards
  app.get('/api/rewards/welcome', requireAuth, async (req: AuthRequest, res) => {
    try {
      markUserActive(req.user!.uid);
      const status = await getWelcomeRewardStatus(req.user!.uid);
      if (!status) return res.status(404).json({ error: 'Usuario no encontrado' });
      res.json(status);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error cargando recompensas de bienvenida' });
    }
  });

  app.post('/api/rewards/welcome/claim', requireAuth, async (req: AuthRequest, res) => {
    try {
      markUserActive(req.user!.uid);
      const result = await claimWelcomeReward(req.user!.uid);
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'No se pudo reclamar recompensa' });
    }
  });

  // Misiones diarias y semanales
  app.get('/api/missions', requireAuth, async (req: AuthRequest, res) => {
    try {
      markUserActive(req.user!.uid);
      const data = await getUserMissions(req.user!.uid);
      if (!data) return res.status(404).json({ error: 'Usuario no encontrado' });
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error cargando misiones' });
    }
  });

  app.post('/api/missions/claim', requireAuth, async (req: AuthRequest, res) => {
    try {
      const missionId = String(req.body?.missionId || '').trim();
      if (!missionId) return res.status(400).json({ error: 'Misión inválida' });
      const result = await claimMissionReward(req.user!.uid, missionId);
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'No se pudo reclamar la misión' });
    }
  });

  // Centro Social: Presencia, Búsqueda, Amigos e Invitaciones
  app.post('/api/social/ping', requireAuth, (req: AuthRequest, res) => {
    markUserActive(req.user!.uid);
    const onlineUids = getOnlineUserUids();
    res.json({ onlineCount: onlineUids.size });
  });

  app.get('/api/social/players', requireAuth, async (req: AuthRequest, res) => {
    try {
      markUserActive(req.user!.uid);
      const onlineUids = getOnlineUserUids();
      const query = String(req.query.q || '');
      const onlineOnly = req.query.onlineOnly === '1' || req.query.onlineOnly === 'true';
      const sortRaw = String(req.query.sort || 'recent');
      const sort = sortRaw === 'famous' ? 'famous' : sortRaw === 'elo' ? 'elo' : 'recent';
      const players = await searchSocialPlayers({
        viewerUid: req.user!.uid,
        query,
        onlineUids,
        onlineOnly,
        sort,
        limit: 36,
      });
      res.json({ players, onlineCount: onlineUids.size });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error buscando jugadores' });
    }
  });

  app.get('/api/social/friends', requireAuth, async (req: AuthRequest, res) => {
    try {
      markUserActive(req.user!.uid);
      const onlineUids = getOnlineUserUids();
      const data = await listUserFriendships(req.user!.uid, onlineUids);
      res.json({ ...data, onlineCount: onlineUids.size });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error cargando amigos' });
    }
  });

  app.post('/api/social/friends/request', requireAuth, async (req: AuthRequest, res) => {
    try {
      const targetUid = String(req.body?.targetUid || '').trim();
      const result = await sendFriendRequest(req.user!.uid, targetUid);
      const me = await getPublicPlayerProfile(req.user!.uid);
      sendToClubUser(targetUid, {
        type: 'friend_event',
        action: result.status === 'friends' ? 'accepted' : 'request',
        fromUser: me,
      });
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'No se pudo enviar solicitud' });
    }
  });

  app.post('/api/social/friends/respond', requireAuth, async (req: AuthRequest, res) => {
    try {
      const requesterUid = String(req.body?.requesterUid || '').trim();
      const action = req.body?.action === 'decline' ? 'decline' : 'accept';
      const result = await respondFriendRequest(req.user!.uid, requesterUid, action);
      const me = await getPublicPlayerProfile(req.user!.uid);
      if (action === 'accept') {
        sendToClubUser(requesterUid, {
          type: 'friend_event',
          action: 'accepted',
          fromUser: me,
        });
      }
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'No se pudo responder solicitud' });
    }
  });

  app.delete('/api/social/friends/:targetUid', requireAuth, async (req: AuthRequest, res) => {
    try {
      const targetUid = String(req.params.targetUid || '').trim();
      await removeFriendship(req.user!.uid, targetUid);
      res.json({ ok: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'No se pudo eliminar amigo' });
    }
  });

  app.post('/api/social/invite-room', requireAuth, async (req: AuthRequest, res) => {
    try {
      const targetUid = String(req.body?.targetUid || '').trim();
      const roomCode = String(req.body?.roomCode || '').trim().toUpperCase();
      if (!targetUid || !roomCode) {
        return res.status(400).json({ error: 'Sala o jugador inválido' });
      }
      const me = await getPublicPlayerProfile(req.user!.uid);
      sendToClubUser(targetUid, {
        type: 'room_invite',
        roomCode,
        fromUser: me,
      });
      res.json({ ok: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'No se pudo enviar invitación' });
    }
  });

  // Chat Global & Privado
  app.get('/api/chat/global', requireAuth, async (req: AuthRequest, res) => {
    try {
      markUserActive(req.user!.uid);
      const messages = await listGlobalChatMessages(50);
      res.json({ messages });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error cargando chat global' });
    }
  });

  app.post('/api/chat/global', requireAuth, async (req: AuthRequest, res) => {
    try {
      const me = await getUserByUid(req.user!.uid);
      if (!me) return res.status(404).json({ error: 'Usuario no encontrado' });
      markUserActive(me.uid);
      const message = await insertGlobalChatMessage({
        senderUid: me.uid,
        senderName: me.displayName,
        senderAvatar: me.avatarUrl,
        senderLevel: me.level,
        text: String(req.body?.text || ''),
      });
      broadcastToClubAll({ type: 'chat_global_message', message });
      res.status(201).json({ message });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'No se pudo enviar el mensaje' });
    }
  });

  app.get('/api/chat/conversations', requireAuth, async (req: AuthRequest, res) => {
    try {
      markUserActive(req.user!.uid);
      const onlineUids = getOnlineUserUids();
      const conversations = await listPrivateConversations(req.user!.uid, onlineUids);
      res.json({ conversations });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error cargando conversaciones' });
    }
  });

  app.get('/api/chat/private/:peerUid', requireAuth, async (req: AuthRequest, res) => {
    try {
      const peerUid = String(req.params.peerUid || '').trim();
      if (!peerUid) return res.status(400).json({ error: 'Destinatario inválido' });
      const [messages, peer] = await Promise.all([
        listPrivateChatMessages(req.user!.uid, peerUid, 60),
        getPublicPlayerProfile(peerUid),
      ]);
      if (!peer) return res.status(404).json({ error: 'Jugador no encontrado' });
      res.json({ messages, peer });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error cargando chat privado' });
    }
  });

  app.post('/api/chat/private/:peerUid', requireAuth, async (req: AuthRequest, res) => {
    try {
      const peerUid = String(req.params.peerUid || '').trim();
      const me = await getUserByUid(req.user!.uid);
      if (!me) return res.status(404).json({ error: 'Usuario no encontrado' });
      markUserActive(me.uid);
      const message = await insertPrivateChatMessage({
        senderUid: me.uid,
        senderName: me.displayName,
        senderAvatar: me.avatarUrl,
        senderLevel: me.level,
        recipientUid: peerUid,
        text: String(req.body?.text || ''),
      });
      sendToClubUser(peerUid, { type: 'chat_private_message', message });
      sendToClubUser(me.uid, { type: 'chat_private_message', message });
      res.status(201).json({ message });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'No se pudo enviar el mensaje privado' });
    }
  });

  app.get('/api/tournaments', async (_req, res) => {
    try {
      const list = await listTournaments();
      res.json({ tournaments: list });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error al cargar torneos' });
    }
  });

  app.post('/api/tournaments/:id/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const tournamentId = Number(req.params.id);
      if (!Number.isFinite(tournamentId)) {
        return res.status(400).json({ error: 'ID de torneo inválido' });
      }
      const dbUser = await getUserByUid(req.user!.uid);
      const result = await joinTournament(
        tournamentId,
        req.user!.uid,
        dbUser?.displayName || req.user!.name || 'Jugador',
      );
      const updatedUser = await getUserByUid(req.user!.uid);
      broadcastToClubAll({ type: 'tournaments_updated' });
      res.json({ ...result, user: updatedUser });
    } catch (error: any) {
      const status =
        error.message?.includes('Monedas insuficientes') || error.message?.includes('Inicia sesión')
          ? 400
          : 500;
      res.status(status).json({ error: error.message || 'Error al inscribirse al torneo' });
    }
  });

  app.post('/api/tournaments/:id/respond', requireAuth, async (req: AuthRequest, res) => {
    try {
      const tournamentId = Number(req.params.id);
      if (!Number.isFinite(tournamentId)) {
        return res.status(400).json({ error: 'ID de evento inválido' });
      }
      const action = req.body?.action === 'reject' ? 'reject' : 'accept';
      const result = await respondTournamentInvite(tournamentId, req.user!.uid, action);
      broadcastToClubAll({ type: 'tournaments_updated' });
      res.json({ ok: true, ...result });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Error al responder invitación al evento' });
    }
  });

  app.get('/api/rooms', optionalAuth, (_req, res) => {
    const activeRooms = Array.from(rooms.values())
      .filter((r) => r.visibility === 'public' && (!r.match || r.match.phase === 'waiting'))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => ({
        roomCode: r.roomCode,
        title: r.title,
        hostName: r.hostName,
        mode: r.mode,
        ruleVariant: r.ruleVariant,
        visibility: r.visibility,
        playerCount: r.playerCount,
        teamMode: r.teamMode,
        currentPlayers: r.seats.length,
        anteCoins: r.anteCoins,
        targetScore: r.targetScore,
      }));
    res.json({ rooms: activeRooms });
  });

  app.get('/api/rooms/:code', optionalAuth, (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const r = rooms.get(code);
    if (!r) {
      return res.status(404).json({ error: 'Sala no encontrada o expirada.' });
    }
    res.json({
      room: {
        roomCode: r.roomCode,
        title: r.title,
        hostName: r.hostName,
        mode: r.mode,
        ruleVariant: r.ruleVariant,
        visibility: r.visibility,
        playerCount: r.playerCount,
        teamMode: r.teamMode,
        currentPlayers: r.seats.length,
        anteCoins: r.anteCoins,
        targetScore: r.targetScore,
        started: Boolean(r.match && r.match.phase !== 'waiting'),
      },
    });
  });

  app.get('/api/matchmaking/stats', (_req, res) => {
    let casualQueued = 0;
    let rankedQueued = 0;
    const buckets: Array<{ key: string; mode: string; count: number; needed: number }> = [];
    for (const [key, entries] of matchmakingQueues.entries()) {
      const live = entries.filter((e) => e.ws.readyState === WebSocket.OPEN);
      if (live.length === 0) continue;
      if (live[0].mode === 'ranked') rankedQueued += live.length;
      else casualQueued += live.length;
      buckets.push({ key, mode: live[0].mode, count: live.length, needed: live[0].playerCount });
    }
    res.json({ casualQueued, rankedQueued, buckets });
  });

  // Admin Auth & Management Endpoints
  app.get('/api/admin/status', async (req, res) => {
    try {
      const envCode = (process.env.ADMIN_PASSCODE || '').trim();
      const storedHash = await getAppSetting(ADMIN_PASSCODE_SETTING_KEY);
      const adminIdentity = await resolveAdminIdentity(req);
      res.json({
        configured: Boolean(envCode || storedHash),
        isAdmin: Boolean(adminIdentity),
        adminEmail: PRIMARY_ADMIN_EMAIL,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error consultando estado admin' });
    }
  });

  app.post('/api/admin/bootstrap', async (req, res) => {
    try {
      const envCode = (process.env.ADMIN_PASSCODE || '').trim();
      const storedHash = await getAppSetting(ADMIN_PASSCODE_SETTING_KEY);
      if (envCode || storedHash) {
        return res.status(409).json({ error: 'La clave de administrador ya fue configurada.' });
      }
      const passcode = String(req.body?.passcode || '');
      if (passcode.length < 6) {
        return res.status(400).json({ error: 'La clave debe tener al menos 6 caracteres.' });
      }
      await setAppSetting(ADMIN_PASSCODE_SETTING_KEY, hashPasscode(passcode));
      const adminProfile = await ensureInitialAdminUser();
      const adminToken = signAdminSessionToken(
        adminProfile?.uid || 'admin_imperial',
        adminProfile?.email || PRIMARY_ADMIN_EMAIL,
      );
      res.json({ adminToken, adminProfile });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'No se pudo configurar el administrador.' });
    }
  });

  app.post('/api/admin/login', async (req, res) => {
    try {
      const passcode = String(req.body?.passcode || '');
      const envCode = (process.env.ADMIN_PASSCODE || '').trim();
      const storedHash = await getAppSetting(ADMIN_PASSCODE_SETTING_KEY);

      let valid = false;
      if (envCode) {
        valid = timingSafeComparePlain(passcode, envCode);
      } else if (storedHash) {
        valid = verifyPasscodeHash(passcode, storedHash);
      } else {
        return res.status(400).json({ error: 'Configura la clave inicial de administrador primero.' });
      }

      if (!valid) {
        return res.status(401).json({ error: 'Clave de administrador incorrecta.' });
      }

      const adminProfile = await ensureInitialAdminUser();
      const adminToken = signAdminSessionToken(
        adminProfile?.uid || 'admin_imperial',
        adminProfile?.email || PRIMARY_ADMIN_EMAIL,
      );
      res.json({ adminToken, adminProfile });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error iniciando sesión admin.' });
    }
  });

  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    try {
      const overview = await getAdminOverview();
      const activeRooms = Array.from(rooms.values()).map((r) => ({
        roomCode: r.roomCode,
        title: r.title,
        mode: r.mode,
        visibility: r.visibility,
        playerCount: r.playerCount,
        teamMode: r.teamMode,
        anteCoins: r.anteCoins,
        hostName: r.hostName,
        connectedPlayers: r.seats.filter((s) => !s.isBot && s.connected).length,
        spectatorCount: r.spectators.size,
        phase: r.match?.phase || 'waiting',
        targetScore: r.targetScore,
      }));
      res.json({ ...overview, activeRooms });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error cargando panel admin' });
    }
  });

  app.patch('/api/admin/users/:uid', requireAdmin, async (req, res) => {
    try {
      const targetUid = String(req.params.uid || '').trim();
      const adminUser = (req as AuthRequest & { adminUser?: { uid: string; email: string } }).adminUser;
      if (req.body?.isBanned === true && adminUser && targetUid === adminUser.uid) {
        return res.status(400).json({ error: 'No puedes banear tu propia cuenta de administrador.' });
      }
      const updated = await adminUpdateUser(targetUid, {
        coins: req.body?.coins !== undefined ? Number(req.body.coins) : undefined,
        elo: req.body?.elo !== undefined ? Number(req.body.elo) : undefined,
        role: req.body?.role === 'admin' ? 'admin' : req.body?.role === 'user' ? 'user' : undefined,
        isBanned: typeof req.body?.isBanned === 'boolean' ? req.body.isBanned : undefined,
        banReason: typeof req.body?.banReason === 'string' ? req.body.banReason : undefined,
      });
      if (!updated) return res.status(404).json({ error: 'Usuario no encontrado' });
      if (updated.isBanned) {
        disconnectBannedUser(targetUid, updated.banReason);
      }
      res.json({ user: updated });
    } catch (error: any) {
      const status = error?.message?.includes('administrador principal') ? 400 : 500;
      res.status(status).json({ error: error.message || 'Error actualizando usuario' });
    }
  });

  app.post('/api/admin/tournaments', requireAdmin, async (req, res) => {
    try {
      const created = await adminCreateTournament({
        name: String(req.body?.name || 'Evento Imperial'),
        tier: String(req.body?.tier || 'Oro'),
        entryFee: Number(req.body?.entryFee ?? 200),
        prizePool: Number(req.body?.prizePool ?? 2000),
        maxPlayers: req.body?.maxPlayers !== undefined ? Number(req.body.maxPlayers) : 8,
        startsAt: req.body?.startsAt ? String(req.body.startsAt) : undefined,
      });
      broadcastToClubAll({ type: 'tournaments_updated' });
      res.json({ tournament: created });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error creando evento' });
    }
  });

  app.delete('/api/admin/tournaments/:id', requireAdmin, async (req, res) => {
    try {
      const tournamentId = Number(req.params.id);
      if (!Number.isFinite(tournamentId) || tournamentId <= 0) {
        return res.status(400).json({ error: 'ID de evento inválido' });
      }
      const deleted = await adminDeleteTournament(tournamentId);
      if (!deleted) {
        return res.status(404).json({ error: 'Evento no encontrado' });
      }
      broadcastToClubAll({ type: 'tournaments_updated' });
      res.json({ ok: true, id: tournamentId });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error eliminando evento' });
    }
  });

  app.delete('/api/admin/rooms/:roomCode', requireAdmin, (req, res) => {
    const code = String(req.params.roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return res.status(404).json({ error: 'Sala no encontrada' });
    clearAllRoomTimers(room);
    broadcastToRoom(room, { type: 'error', message: 'La sala fue cerrada por un administrador.' });
    rooms.delete(code);
    broadcastToClubAll({ type: 'rooms_updated' });
    res.json({ ok: true });
  });

  // Noticias del Club (lectura para jugadores y publicación en vivo por Admin)
  app.get('/api/news', async (_req, res) => {
    try {
      const news = await listClubNews(25);
      res.json({ news });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error al cargar noticias del club' });
    }
  });

  app.post('/api/admin/news', requireAdmin, async (req, res) => {
    try {
      const adminUser = (req as AuthRequest & { adminUser?: { uid: string; email: string } }).adminUser;
      const dbAdmin = adminUser ? await getUserByUid(adminUser.uid) : null;
      const authorName = dbAdmin?.displayName || 'Admin Imperial';
      const created = await createClubNews({
        title: String(req.body?.title || ''),
        body: String(req.body?.body || ''),
        authorUid: adminUser?.uid || 'admin_imperial',
        authorName,
      });
      broadcastToClubAll({ type: 'club_news', news: created });
      res.status(201).json({ news: created });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'No se pudo publicar la noticia' });
    }
  });

  app.delete('/api/admin/news/:id', requireAdmin, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id) || id <= 0) {
        return res.status(400).json({ error: 'ID de noticia inválido' });
      }
      const deleted = await deleteClubNews(id);
      if (!deleted) {
        return res.status(404).json({ error: 'Noticia no encontrada' });
      }
      broadcastToClubAll({ type: 'club_news_deleted', id });
      res.json({ ok: true, id });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Error al eliminar la noticia' });
    }
  });

  // Club Studio: Image creation & editing (Nano Banana 2.1 / Gemini 3 Pro Image with 1K/2K/4K)
  app.post('/api/ai/avatar', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(400).json({
          error: 'Se requiere una clave de API configurada en Settings > Secrets para generar avatares.',
        });
      }
      const { prompt, modelChoice, imageSize, base64Image, mimeType } = req.body as {
        prompt?: string;
        modelChoice?: 'nano-banana-2.1' | 'pro-image';
        imageSize?: '1K' | '2K' | '4K';
        base64Image?: string;
        mimeType?: string;
      };

      const cleanPrompt = (prompt || 'Luxury portrait avatar of a grandmaster domino player in a mahogany club, warm rim lighting').slice(0, 500);
      const model =
        modelChoice === 'pro-image' ? 'gemini-3-pro-image-preview' : 'gemini-nano-banana-2.1';
      const chosenSize = imageSize === '2K' || imageSize === '4K' ? imageSize : '1K';

      const parts: Array<Record<string, unknown>> = [];
      if (base64Image) {
        parts.push({
          inlineData: {
            data: base64Image.replace(/^data:[^;]+;base64,/, ''),
            mimeType: mimeType || 'image/png',
          },
        });
      }
      parts.push({ text: cleanPrompt });

      const response = await getAiClient().models.generateContent({
        model,
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio: '1:1',
            imageSize: chosenSize,
          },
        },
      });

      let imageUrl = '';
      let note = '';
      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const outMime = part.inlineData.mimeType ?? 'image/png';
          imageUrl = `data:${outMime};base64,${part.inlineData.data}`;
        } else if (part.text) {
          note += part.text;
        }
      }

      if (!imageUrl) {
        return res.status(502).json({ error: 'No se generó ninguna imagen.' });
      }
      res.json({ imageUrl, note, model, imageSize: chosenSize });
    } catch (error: any) {
      const msg = String(error?.message || error);
      if (msg.includes('PERMISSION_DENIED') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('403') || msg.includes('429')) {
        return res.status(402).json({
          error: 'Este generador de imágenes requiere una clave de API con facturación activa en Settings > Secrets.',
        });
      }
      res.status(500).json({ error: 'Error generando la imagen: ' + msg });
    }
  });

  // HTTP + WebSocket Server
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('error', (err) => {
    console.error('WebSocketServer error:', err);
  });

  wss.on('connection', (ws) => {
    let clubUid: string | null = null;
    ws.on('error', (err) => {
      console.error('WebSocket client error:', err);
    });

    async function resolveWsIdentity(msg: any) {
      let uid = String(msg.player?.uid || `guest_${Math.random().toString(36).slice(2, 8)}`);
      let displayName = String(msg.player?.displayName || 'Invitado').slice(0, 24);
      let avatarUrl = String(msg.player?.avatarUrl || '');
      let elo = Number(msg.player?.elo || 1000);
      let rankTier = String(msg.player?.rankTier || 'Bronce');
      let level = Number(msg.player?.level || 1);
      let activeSkin = String(msg.player?.activeSkin || 'ivory_classic');
      let userCoins: number | null = null;
      let isBanned = false;
      let banReason = '';

      if (msg.idToken) {
        const rawToken = String(msg.idToken).trim();
        if (rawToken.startsWith('usr.')) {
          const session = verifyUserSessionToken(rawToken);
          if (session) {
            uid = session.uid;
            const dbUser = await getUserByUid(uid);
            if (dbUser) {
              displayName = dbUser.displayName;
              avatarUrl = dbUser.avatarUrl;
              elo = dbUser.elo;
              rankTier = dbUser.rankTier;
              level = dbUser.level;
              activeSkin = dbUser.activeSkin;
              userCoins = dbUser.coins;
              isBanned = Boolean(dbUser.isBanned);
              banReason = dbUser.banReason || '';
            }
          }
        } else {
          try {
            const decoded = await adminAuth.verifyIdToken(rawToken);
            uid = decoded.uid;
            const dbUser = await getUserByUid(uid);
            if (dbUser) {
              displayName = dbUser.displayName;
              avatarUrl = dbUser.avatarUrl;
              elo = dbUser.elo;
              rankTier = dbUser.rankTier;
              level = dbUser.level;
              activeSkin = dbUser.activeSkin;
              userCoins = dbUser.coins;
              isBanned = Boolean(dbUser.isBanned);
              banReason = dbUser.banReason || '';
            }
          } catch {
            // Keep client identity fallback if token check fails
          }
        }
      }
      return {
        uid,
        displayName,
        avatarUrl,
        elo,
        rankTier,
        level,
        activeSkin,
        userCoins,
        isBanned,
        banReason,
      };
    }

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        if (msg.type === 'club_connect') {
          const rawToken = String(msg.idToken || '').trim();
          let verifiedUid: string | null = null;
          if (rawToken.startsWith('usr.')) {
            const session = verifyUserSessionToken(rawToken);
            if (session) verifiedUid = session.uid;
          } else if (rawToken) {
            try {
              const decoded = await adminAuth.verifyIdToken(rawToken);
              verifiedUid = decoded.uid;
            } catch {
              verifiedUid = null;
            }
          }
          if (!verifiedUid) return;

          const dbUser = await getUserByUid(verifiedUid);
          if (dbUser?.isBanned) {
            ws.send(
              JSON.stringify({
                type: 'account_banned',
                message: dbUser.banReason
                  ? `Tu cuenta ha sido baneada: ${dbUser.banReason}`
                  : 'Tu cuenta ha sido baneada por un administrador.',
              }),
            );
            ws.close(4003, 'banned');
            return;
          }

          clubUid = verifiedUid;
          markUserActive(verifiedUid);
          if (!clubSocketsByUid.has(verifiedUid)) {
            clubSocketsByUid.set(verifiedUid, new Set());
          }
          clubSocketsByUid.get(verifiedUid)!.add(ws);
          ws.send(
            JSON.stringify({
              type: 'club_presence',
              onlineCount: getOnlineUserUids().size,
            }),
          );

          // Notify if user has an active disconnected match within the 30s reconnect window
          const activeReconnect = findActiveReconnectRoomForUid(verifiedUid);
          if (activeReconnect) {
            ws.send(
              JSON.stringify({
                type: 'active_room_reconnect',
                roomCode: activeReconnect.room.roomCode,
                title: activeReconnect.room.title,
                deadlineMs: activeReconnect.seat.disconnectDeadlineMs,
              }),
            );
          }

          // Check if any enrolled scheduled tournament event is starting soon
          try {
            const nowMs = Date.now();
            const allTournaments = await listTournaments();
            for (const t of allTournaments) {
              if (!t.startsAt || (t.status !== 'open' && t.status !== 'starting' && t.status !== 'active')) {
                continue;
              }
              const startsAtMs = new Date(t.startsAt).getTime();
              const diff = startsAtMs - nowMs;
              const isEnrolledWaiting = t.entries.some(
                (e: any) => e.userUid === verifiedUid && e.status === 'enrolled',
              );
              if (isEnrolledWaiting && diff <= EVENT_PRE_NOTIFY_WINDOW_MS && diff > -15 * 60 * 1000) {
                ws.send(
                  JSON.stringify({
                    type: 'event_starting_soon',
                    event: {
                      id: t.id,
                      code: t.code,
                      name: t.name,
                      tier: t.tier,
                      entryFee: t.entryFee,
                      prizePool: t.prizePool,
                      maxPlayers: t.maxPlayers,
                      startsAt: t.startsAt,
                    },
                  }),
                );
              }
            }
          } catch {
            // ignore transient DB check on club_connect
          }
          return;
        }

        if (msg.type === 'club_ping' && clubUid) {
          markUserActive(clubUid);
          ws.send(
            JSON.stringify({
              type: 'club_presence',
              onlineCount: getOnlineUserUids().size,
            }),
          );
          return;
        }

        // ===================================================================
        // ADMIN LIVE SPECTATING (READ-ONLY TABLE VIEW)
        // ===================================================================
        if (msg.type === 'spectate_room') {
          const admin =
            (await resolveAdminToken(String(msg.adminToken || '').trim())) ||
            (await resolveAdminToken(String(msg.idToken || '').trim()));
          if (!admin) {
            ws.send(
              JSON.stringify({
                type: 'error',
                message: 'Solo los administradores pueden espectar mesas.',
              }),
            );
            return;
          }
          const code = String(msg.roomCode || '').trim().toUpperCase();
          const room = rooms.get(code);
          if (!room) {
            ws.send(
              JSON.stringify({
                type: 'error',
                message: 'La sala ya no está activa.',
              }),
            );
            return;
          }

          const prevBinding = socketRoomBindings.get(ws);
          if (prevBinding?.isSpectator) {
            rooms.get(prevBinding.roomCode)?.spectators.delete(ws);
          }

          room.spectators.set(ws, { uid: admin.uid, displayName: 'Admin Espectador' });
          socketRoomBindings.set(ws, { roomCode: room.roomCode, uid: admin.uid, isSpectator: true });

          ws.send(
            JSON.stringify({
              type: 'room_state',
              room: {
                ...buildRoomBasePayload(room),
                isSpectator: true,
                match: room.match ? sanitizeMatchForPlayer(room.match, '__spectator__') : null,
              },
            }),
          );
          return;
        }

        // ===================================================================
        // REAL-PLAYER-ONLY MATCHMAKING QUEUE (STRICT CASUAL vs RANKED)
        // ===================================================================
        if (msg.type === 'join_matchmaking') {
          const identity = await resolveWsIdentity(msg);
          if (identity.isBanned) {
            ws.send(
              JSON.stringify({
                type: 'account_banned',
                message: identity.banReason
                  ? `Tu cuenta ha sido baneada: ${identity.banReason}`
                  : 'Tu cuenta ha sido baneada por un administrador.',
              }),
            );
            ws.close(4003, 'banned');
            return;
          }
          removeSocketFromMatchmaking(ws, identity.uid);

          const mode: 'casual' | 'ranked' = msg.mode === 'ranked' ? 'ranked' : 'casual';
          const ruleVariant: RuleVariant = ['classic', 'turbo', 'capicua_x2', 'pase_doble'].includes(
            msg.ruleVariant,
          )
            ? msg.ruleVariant
            : 'classic';
          const playerCount: 2 | 3 | 4 = msg.playerCount === 2 ? 2 : msg.playerCount === 3 ? 3 : 4;
          const teamMode = Boolean(msg.teamMode && playerCount === 4);
          const rawTarget = Number(msg.targetScore);
          const targetScore = [50, 100, 200, 500].includes(rawTarget) ? rawTarget : 100;
          const rawAnte = Number(msg.anteCoins);
          const anteCoins = Number.isFinite(rawAnte)
            ? Math.max(0, Math.min(25000, Math.round(rawAnte)))
            : 500;

          if (identity.userCoins !== null && anteCoins > 0 && identity.userCoins < anteCoins) {
            ws.send(
              JSON.stringify({
                type: 'error',
                message: `Necesitas al menos ${anteCoins.toLocaleString('es-ES')} monedas para buscar en esta mesa.`,
              }),
            );
            return;
          }

          const bucketKey = getMatchmakingBucketKey({
            mode,
            ruleVariant,
            playerCount,
            teamMode,
            targetScore,
            anteCoins,
          });
          const bucket = (matchmakingQueues.get(bucketKey) || []).filter(
            (e) => e.ws.readyState === WebSocket.OPEN && e.uid !== identity.uid,
          );

          bucket.push({
            uid: identity.uid,
            displayName: identity.displayName,
            avatarUrl: identity.avatarUrl,
            elo: identity.elo,
            rankTier: identity.rankTier,
            level: identity.level,
            activeSkin: identity.activeSkin,
            coins: identity.userCoins,
            mode,
            ruleVariant,
            playerCount,
            teamMode,
            targetScore,
            anteCoins,
            ws,
            joinedAt: Date.now(),
          });
          matchmakingQueues.set(bucketKey, bucket);

          if (bucket.length >= playerCount) {
            const matched = bucket.splice(0, playerCount);
            if (bucket.length === 0) {
              matchmakingQueues.delete(bucketKey);
            } else {
              matchmakingQueues.set(bucketKey, bucket);
              broadcastMatchmakingStatus(bucketKey);
            }

            const variantLabel =
              ruleVariant === 'turbo'
                ? 'Turbo'
                : ruleVariant === 'capicua_x2'
                  ? 'Capicúa x2'
                  : ruleVariant === 'pase_doble'
                    ? 'Pase +50'
                    : mode === 'ranked'
                      ? 'Ranked ELO'
                      : 'Clásica';

            const roomCode = generateRoomCode();
            const room: ServerRoom = {
              roomCode,
              title: teamMode
                ? `Parejas 2v2 · ${variantLabel}`
                : playerCount === 3
                  ? `Mesa 3J · ${variantLabel}`
                  : playerCount === 2
                    ? `Duelo 1v1 · ${variantLabel}`
                    : `Mesa ${variantLabel}`,
              mode,
              ruleVariant,
              visibility: 'public',
              playerCount,
              teamMode,
              targetScore,
              anteCoins,
              hostUid: matched[0].uid,
              hostName: matched[0].displayName,
              seats: matched.map((m, idx) => ({
                seat: idx,
                uid: m.uid,
                displayName: m.displayName,
                avatarUrl: m.avatarUrl,
                isBot: false,
                connected: true,
                elo: m.elo,
                rankTier: m.rankTier,
                level: m.level,
                activeSkin: m.activeSkin,
                ws: m.ws,
              })),
              spectators: new Map(),
              match: null,
              reconnectTimers: new Map(),
              recordedMatch: false,
              paseCorridoByUid: {},
              createdAt: Date.now(),
            };
            rooms.set(roomCode, room);

            for (const m of matched) {
              socketRoomBindings.set(m.ws, { roomCode: room.roomCode, uid: m.uid });
              if (m.ws.readyState === WebSocket.OPEN) {
                m.ws.send(JSON.stringify({ type: 'matchmaking_found', roomCode: room.roomCode }));
              }
            }
            startRealMatch(room);
            return;
          }

          broadcastMatchmakingStatus(bucketKey);
          return;
        }

        if (msg.type === 'cancel_matchmaking') {
          removeSocketFromMatchmaking(ws);
          ws.send(JSON.stringify({ type: 'matchmaking_cancelled' }));
          return;
        }

        if (msg.type === 'reconnect_room') {
          const identity = await resolveWsIdentity(msg);
          if (identity.isBanned) {
            ws.send(
              JSON.stringify({
                type: 'account_banned',
                message: identity.banReason
                  ? `Tu cuenta ha sido baneada: ${identity.banReason}`
                  : 'Tu cuenta ha sido baneada por un administrador.',
              }),
            );
            ws.close(4003, 'banned');
            return;
          }
          const reqCode = msg.roomCode ? String(msg.roomCode).trim().toUpperCase() : '';
          let targetRoom = reqCode ? rooms.get(reqCode) : undefined;
          let targetSeat = targetRoom?.seats.find((s) => !s.isBot && s.uid === identity.uid);

          if (!targetRoom || !targetSeat) {
            const found = findActiveReconnectRoomForUid(identity.uid);
            if (found) {
              targetRoom = found.room;
              targetSeat = found.seat;
            }
          }

          if (!targetRoom || !targetSeat || targetRoom.forfeitClosed || targetRoom.match?.phase === 'match_end') {
            sendToClubUser(identity.uid, { type: 'active_room_cleared', roomCode: reqCode });
            ws.send(
              JSON.stringify({
                type: 'error',
                message: 'El tiempo de reconexión (30s) expiró o la mesa ya terminó.',
              }),
            );
            return;
          }

          targetSeat.ws = ws;
          targetSeat.connected = true;
          clearSeatReconnectTimer(targetRoom, identity.uid);
          socketRoomBindings.set(ws, { roomCode: targetRoom.roomCode, uid: identity.uid });
          sendToClubUser(identity.uid, { type: 'active_room_cleared', roomCode: targetRoom.roomCode });
          broadcastToRoom(targetRoom, {
            type: 'player_reconnected',
            uid: identity.uid,
            displayName: targetSeat.displayName,
          });
          broadcastRoomState(targetRoom);
          return;
        }

        if (msg.type === 'create_or_quick_join') {
          const identity = await resolveWsIdentity(msg);
          if (identity.isBanned) {
            ws.send(
              JSON.stringify({
                type: 'account_banned',
                message: identity.banReason
                  ? `Tu cuenta ha sido baneada: ${identity.banReason}`
                  : 'Tu cuenta ha sido baneada por un administrador.',
              }),
            );
            ws.close(4003, 'banned');
            return;
          }
          removeSocketFromMatchmaking(ws, identity.uid);

          const { uid, displayName, avatarUrl, elo, rankTier, level, activeSkin, userCoins } = identity;

          const mode: GameMode = ['casual', 'ranked', 'tournament', 'private'].includes(msg.mode)
            ? msg.mode
            : 'casual';
          const ruleVariant: RuleVariant = ['classic', 'turbo', 'capicua_x2', 'pase_doble'].includes(
            msg.ruleVariant,
          )
            ? msg.ruleVariant
            : 'classic';
          const visibility: RoomVisibility =
            msg.visibility === 'private' || mode === 'private' ? 'private' : 'public';
          const tournamentId =
            mode === 'tournament' && msg.tournamentId !== undefined && Number.isFinite(Number(msg.tournamentId))
              ? Number(msg.tournamentId)
              : undefined;
          const playerCount: 2 | 3 | 4 =
            mode === 'tournament' ? 2 : msg.playerCount === 2 ? 2 : msg.playerCount === 3 ? 3 : 4;
          const teamMode = Boolean(msg.teamMode && playerCount === 4 && mode !== 'tournament');
          // Tournaments NEVER use bots!
          const autoStart = mode === 'tournament' ? false : Boolean(msg.autoStart);
          const requestedCode = msg.roomCode ? String(msg.roomCode).trim().toUpperCase() : '';
          const joinOnly = Boolean(msg.joinOnly);

          let room: ServerRoom | undefined;

          if (requestedCode && rooms.has(requestedCode)) {
            room = rooms.get(requestedCode);
          } else if (requestedCode && joinOnly) {
            ws.send(
              JSON.stringify({
                type: 'error',
                message: `No se encontró ninguna sala activa con el código ${requestedCode}.`,
              }),
            );
            return;
          } else if (mode === 'tournament' && tournamentId) {
            // Pair real enrolled tournament players only (zero bots)
            room = Array.from(rooms.values()).find(
              (r) =>
                !r.forfeitClosed &&
                r.mode === 'tournament' &&
                r.tournamentId === tournamentId &&
                (!r.match || r.match.phase === 'waiting') &&
                (r.seats.some((s) => s.uid === uid) || r.seats.length < 2),
            );
          } else if (msg.matchmaking && !requestedCode) {
            room = Array.from(rooms.values()).find(
              (r) =>
                !r.forfeitClosed &&
                r.visibility === 'public' &&
                r.mode === mode &&
                r.ruleVariant === ruleVariant &&
                r.playerCount === playerCount &&
                r.teamMode === teamMode &&
                (!r.match || r.match.phase === 'waiting') &&
                r.seats.length < r.playerCount,
            );
          }

          if (!room) {
            const roomCode = requestedCode || generateRoomCode();
            const rawTarget = Number(msg.targetScore);
            const targetScore = [50, 100, 200, 500].includes(rawTarget) ? rawTarget : 100;
            const defaultAnte = computeDefaultAnteCoins(mode, targetScore);
            const hasCustomAnte =
              msg.anteCoins !== undefined &&
              msg.anteCoins !== null &&
              Number.isFinite(Number(msg.anteCoins));
            const anteCoins =
              mode === 'tournament'
                ? 0
                : hasCustomAnte
                  ? Math.max(0, Math.min(25000, Math.round(Number(msg.anteCoins))))
                  : defaultAnte;

            if (userCoins !== null && anteCoins > 0 && userCoins < anteCoins) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  message: `Necesitas al menos ${anteCoins.toLocaleString('es-ES')} monedas para abrir esta mesa.`,
                }),
              );
              return;
            }

            const variantLabel =
              ruleVariant === 'turbo'
                ? 'Turbo'
                : ruleVariant === 'capicua_x2'
                  ? 'Capicúa x2'
                  : ruleVariant === 'pase_doble'
                    ? 'Pase +50'
                    : mode === 'ranked'
                      ? 'Ranked ELO'
                      : 'Clásica';

            room = {
              roomCode,
              title: String(
                msg.title ||
                  (teamMode
                    ? `Parejas 2v2 · ${variantLabel}`
                    : playerCount === 3
                      ? `Mesa 3J · ${variantLabel}`
                      : playerCount === 2
                        ? `Duelo 1v1 · ${variantLabel}`
                        : `Mesa ${variantLabel}`),
              ).slice(0, 60),
              mode,
              ruleVariant,
              visibility,
              playerCount,
              teamMode,
              targetScore,
              anteCoins,
              hostUid: uid,
              hostName: displayName,
              tournamentId,
              seats: [],
              spectators: new Map(),
              match: null,
              reconnectTimers: new Map(),
              recordedMatch: false,
              paseCorridoByUid: {},
              createdAt: Date.now(),
            };
            rooms.set(roomCode, room);
          }

          if (
            userCoins !== null &&
            room.anteCoins > 0 &&
            !room.seats.some((s) => s.uid === uid) &&
            userCoins < room.anteCoins
          ) {
            ws.send(
              JSON.stringify({
                type: 'error',
                message: `Esta mesa requiere ${room.anteCoins.toLocaleString('es-ES')} monedas para entrar.`,
              }),
            );
            return;
          }

          // Reconnect or seat player
          const existingSeat = room.seats.find((s) => s.uid === uid);
          if (existingSeat) {
            existingSeat.ws = ws;
            existingSeat.connected = true;
            existingSeat.displayName = displayName;
            existingSeat.avatarUrl = avatarUrl;
            existingSeat.activeSkin = activeSkin;
            clearSeatReconnectTimer(room, uid);
            sendToClubUser(uid, { type: 'active_room_cleared', roomCode: room.roomCode });
          } else if (room.seats.length < room.playerCount && (!room.match || room.match.phase === 'waiting')) {
            room.seats.push({
              seat: room.seats.length,
              uid,
              displayName,
              avatarUrl,
              isBot: false,
              connected: true,
              disconnectDeadlineMs: null,
              elo,
              rankTier,
              level,
              activeSkin,
              ws,
            });
          } else {
            ws.send(JSON.stringify({ type: 'error', message: 'La sala está llena o ya inició.' }));
            return;
          }

          socketRoomBindings.set(ws, { roomCode: room.roomCode, uid });

          if (room.match && room.match.phase !== 'waiting') {
            broadcastToRoom(room, {
              type: 'player_reconnected',
              uid,
              displayName,
            });
            broadcastRoomState(room);
          } else if (room.seats.length === room.playerCount) {
            startRealMatch(room);
          } else if (autoStart && room.mode !== 'tournament') {
            startMatchWithBots(room);
          } else {
            broadcastRoomState(room);
            broadcastToClubAll({ type: 'rooms_updated' });
          }
          return;
        }

        const binding = socketRoomBindings.get(ws);
        if (!binding || binding.isSpectator) return;
        const { roomCode: boundRoomCode, uid: boundUid } = binding;
        const room = rooms.get(boundRoomCode);
        if (!room) return;

        if (msg.type === 'start_with_bots') {
          if (room.mode === 'tournament') {
            ws.send(
              JSON.stringify({
                type: 'error',
                message: 'Los eventos y torneos son solo para jugadores reales (sin bots).',
              }),
            );
            return;
          }
          if (room.hostUid === boundUid && !room.match) {
            startMatchWithBots(room);
          }
          return;
        }

        if (msg.type === 'leave_room_grace') {
          // Player voluntarily exited: starts 30s grace countdown if match active, or leaves immediately if waiting
          ws.close();
          return;
        }

        if (msg.type === 'emote') {
          const seat = room.seats.find((s) => s.uid === boundUid);
          if (seat) {
            broadcastToRoom(room, {
              type: 'emote',
              seat: seat.seat,
              displayName: seat.displayName,
              text: String(msg.text || '¡Buena jugada!').slice(0, 40),
            });
          }
          return;
        }

        // WebRTC Voice Chat Signaling
        if (msg.type === 'voice_join') {
          const seat = room.seats.find((s) => s.uid === boundUid);
          if (seat) {
            seat.voiceActive = true;
            seat.voiceMuted = false;
            broadcastRoomState(room);
            for (const other of room.seats) {
              if (other.uid !== boundUid && other.voiceActive && other.ws?.readyState === WebSocket.OPEN) {
                other.ws.send(JSON.stringify({ type: 'voice_peer_joined', uid: boundUid, displayName: seat.displayName }));
              }
            }
          }
          return;
        }

        if (msg.type === 'voice_leave') {
          const seat = room.seats.find((s) => s.uid === boundUid);
          if (seat) {
            seat.voiceActive = false;
            seat.voiceMuted = false;
            broadcastRoomState(room);
            broadcastToRoom(room, { type: 'voice_peer_left', uid: boundUid });
          }
          return;
        }

        if (msg.type === 'voice_mute') {
          const seat = room.seats.find((s) => s.uid === boundUid);
          if (seat) {
            seat.voiceMuted = Boolean(msg.muted);
            broadcastRoomState(room);
          }
          return;
        }

        if (msg.type === 'rtc_offer' || msg.type === 'rtc_answer' || msg.type === 'rtc_ice_candidate') {
          const target = room.seats.find((s) => s.uid === String(msg.targetUid || ''));
          if (target?.ws && target.ws.readyState === WebSocket.OPEN) {
            target.ws.send(
              JSON.stringify({
                type: msg.type,
                fromUid: boundUid,
                payload: msg.payload,
              }),
            );
          }
          return;
        }

        if (!room.match) return;
        const seatObj = room.match.players.find((p) => p.uid === boundUid);
        if (!seatObj) return;

        if (msg.type === 'play_tile') {
          const side: BoardSide = msg.side === 'left' ? 'left' : 'right';
          const res = playTileMove(room.match, seatObj.seat, String(msg.tileId), side);
          if (res.error) {
            ws.send(JSON.stringify({ type: 'error', message: res.error }));
            return;
          }
          room.match = res.state;
          if (res.playedTile) {
            broadcastToRoom(room, {
              type: 'tile_played',
              seat: seatObj.seat,
              tile: res.playedTile,
              capicua: res.state.lastRoundSummary?.capicua ?? false,
            });
          }
          broadcastRoomState(room);
          if (room.match.phase === 'match_end') {
            await finalizeMatchPersistence(room);
          } else {
            scheduleBotTurnIfNeeded(room);
          }
          return;
        }

        if (msg.type === 'draw_boneyard') {
          const res = drawFromBoneyardMove(room.match, seatObj.seat);
          if (res.error) {
            ws.send(JSON.stringify({ type: 'error', message: res.error }));
            return;
          }
          room.match = res.state;
          broadcastRoomState(room);
          return;
        }

        if (msg.type === 'pass_turn') {
          const res = passTurnMove(room.match, seatObj.seat);
          if (res.error) {
            ws.send(JSON.stringify({ type: 'error', message: res.error }));
            return;
          }
          room.match = res.state;
          broadcastToRoom(room, { type: 'player_passed', seat: seatObj.seat });
          if (res.passBonusAwarded) {
            const bonusWinner = room.match.players[res.passBonusAwarded.seat];
            if (bonusWinner?.uid) {
              room.paseCorridoByUid[bonusWinner.uid] = (room.paseCorridoByUid[bonusWinner.uid] ?? 0) + 1;
            }
            broadcastToRoom(room, {
              type: 'pass_bonus',
              seat: res.passBonusAwarded.seat,
              points: res.passBonusAwarded.points,
              displayName: bonusWinner?.displayName || 'Jugador',
            });
          }
          broadcastRoomState(room);
          if (room.match.phase === 'match_end') {
            await finalizeMatchPersistence(room);
          } else {
            scheduleBotTurnIfNeeded(room);
          }
          return;
        }

        if (msg.type === 'next_round') {
          if (room.match.phase === 'round_end') {
            room.match = advanceToNextRound(room.match);
            broadcastRoomState(room);
            scheduleBotTurnIfNeeded(room);
          }
          return;
        }

        if (msg.type === 'rematch') {
          if (room.forfeitClosed) {
            ws.send(JSON.stringify({ type: 'error', message: 'La mesa terminó por desconexión.' }));
            return;
          }
          if (room.match.phase === 'match_end') {
            if (room.seats.some((s) => s.isBot)) {
              startMatchWithBots(room);
            } else {
              startRealMatch(room);
            }
          }
        }
      } catch (error) {
        console.error('WebSocket message error:', error);
      }
    });

    ws.on('close', () => {
      removeSocketFromMatchmaking(ws);
      if (clubUid) {
        const set = clubSocketsByUid.get(clubUid);
        if (set) {
          set.delete(ws);
          if (set.size === 0) {
            clubSocketsByUid.delete(clubUid);
          }
        }
      }
      const binding = socketRoomBindings.get(ws);
      socketRoomBindings.delete(ws);
      if (!binding) return;
      const { roomCode: boundRoomCode, uid: boundUid, isSpectator } = binding;
      const room = rooms.get(boundRoomCode);
      if (!room) return;
      if (isSpectator) {
        room.spectators.delete(ws);
        return;
      }
      const seat = room.seats.find((s) => s.uid === boundUid);
      if (!seat) return;

      // Ignore close event from a stale socket if user already reconnected on a newer socket
      if (seat.ws && seat.ws !== ws) return;

      seat.connected = false;
      seat.voiceActive = false;
      seat.ws = undefined;
      broadcastToRoom(room, { type: 'voice_peer_left', uid: boundUid });

      const matchActive =
        Boolean(room.match) &&
        room.match!.phase !== 'waiting' &&
        room.match!.phase !== 'match_end' &&
        !room.forfeitClosed;

      if (matchActive) {
        // Give 30 seconds to reconnect; if 30s passes, forfeit match to opposing side and end table
        scheduleSeatReconnectTimer(room, seat);
        return;
      }

      // If waiting in a tournament room before match begins, vacate seat cleanly
      if (room.mode === 'tournament' && !room.match) {
        room.seats = room.seats.filter((s) => s.uid !== boundUid).map((s, idx) => ({ ...s, seat: idx }));
        if (room.seats.length === 0) {
          clearAllRoomTimers(room);
          rooms.delete(boundRoomCode);
        } else {
          broadcastRoomState(room);
        }
        broadcastToClubAll({ type: 'rooms_updated' });
        return;
      }

      // Clean up empty finished or waiting rooms after inactivity
      const anyHumanConnected = room.seats.some((s) => !s.isBot && s.connected);
      if (!anyHumanConnected) {
        clearAllRoomTimers(room);
        room.emptyCleanupTimer = setTimeout(() => {
          const r = rooms.get(boundRoomCode);
          if (r && !r.seats.some((s) => !s.isBot && s.connected)) {
            clearAllRoomTimers(r);
            rooms.delete(boundRoomCode);
          }
        }, 35_000);
      } else {
        broadcastRoomState(room);
      }
    });
  });

  // Periodic scheduler: send near-start notifications for scheduled real-player tournaments
  setInterval(async () => {
    try {
      const nowMs = Date.now();
      const allTournaments = await listTournaments();
      for (const t of allTournaments) {
        if (!t.startsAt || t.preNotified) continue;
        if (t.status !== 'open' && t.status !== 'starting') continue;
        const startsAtMs = new Date(t.startsAt).getTime();
        const diff = startsAtMs - nowMs;
        if (diff <= EVENT_PRE_NOTIFY_WINDOW_MS && diff > -15 * 60 * 1000) {
          await markTournamentPreNotified(t.id, diff <= 0 ? 'active' : 'starting');
          for (const entry of t.entries) {
            if (entry.status === 'enrolled') {
              sendToClubUser(entry.userUid, {
                type: 'event_starting_soon',
                event: {
                  id: t.id,
                  code: t.code,
                  name: t.name,
                  tier: t.tier,
                  entryFee: t.entryFee,
                  prizePool: t.prizePool,
                  maxPlayers: t.maxPlayers,
                  startsAt: t.startsAt,
                },
              });
            }
          }
          broadcastToClubAll({ type: 'tournaments_updated' });
        }
      }
    } catch (err) {
      console.error('Tournament pre-start scheduler warning:', err);
    }
  }, 5000);

  // Vite Dev Middleware or Production Static Files
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Dominó Imperial 3D server listening on http://localhost:${PORT}`);
  });
}

process.on('unhandledRejection', (err) => {
  console.error('Unhandled promise rejection:', err);
});

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
