import crypto from 'node:crypto';
import { and, desc, eq, ilike, ne, or, sql } from 'drizzle-orm';
import { db, pool } from './index.ts';
import { hashPassword, verifyPassword } from '../lib/sessionToken.ts';
import {
  appSettings,
  chatMessages,
  clubNews,
  DEFAULT_MISSION_PROGRESS,
  friendships,
  matchPlayers,
  matches,
  type MissionProgressState,
  tournamentEntries,
  tournaments,
  users,
} from './schema.ts';

export const PRIMARY_ADMIN_EMAIL = 'basiliodarlin0@gmail.com';

export function sanitizeUserRecord<T extends { passwordHash?: string }>(row: T): Omit<T, 'passwordHash'> {
  const { passwordHash: _passwordHash, ...safe } = row;
  return safe;
}

export async function ensureDatabaseSchema(): Promise<void> {
  try {
    await pool.query(`SELECT username, login_streak, mission_progress, is_banned, ban_reason FROM users LIMIT 1;`);
    await pool.query(`SELECT 1 FROM app_settings LIMIT 1;`);
    await pool.query(`SELECT 1 FROM friendships LIMIT 1;`);
    await pool.query(`SELECT 1 FROM chat_messages LIMIT 1;`);
    await pool.query(`SELECT 1 FROM club_news LIMIT 1;`);
    await pool.query(`SELECT starts_at, pre_notified FROM tournaments LIMIT 1;`);
    await pool.query(`SELECT status FROM tournament_entries LIMIT 1;`);
    return;
  } catch (err: any) {
    // 42P01 = undefined_table, 42703 = undefined_column -> fresh/older DB (e.g. Render PostgreSQL)
    if (err?.code !== '42P01' && err?.code !== '42703') {
      throw err;
    }
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id serial PRIMARY KEY,
      uid text NOT NULL UNIQUE,
      username text,
      password_hash text NOT NULL DEFAULT '',
      email text NOT NULL,
      display_name text NOT NULL DEFAULT 'Jugador',
      avatar_url text NOT NULL DEFAULT '',
      coins integer NOT NULL DEFAULT 1500,
      xp integer NOT NULL DEFAULT 0,
      level integer NOT NULL DEFAULT 1,
      elo integer NOT NULL DEFAULT 1000,
      rank_tier text NOT NULL DEFAULT 'Bronce',
      wins integer NOT NULL DEFAULT 0,
      losses integer NOT NULL DEFAULT 0,
      streak integer NOT NULL DEFAULT 0,
      best_streak integer NOT NULL DEFAULT 0,
      tournaments_won integer NOT NULL DEFAULT 0,
      active_skin text NOT NULL DEFAULT 'ivory_classic',
      unlocked_skins jsonb NOT NULL DEFAULT '["ivory_classic"]'::jsonb,
      active_table_theme text NOT NULL DEFAULT 'emerald_mahogany',
      unlocked_themes jsonb NOT NULL DEFAULT '["emerald_mahogany"]'::jsonb,
      last_daily_claim text NOT NULL DEFAULT '',
      login_streak integer NOT NULL DEFAULT 0,
      last_welcome_claim_date text NOT NULL DEFAULT '',
      mission_progress jsonb NOT NULL DEFAULT '{"dateKey":"","weekKey":"","stats":{"roundsWon":0,"matchesPlayed":0,"matchesWon":0,"closedWins":0,"highPipWins":0,"paseCorridoCount":0,"weeklyMatches":0,"weeklyWins":0,"weeklyTeamWins":0},"claimedIds":[]}'::jsonb,
      role text NOT NULL DEFAULT 'user',
      is_banned boolean NOT NULL DEFAULT false,
      ban_reason text NOT NULL DEFAULT '',
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS username text;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned boolean NOT NULL DEFAULT false;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS ban_reason text NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS login_streak integer NOT NULL DEFAULT 0;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS last_welcome_claim_date text NOT NULL DEFAULT '';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS mission_progress jsonb NOT NULL DEFAULT '{"dateKey":"","weekKey":"","stats":{"roundsWon":0,"matchesPlayed":0,"matchesWon":0,"closedWins":0,"highPipWins":0,"paseCorridoCount":0,"weeklyMatches":0,"weeklyWins":0,"weeklyTeamWins":0},"claimedIds":[]}'::jsonb;
    CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx ON users (lower(username)) WHERE username IS NOT NULL;

    CREATE TABLE IF NOT EXISTS friendships (
      id serial PRIMARY KEY,
      requester_uid text NOT NULL,
      addressee_uid text NOT NULL,
      status text NOT NULL DEFAULT 'pending',
      created_at timestamp NOT NULL DEFAULT now(),
      updated_at timestamp NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS friendships_requester_idx ON friendships (requester_uid);
    CREATE INDEX IF NOT EXISTS friendships_addressee_idx ON friendships (addressee_uid);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id serial PRIMARY KEY,
      channel_type text NOT NULL DEFAULT 'global',
      sender_uid text NOT NULL,
      sender_name text NOT NULL,
      sender_avatar text NOT NULL DEFAULT '',
      sender_level integer NOT NULL DEFAULT 1,
      recipient_uid text,
      text text NOT NULL,
      created_at timestamp NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS chat_messages_channel_idx ON chat_messages (channel_type, created_at DESC);

    CREATE TABLE IF NOT EXISTS app_settings (
      key text PRIMARY KEY,
      value text NOT NULL,
      updated_at timestamp NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS club_news (
      id serial PRIMARY KEY,
      title text NOT NULL,
      body text NOT NULL,
      author_uid text NOT NULL,
      author_name text NOT NULL,
      created_at timestamp NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS club_news_created_idx ON club_news (created_at DESC);

    CREATE TABLE IF NOT EXISTS matches (
      id serial PRIMARY KEY,
      room_code text NOT NULL,
      mode text NOT NULL,
      winner_uid text NOT NULL,
      winner_name text NOT NULL,
      pot_coins integer NOT NULL DEFAULT 0,
      elo_delta integer NOT NULL DEFAULT 0,
      rounds_played integer NOT NULL DEFAULT 1,
      summary jsonb NOT NULL,
      created_at timestamp NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS match_players (
      id serial PRIMARY KEY,
      match_id integer NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      user_uid text NOT NULL,
      display_name text NOT NULL,
      seat integer NOT NULL,
      score integer NOT NULL DEFAULT 0,
      is_winner boolean NOT NULL DEFAULT false,
      is_bot boolean NOT NULL DEFAULT false
    );

    CREATE TABLE IF NOT EXISTS tournaments (
      id serial PRIMARY KEY,
      code text NOT NULL UNIQUE,
      name text NOT NULL,
      tier text NOT NULL DEFAULT 'Oro',
      entry_fee integer NOT NULL DEFAULT 250,
      prize_pool integer NOT NULL DEFAULT 1000,
      max_players integer NOT NULL DEFAULT 8,
      status text NOT NULL DEFAULT 'open',
      starts_at timestamp,
      pre_notified boolean NOT NULL DEFAULT false,
      bracket jsonb NOT NULL,
      winner_uid text,
      created_at timestamp NOT NULL DEFAULT now()
    );
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS starts_at timestamp;
    ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS pre_notified boolean NOT NULL DEFAULT false;

    CREATE TABLE IF NOT EXISTS tournament_entries (
      id serial PRIMARY KEY,
      tournament_id integer NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
      user_uid text NOT NULL,
      display_name text NOT NULL,
      seed integer NOT NULL DEFAULT 1,
      status text NOT NULL DEFAULT 'enrolled',
      eliminated_round integer,
      joined_at timestamp NOT NULL DEFAULT now()
    );
    ALTER TABLE tournament_entries ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'enrolled';
  `);
}

export function getRankTierFromElo(elo: number): string {
  if (elo >= 2000) return 'Gran Maestro';
  if (elo >= 1700) return 'Diamante';
  if (elo >= 1450) return 'Platino';
  if (elo >= 1200) return 'Oro';
  if (elo >= 1050) return 'Plata';
  return 'Bronce';
}

export function getLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(xp / 100)) + 1);
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
  avatarUrl?: string,
) {
  try {
    const safeName = (displayName || email.split('@')[0] || 'Jugador').slice(0, 32);
    const isPrimaryAdmin = email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL;
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);

    if (existing.length > 0) {
      const updated = await db
        .update(users)
        .set({
          email,
          ...(isPrimaryAdmin ? { role: 'admin' } : {}),
          updatedAt: new Date(),
        })
        .where(eq(users.uid, uid))
        .returning();
      return sanitizeUserRecord(updated[0]);
    }

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: safeName,
        avatarUrl: avatarUrl || '',
        coins: isPrimaryAdmin ? 50000 : 1500,
        xp: 0,
        level: 1,
        elo: 1000,
        rankTier: 'Bronce',
        role: isPrimaryAdmin ? 'admin' : 'user',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          ...(isPrimaryAdmin ? { role: 'admin' } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    return sanitizeUserRecord(inserted[0]);
  } catch (error) {
    console.error('Database query failed in getOrCreateUser:', error);
    throw new Error('Error al sincronizar el perfil de jugador.', { cause: error });
  }
}

export async function registerUserWithPassword(params: {
  username: string;
  password: string;
  displayName?: string;
}) {
  const cleanUsername = params.username.trim().toLowerCase();
  if (!/^[a-z0-9_.-]{3,24}$/.test(cleanUsername)) {
    throw new Error('El usuario debe tener entre 3 y 24 caracteres (letras, números, . _ -).');
  }
  if (typeof params.password !== 'string' || params.password.length < 6 || params.password.length > 128) {
    throw new Error('La contraseña debe tener al menos 6 caracteres.');
  }

  try {
    const existing = await db
      .select({ uid: users.uid })
      .from(users)
      .where(sql`lower(${users.username}) = ${cleanUsername}`)
      .limit(1);

    if (existing.length > 0) {
      throw new Error('Ese nombre de usuario ya existe. Elige otro.');
    }

    const uid = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const passwordHash = hashPassword(params.password);
    const safeDisplayName = (params.displayName?.trim() || params.username.trim()).slice(0, 32);

    const [inserted] = await db
      .insert(users)
      .values({
        uid,
        username: cleanUsername,
        passwordHash,
        email: `${cleanUsername}@domino.club`,
        displayName: safeDisplayName,
        avatarUrl: '',
        coins: 1500,
        xp: 0,
        level: 1,
        elo: 1000,
        rankTier: 'Bronce',
        role: 'user',
      })
      .returning();

    return sanitizeUserRecord(inserted);
  } catch (error: any) {
    if (error?.message === 'Ese nombre de usuario ya existe. Elige otro.') {
      throw error;
    }
    if (error?.code === '23505') {
      throw new Error('Ese nombre de usuario ya existe. Elige otro.');
    }
    console.error('Database query failed in registerUserWithPassword:', error);
    throw new Error('No se pudo crear la cuenta.', { cause: error });
  }
}

export async function authenticateUserWithPassword(params: {
  username: string;
  password: string;
}) {
  const cleanUsername = params.username.trim().toLowerCase();
  if (!cleanUsername || typeof params.password !== 'string' || !params.password) {
    throw new Error('Ingresa tu usuario y contraseña.');
  }

  let user: typeof users.$inferSelect | undefined;
  try {
    const rows = await db
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = ${cleanUsername}`)
      .limit(1);
    user = rows[0];
  } catch (error) {
    console.error('Database query failed in authenticateUserWithPassword:', error);
    throw new Error('No se pudo verificar la cuenta. Intenta nuevamente.', { cause: error });
  }

  if (!user || !user.passwordHash || !verifyPassword(params.password, user.passwordHash)) {
    throw new Error('Usuario o contraseña incorrectos.');
  }
  if (user.isBanned) {
    throw new Error(
      user.banReason
        ? `Tu cuenta fue baneada: ${user.banReason}`
        : 'Tu cuenta ha sido baneada por un administrador.',
    );
  }

  return sanitizeUserRecord(user);
}

export async function getPublicPlayerProfile(uid: string) {
  try {
    const rows = await db
      .select({
        uid: users.uid,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        coins: users.coins,
        xp: users.xp,
        level: users.level,
        elo: users.elo,
        rankTier: users.rankTier,
        wins: users.wins,
        losses: users.losses,
        streak: users.streak,
        bestStreak: users.bestStreak,
        tournamentsWon: users.tournamentsWon,
        activeSkin: users.activeSkin,
        activeTableTheme: users.activeTableTheme,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getPublicPlayerProfile:', error);
    throw new Error('Error al consultar el perfil público.', { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] ? sanitizeUserRecord(rows[0]) : null;
  } catch (error) {
    console.error('Database query failed in getUserByUid:', error);
    throw new Error('Error al obtener el perfil de jugador.', { cause: error });
  }
}

export async function updateUserProfile(
  uid: string,
  data: { displayName?: string; avatarUrl?: string; activeSkin?: string; activeTableTheme?: string },
) {
  try {
    const current = await getUserByUid(uid);
    if (!current) return null;

    const patch: Partial<typeof users.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (data.displayName && data.displayName.trim().length >= 2) {
      patch.displayName = data.displayName.trim().slice(0, 32);
    }
    if (typeof data.avatarUrl === 'string') {
      patch.avatarUrl = data.avatarUrl.slice(0, 500000);
    }
    if (data.activeSkin && current.unlockedSkins.includes(data.activeSkin)) {
      patch.activeSkin = data.activeSkin;
    }
    if (data.activeTableTheme && current.unlockedThemes.includes(data.activeTableTheme)) {
      patch.activeTableTheme = data.activeTableTheme;
    }

    const updated = await db
      .update(users)
      .set(patch)
      .where(eq(users.uid, uid))
      .returning();
    return updated[0] ? sanitizeUserRecord(updated[0]) : null;
  } catch (error) {
    console.error('Database query failed in updateUserProfile:', error);
    throw new Error('Error al actualizar el perfil.', { cause: error });
  }
}

export async function claimDailyCoins(uid: string) {
  try {
    const today = new Date().toISOString().slice(0, 10);
    const current = await getUserByUid(uid);
    if (!current) return null;

    if (current.lastDailyClaim === today) {
      return { alreadyClaimed: true, user: current };
    }

    const bonus = 350 + current.level * 25;
    const updated = await db
      .update(users)
      .set({
        coins: current.coins + bonus,
        lastDailyClaim: today,
        updatedAt: new Date(),
      })
      .where(eq(users.uid, uid))
      .returning();

    return { alreadyClaimed: false, bonus, user: sanitizeUserRecord(updated[0]) };
  } catch (error) {
    console.error('Database query failed in claimDailyCoins:', error);
    throw new Error('Error al reclamar monedas diarias.', { cause: error });
  }
}

export async function purchaseCosmetic(
  uid: string,
  kind: 'skin' | 'theme',
  itemId: string,
  cost: number,
) {
  try {
    const current = await getUserByUid(uid);
    if (!current) throw new Error('Usuario no encontrado');

    const ownedList = kind === 'skin' ? current.unlockedSkins : current.unlockedThemes;
    if (ownedList.includes(itemId)) {
      return { user: current, alreadyOwned: true };
    }
    if (current.coins < cost) {
      throw new Error('Monedas insuficientes');
    }

    const nextOwned = [...ownedList, itemId];
    const updated = await db
      .update(users)
      .set(
        kind === 'skin'
          ? {
              coins: current.coins - cost,
              unlockedSkins: nextOwned,
              activeSkin: itemId,
              updatedAt: new Date(),
            }
          : {
              coins: current.coins - cost,
              unlockedThemes: nextOwned,
              activeTableTheme: itemId,
              updatedAt: new Date(),
            },
      )
      .where(eq(users.uid, uid))
      .returning();

    return { user: sanitizeUserRecord(updated[0]), alreadyOwned: false };
  } catch (error: any) {
    if (error?.message === 'Monedas insuficientes' || error?.message === 'Usuario no encontrado') {
      throw error;
    }
    console.error('Database query failed in purchaseCosmetic:', error);
    throw new Error('Error al procesar la compra.', { cause: error });
  }
}

export async function recordMatchResult(params: {
  roomCode: string;
  mode: string;
  teamMode?: boolean;
  winnerUid: string;
  winnerName: string;
  potCoins: number;
  eloDelta: number;
  roundsPlayed: number;
  winReason: string;
  paseCorridoByUid?: Record<string, number>;
  players: Array<{
    uid: string;
    displayName: string;
    seat: number;
    score: number;
    isWinner: boolean;
    isBot: boolean;
    coinDelta: number;
    xpDelta: number;
    eloDelta: number;
  }>;
}) {
  try {
    const scoresMap: Record<string, number> = {};
    for (const p of params.players) {
      scoresMap[p.displayName] = p.score;
    }

    const [insertedMatch] = await db
      .insert(matches)
      .values({
        roomCode: params.roomCode,
        mode: params.mode,
        winnerUid: params.winnerUid,
        winnerName: params.winnerName,
        potCoins: params.potCoins,
        eloDelta: params.eloDelta,
        roundsPlayed: params.roundsPlayed,
        summary: {
          scores: scoresMap,
          winReason: params.winReason,
        },
      })
      .returning();

    if (params.players.length > 0) {
      await db.insert(matchPlayers).values(
        params.players.map((p) => ({
          matchId: insertedMatch.id,
          userUid: p.uid,
          displayName: p.displayName,
          seat: p.seat,
          score: p.score,
          isWinner: p.isWinner,
          isBot: p.isBot,
        })),
      );
    }

    const todayKey = getTodayDateKey();
    const weekKey = getWeekKey();

    for (const p of params.players) {
      if (p.isBot || p.uid.startsWith('guest_') || p.uid.startsWith('bot_')) continue;
      const existing = await getUserByUid(p.uid);
      if (!existing) continue;

      const nextCoins = Math.max(100, existing.coins + p.coinDelta);
      const nextXp = existing.xp + p.xpDelta;
      const nextLevel = getLevelFromXp(nextXp);
      const nextElo = Math.max(400, existing.elo + p.eloDelta);
      const nextRankTier = getRankTierFromElo(nextElo);
      const nextStreak = p.isWinner ? existing.streak + 1 : 0;
      const nextBestStreak = Math.max(existing.bestStreak, nextStreak);

      const normalizedMissions = normalizeMissionProgress(
        (existing as { missionProgress?: MissionProgressState }).missionProgress,
        todayKey,
        weekKey,
      );
      const nextStats = { ...normalizedMissions.stats };
      nextStats.matchesPlayed += 1;
      nextStats.weeklyMatches += 1;
      if (p.isWinner) {
        nextStats.matchesWon += 1;
        nextStats.weeklyWins += 1;
        nextStats.roundsWon += Math.max(1, params.roundsPlayed);
        if (params.winReason === 'blocked') {
          nextStats.closedWins += 1;
        }
        if (params.teamMode) {
          nextStats.weeklyTeamWins += 1;
        }
      }
      if (p.score >= 50) {
        nextStats.highPipWins += Math.max(nextStats.highPipWins, p.score);
      }
      const paseCount = params.paseCorridoByUid?.[p.uid] ?? 0;
      if (paseCount > 0) {
        nextStats.paseCorridoCount += paseCount;
      }

      await db
        .update(users)
        .set({
          coins: nextCoins,
          xp: nextXp,
          level: nextLevel,
          elo: nextElo,
          rankTier: nextRankTier,
          wins: existing.wins + (p.isWinner ? 1 : 0),
          losses: existing.losses + (p.isWinner ? 0 : 1),
          streak: nextStreak,
          bestStreak: nextBestStreak,
          tournamentsWon:
            existing.tournamentsWon + (params.mode === 'tournament' && p.isWinner ? 1 : 0),
          missionProgress: {
            ...normalizedMissions,
            stats: nextStats,
          },
          updatedAt: new Date(),
        })
        .where(eq(users.uid, p.uid));
    }

    return insertedMatch;
  } catch (error) {
    console.error('Database query failed in recordMatchResult:', error);
    throw new Error('Error al guardar el resultado de la partida.', { cause: error });
  }
}

export async function getLeaderboard(limit = 30, sortBy: 'wins' | 'coins' | 'elo' = 'wins') {
  try {
    const orderExpr =
      sortBy === 'coins'
        ? desc(users.coins)
        : sortBy === 'elo'
          ? desc(users.elo)
          : desc(users.wins);

    return await db
      .select({
        uid: users.uid,
        username: users.username,
        displayName: users.displayName,
        avatarUrl: users.avatarUrl,
        elo: users.elo,
        rankTier: users.rankTier,
        level: users.level,
        wins: users.wins,
        losses: users.losses,
        coins: users.coins,
        bestStreak: users.bestStreak,
        tournamentsWon: users.tournamentsWon,
      })
      .from(users)
      .where(eq(users.isBanned, false))
      .orderBy(orderExpr, desc(users.elo))
      .limit(limit);
  } catch (error) {
    console.error('Database query failed in getLeaderboard:', error);
    throw new Error('Error al cargar el ranking.', { cause: error });
  }
}

export async function getRecentMatchesForUser(uid: string, limit = 10) {
  try {
    const rows = await db
      .select({
        id: matches.id,
        roomCode: matches.roomCode,
        mode: matches.mode,
        winnerName: matches.winnerName,
        potCoins: matches.potCoins,
        eloDelta: matches.eloDelta,
        roundsPlayed: matches.roundsPlayed,
        summary: matches.summary,
        createdAt: matches.createdAt,
        isWinner: matchPlayers.isWinner,
        score: matchPlayers.score,
      })
      .from(matchPlayers)
      .innerJoin(matches, eq(matchPlayers.matchId, matches.id))
      .where(eq(matchPlayers.userUid, uid))
      .orderBy(desc(matches.createdAt))
      .limit(limit);
    return rows;
  } catch (error) {
    console.error('Database query failed in getRecentMatchesForUser:', error);
    throw new Error('Error al cargar el historial de partidas.', { cause: error });
  }
}

export async function ensureDefaultTournaments() {
  // Los eventos y torneos son creados exclusivamente por administradores para jugadores reales (sin bots).
  return;
}

export async function listTournaments() {
  try {
    const list = await db
      .select()
      .from(tournaments)
      .orderBy(desc(tournaments.createdAt));

    const entries = await db.select().from(tournamentEntries);
    return list.map((t) => ({
      ...t,
      entries: entries.filter((e) => e.tournamentId === t.id && e.status !== 'rejected'),
      allEntries: entries.filter((e) => e.tournamentId === t.id),
    }));
  } catch (error) {
    console.error('Database query failed in listTournaments:', error);
    throw new Error('Error al obtener torneos.', { cause: error });
  }
}

export async function joinTournament(
  tournamentId: number,
  uid: string,
  displayName: string,
) {
  try {
    const tRows = await db
      .select()
      .from(tournaments)
      .where(eq(tournaments.id, tournamentId))
      .limit(1);
    const tournament = tRows[0];
    if (!tournament) throw new Error('Torneo no encontrado');

    const user = await getUserByUid(uid);
    if (!user) throw new Error('Inicia sesión para inscribirte en torneos');

    const existingEntries = await db
      .select()
      .from(tournamentEntries)
      .where(eq(tournamentEntries.tournamentId, tournamentId));

    const prevEntry = existingEntries.find((e) => e.userUid === uid);
    if (prevEntry && prevEntry.status !== 'rejected') {
      return { alreadyJoined: true, tournament };
    }

    const activeEntries = existingEntries.filter((e) => e.status !== 'rejected');
    if (activeEntries.length >= tournament.maxPlayers) {
      throw new Error('Este evento ya alcanzó el límite de participantes');
    }

    if (user.coins < tournament.entryFee) {
      throw new Error('Monedas insuficientes para la inscripción');
    }

    if (tournament.entryFee > 0) {
      await db
        .update(users)
        .set({
          coins: sql`${users.coins} - ${tournament.entryFee}`,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, uid));
    }

    if (prevEntry) {
      await db
        .update(tournamentEntries)
        .set({
          displayName,
          status: 'enrolled',
          seed: activeEntries.length + 1,
          joinedAt: new Date(),
        })
        .where(eq(tournamentEntries.id, prevEntry.id));
    } else {
      await db.insert(tournamentEntries).values({
        tournamentId,
        userUid: uid,
        displayName,
        seed: activeEntries.length + 1,
        status: 'enrolled',
      });
    }

    // Place real player into the first open slot in round 1 (never bots)
    const updatedBracket = structuredClone(tournament.bracket);
    const round1 = updatedBracket.rounds[0];
    if (round1) {
      for (const m of round1.matches) {
        if (!m.p1 || m.p1 === 'Cupo Abierto') {
          m.p1 = displayName;
          break;
        }
        if (!m.p2 || m.p2 === 'Cupo Abierto') {
          m.p2 = displayName;
          break;
        }
      }
    }

    const [updatedTournament] = await db
      .update(tournaments)
      .set({
        bracket: updatedBracket,
        prizePool: tournament.prizePool + tournament.entryFee,
      })
      .where(eq(tournaments.id, tournamentId))
      .returning();

    return { alreadyJoined: false, tournament: updatedTournament };
  } catch (error: any) {
    if (
      error?.message === 'Torneo no encontrado' ||
      error?.message === 'Inicia sesión para inscribirte en torneos' ||
      error?.message === 'Monedas insuficientes para la inscripción' ||
      error?.message === 'Este evento ya alcanzó el límite de participantes'
    ) {
      throw error;
    }
    console.error('Database query failed in joinTournament:', error);
    throw new Error('Error al inscribirse al torneo.', { cause: error });
  }
}

export async function respondTournamentInvite(
  tournamentId: number,
  uid: string,
  action: 'accept' | 'reject',
) {
  const tRows = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);
  const tournament = tRows[0];
  if (!tournament) throw new Error('Evento no encontrado.');

  const entries = await db
    .select()
    .from(tournamentEntries)
    .where(
      and(
        eq(tournamentEntries.tournamentId, tournamentId),
        eq(tournamentEntries.userUid, uid),
      ),
    )
    .limit(1);

  const entry = entries[0];
  if (!entry) {
    throw new Error('No estás inscrito en este evento.');
  }

  if (action === 'accept') {
    if (entry.status === 'rejected') {
      throw new Error('Ya rechazaste este evento.');
    }
    await db
      .update(tournamentEntries)
      .set({ status: 'accepted' })
      .where(eq(tournamentEntries.id, entry.id));
    const user = await getUserByUid(uid);
    return { action, tournament, user };
  }

  // Reject: mark rejected and refund entry fee if not previously rejected
  if (entry.status !== 'rejected') {
    await db
      .update(tournamentEntries)
      .set({ status: 'rejected' })
      .where(eq(tournamentEntries.id, entry.id));

    if (tournament.entryFee > 0) {
      await db
        .update(users)
        .set({
          coins: sql`${users.coins} + ${tournament.entryFee}`,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, uid));
    }

    const updatedBracket = structuredClone(tournament.bracket);
    const round1 = updatedBracket.rounds[0];
    if (round1) {
      for (const m of round1.matches) {
        if (m.p1 === entry.displayName) m.p1 = 'Cupo Abierto';
        if (m.p2 === entry.displayName) m.p2 = 'Cupo Abierto';
      }
    }

    await db
      .update(tournaments)
      .set({
        bracket: updatedBracket,
        prizePool: Math.max(0, tournament.prizePool - tournament.entryFee),
      })
      .where(eq(tournaments.id, tournamentId));
  }

  const user = await getUserByUid(uid);
  const refreshed = await db
    .select()
    .from(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .limit(1);
  return { action, tournament: refreshed[0] ?? tournament, user };
}

export async function markTournamentPreNotified(tournamentId: number, status?: string) {
  await db
    .update(tournaments)
    .set({
      preNotified: true,
      ...(status ? { status } : {}),
    })
    .where(eq(tournaments.id, tournamentId));
}

export async function ensureInitialAdminUser() {
  try {
    const existingByEmail = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${PRIMARY_ADMIN_EMAIL}`)
      .limit(1);

    if (existingByEmail.length > 0) {
      if (existingByEmail[0].role !== 'admin') {
        const [promoted] = await db
          .update(users)
          .set({ role: 'admin', updatedAt: new Date() })
          .where(eq(users.uid, existingByEmail[0].uid))
          .returning();
        return sanitizeUserRecord(promoted);
      }
      return sanitizeUserRecord(existingByEmail[0]);
    }

    const [created] = await db
      .insert(users)
      .values({
        uid: 'admin_imperial',
        email: PRIMARY_ADMIN_EMAIL,
        displayName: 'Admin Imperial',
        avatarUrl: '',
        coins: 50000,
        xp: 1600,
        level: 5,
        elo: 1850,
        rankTier: 'Diamante',
        role: 'admin',
      })
      .onConflictDoNothing({ target: users.uid })
      .returning();

    if (created) return sanitizeUserRecord(created);
    return await getUserByUid('admin_imperial');
  } catch (error) {
    console.error('Failed to ensure initial admin user:', error);
    return null;
  }
}

export async function getAppSetting(key: string): Promise<string | null> {
  try {
    const rows = await db.select().from(appSettings).where(eq(appSettings.key, key)).limit(1);
    return rows[0]?.value ?? null;
  } catch (error) {
    console.error('Failed to read appSetting:', error);
    return null;
  }
}

export async function setAppSetting(key: string, value: string): Promise<void> {
  await db
    .insert(appSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: { value, updatedAt: new Date() },
    });
}

export async function getAdminOverview() {
  const [userRows, countUsersRes, countMatchesRes, countTournamentsRes, newsRows, tournamentRows] =
    await Promise.all([
      db
        .select({
          uid: users.uid,
          email: users.email,
          displayName: users.displayName,
          coins: users.coins,
          elo: users.elo,
          level: users.level,
          rankTier: users.rankTier,
          wins: users.wins,
          losses: users.losses,
          role: users.role,
          isBanned: users.isBanned,
          banReason: users.banReason,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(80),
      db.select({ count: sql<number>`count(*)::int` }).from(users),
      db.select({ count: sql<number>`count(*)::int` }).from(matches),
      db.select({ count: sql<number>`count(*)::int` }).from(tournaments),
      listClubNews(20),
      listTournaments(),
    ]);

  return {
    stats: {
      totalUsers: countUsersRes[0]?.count ?? userRows.length,
      totalMatches: countMatchesRes[0]?.count ?? 0,
      totalTournaments: countTournamentsRes[0]?.count ?? 0,
    },
    users: userRows,
    news: newsRows,
    tournaments: tournamentRows,
  };
}

export async function adminUpdateUser(
  targetUid: string,
  patch: { coins?: number; elo?: number; role?: 'user' | 'admin'; isBanned?: boolean; banReason?: string },
) {
  const existing = await getUserByUid(targetUid);
  if (!existing) return null;

  const updateSet: Partial<typeof users.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (typeof patch.coins === 'number' && Number.isFinite(patch.coins)) {
    updateSet.coins = Math.max(0, Math.min(10000000, Math.round(patch.coins)));
  }
  if (typeof patch.elo === 'number' && Number.isFinite(patch.elo)) {
    const nextElo = Math.max(400, Math.min(4000, Math.round(patch.elo)));
    updateSet.elo = nextElo;
    updateSet.rankTier = getRankTierFromElo(nextElo);
  }
  if (patch.role === 'user' || patch.role === 'admin') {
    updateSet.role = patch.role;
  }
  if (typeof patch.isBanned === 'boolean') {
    if (targetUid === 'admin_imperial' && patch.isBanned) {
      throw new Error('No se puede banear al administrador principal.');
    }
    updateSet.isBanned = patch.isBanned;
    updateSet.banReason = patch.isBanned
      ? (patch.banReason || 'Incumplimiento de normas del club').slice(0, 160)
      : '';
  }

  const [updated] = await db
    .update(users)
    .set(updateSet)
    .where(eq(users.uid, targetUid))
    .returning();
  return updated ? sanitizeUserRecord(updated) : null;
}

export async function adminCreateTournament(params: {
  name: string;
  tier: string;
  entryFee: number;
  prizePool: number;
  maxPlayers?: number;
  startsAt?: string | Date | null;
}) {
  const code = `TOR-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const safeName = params.name.trim().slice(0, 60) || 'Evento del Club';
  const safeTier = ['Bronce', 'Plata', 'Oro', 'Platino', 'Diamante'].includes(params.tier)
    ? params.tier
    : 'Oro';
  const entryFee = Math.max(0, Math.min(50000, Math.round(params.entryFee)));
  const prizePool = Math.max(0, Math.min(1000000, Math.round(params.prizePool)));
  const rawMax = Number(params.maxPlayers ?? 8);
  const maxPlayers = Number.isFinite(rawMax) ? Math.max(2, Math.min(64, Math.round(rawMax))) : 8;

  let startsAt: Date;
  if (params.startsAt) {
    const parsed = params.startsAt instanceof Date ? params.startsAt : new Date(params.startsAt);
    startsAt = Number.isFinite(parsed.getTime())
      ? parsed
      : new Date(Date.now() + 30 * 60 * 1000);
  } else {
    startsAt = new Date(Date.now() + 30 * 60 * 1000);
  }

  const firstRoundMatchCount = Math.max(1, Math.ceil(maxPlayers / 2));
  const round1Matches = Array.from({ length: firstRoundMatchCount }, (_, idx) => ({
    id: `r1-${idx + 1}`,
    p1: 'Cupo Abierto',
    p2: 'Cupo Abierto',
    winner: null as string | null,
  }));

  const rounds: Array<{
    roundNumber: number;
    matches: Array<{ id: string; p1: string | null; p2: string | null; winner: string | null }>;
  }> = [{ roundNumber: 1, matches: round1Matches }];

  let prevCount = firstRoundMatchCount;
  let roundNum = 2;
  while (prevCount > 1) {
    const nextCount = Math.ceil(prevCount / 2);
    rounds.push({
      roundNumber: roundNum,
      matches: Array.from({ length: nextCount }, (_, idx) => ({
        id: nextCount === 1 ? 'final' : `r${roundNum}-${idx + 1}`,
        p1: null,
        p2: null,
        winner: null,
      })),
    });
    prevCount = nextCount;
    roundNum++;
  }

  const [created] = await db
    .insert(tournaments)
    .values({
      code,
      name: safeName,
      tier: safeTier,
      entryFee,
      prizePool,
      maxPlayers,
      status: 'open',
      startsAt,
      preNotified: false,
      bracket: { rounds },
    })
    .returning();
  return { ...created, entries: [], allEntries: [] };
}

export async function adminDeleteTournament(tournamentId: number): Promise<boolean> {
  const deleted = await db
    .delete(tournaments)
    .where(eq(tournaments.id, tournamentId))
    .returning({ id: tournaments.id });
  return deleted.length > 0;
}

// ============================================================================
// Bienvenida 7-Day Streak Rewards
// ============================================================================

export const WELCOME_REWARD_DAYS = [
  { day: 1, coins: 500, label: '500 Monedas', bonusBadge: '' },
  { day: 2, coins: 750, label: '750 + Bono VIP', bonusBadge: 'VIP 1 Día' },
  { day: 3, coins: 500, label: '500 Monedas', bonusBadge: '' },
  { day: 4, coins: 1500, label: '1.500 + VIP', bonusBadge: 'VIP 1 Día' },
  { day: 5, coins: 500, label: '500 Monedas', bonusBadge: '' },
  { day: 6, coins: 1000, label: '1.000 Monedas', bonusBadge: '' },
  { day: 7, coins: 7000, label: '7.000 Gran Cofre', bonusBadge: 'Cofre Real' },
] as const;

export function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getWeekKey(): string {
  const now = new Date();
  const jan1 = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  const diffDays = Math.floor((now.getTime() - jan1.getTime()) / 86400000);
  const weekNum = Math.ceil((diffDays + jan1.getUTCDay() + 1) / 7);
  return `${now.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;
}

export async function getWelcomeRewardStatus(uid: string) {
  const user = await getUserByUid(uid);
  if (!user) return null;
  const today = getTodayDateKey();
  const claimedCount = Math.max(0, Math.min(7, user.loginStreak ?? 0));
  const claimedToday = user.lastWelcomeClaimDate === today;
  const nextDay = claimedToday ? claimedCount : (claimedCount % 7) + 1;
  const daysRemaining = Math.max(0, 7 - claimedCount + (claimedToday ? 0 : 0));

  return {
    claimedCount,
    claimedToday,
    canClaim: !claimedToday,
    nextDay,
    daysRemaining: claimedCount >= 7 && claimedToday ? 0 : Math.max(1, 9 - claimedCount),
    rewards: WELCOME_REWARD_DAYS,
  };
}

export async function claimWelcomeReward(uid: string) {
  const user = await getUserByUid(uid);
  if (!user) throw new Error('Usuario no encontrado');
  const today = getTodayDateKey();
  if (user.lastWelcomeClaimDate === today) {
    const status = await getWelcomeRewardStatus(uid);
    return { alreadyClaimed: true, user, status };
  }

  const prevStreak = Math.max(0, user.loginStreak ?? 0);
  const currentDay = (prevStreak % 7) + 1;
  const rewardDef = WELCOME_REWARD_DAYS[currentDay - 1] ?? WELCOME_REWARD_DAYS[0];
  const nextStreak = prevStreak >= 7 ? 1 : prevStreak + 1;

  const [updated] = await db
    .update(users)
    .set({
      coins: user.coins + rewardDef.coins,
      xp: user.xp + 35,
      level: getLevelFromXp(user.xp + 35),
      loginStreak: nextStreak,
      lastWelcomeClaimDate: today,
      updatedAt: new Date(),
    })
    .where(eq(users.uid, uid))
    .returning();

  const sanitized = sanitizeUserRecord(updated);
  const status = await getWelcomeRewardStatus(uid);
  return {
    alreadyClaimed: false,
    claimedDay: currentDay,
    rewardCoins: rewardDef.coins,
    user: sanitized,
    status,
  };
}

// ============================================================================
// Misiones Diarias y Semanales
// ============================================================================

export interface MissionDefinition {
  id: string;
  cadence: 'daily' | 'weekly';
  description: string;
  target: number;
  rewardCoins: number;
  rewardXp: number;
  statKey: keyof MissionProgressState['stats'];
  modeHint: 'casual' | 'ranked' | '2v2';
  modeLabel: string;
}

export const MISSIONS_CATALOG: MissionDefinition[] = [
  {
    id: 'daily_play_2',
    cadence: 'daily',
    description: 'Juega 2 partidas en cualquier mesa del club.',
    target: 2,
    rewardCoins: 600,
    rewardXp: 50,
    statKey: 'matchesPlayed',
    modeHint: 'casual',
    modeLabel: 'Clásico',
  },
  {
    id: 'daily_rounds_3',
    cadence: 'daily',
    description: 'Gana 3 rondas colocando la última ficha o por tranca.',
    target: 3,
    rewardCoins: 900,
    rewardXp: 75,
    statKey: 'roundsWon',
    modeHint: 'casual',
    modeLabel: 'Clásico',
  },
  {
    id: 'daily_high_50',
    cadence: 'daily',
    description: 'Supera 50 puntos en el marcador de una partida.',
    target: 50,
    rewardCoins: 800,
    rewardXp: 60,
    statKey: 'highPipWins',
    modeHint: '2v2',
    modeLabel: 'Parejas 2v2',
  },
  {
    id: 'weekly_wins_5',
    cadence: 'weekly',
    description: 'Gana 5 partidas oficiales durante la semana.',
    target: 5,
    rewardCoins: 2500,
    rewardXp: 180,
    statKey: 'weeklyWins',
    modeHint: 'ranked',
    modeLabel: 'Ranked',
  },
  {
    id: 'weekly_team_3',
    cadence: 'weekly',
    description: 'Consigue 3 victorias jugando en Parejas 2v2.',
    target: 3,
    rewardCoins: 2200,
    rewardXp: 160,
    statKey: 'weeklyTeamWins',
    modeHint: '2v2',
    modeLabel: 'Parejas 2v2',
  },
  {
    id: 'weekly_matches_10',
    cadence: 'weekly',
    description: 'Completa 10 partidas en el Salón Dominó Imperial.',
    target: 10,
    rewardCoins: 3000,
    rewardXp: 220,
    statKey: 'weeklyMatches',
    modeHint: 'casual',
    modeLabel: 'Salón',
  },
];

export function normalizeMissionProgress(
  raw: MissionProgressState | null | undefined,
  todayKey = getTodayDateKey(),
  weekKey = getWeekKey(),
): MissionProgressState {
  const base: MissionProgressState = raw
    ? {
        dateKey: raw.dateKey || '',
        weekKey: raw.weekKey || '',
        stats: { ...DEFAULT_MISSION_PROGRESS.stats, ...(raw.stats || {}) },
        claimedIds: Array.isArray(raw.claimedIds) ? [...raw.claimedIds] : [],
      }
    : structuredClone(DEFAULT_MISSION_PROGRESS);

  if (base.dateKey !== todayKey) {
    base.dateKey = todayKey;
    base.stats.roundsWon = 0;
    base.stats.matchesPlayed = 0;
    base.stats.matchesWon = 0;
    base.stats.closedWins = 0;
    base.stats.highPipWins = 0;
    base.stats.paseCorridoCount = 0;
    base.claimedIds = base.claimedIds.filter((id) => !id.startsWith('daily_'));
  }

  if (base.weekKey !== weekKey) {
    base.weekKey = weekKey;
    base.stats.weeklyMatches = 0;
    base.stats.weeklyWins = 0;
    base.stats.weeklyTeamWins = 0;
    base.claimedIds = base.claimedIds.filter((id) => !id.startsWith('weekly_'));
  }

  return base;
}

export async function getUserMissions(uid: string) {
  const user = await getUserByUid(uid);
  if (!user) return null;

  const todayKey = getTodayDateKey();
  const weekKey = getWeekKey();
  const progress = normalizeMissionProgress(
    (user as { missionProgress?: MissionProgressState }).missionProgress,
    todayKey,
    weekKey,
  );

  // Persist reset if date/week changed
  const rawProgress = (user as { missionProgress?: MissionProgressState }).missionProgress;
  if (!rawProgress || rawProgress.dateKey !== todayKey || rawProgress.weekKey !== weekKey) {
    await db
      .update(users)
      .set({ missionProgress: progress, updatedAt: new Date() })
      .where(eq(users.uid, uid));
  }

  const missions = MISSIONS_CATALOG.map((m) => {
    const current = Math.min(m.target, progress.stats[m.statKey] ?? 0);
    const claimed = progress.claimedIds.includes(m.id);
    return {
      ...m,
      progress: current,
      completed: current >= m.target,
      claimed,
    };
  });

  // Compute seconds left until UTC midnight for daily countdown
  const now = new Date();
  const nextMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
  );
  const secondsUntilDailyReset = Math.max(0, Math.floor((nextMidnight - now.getTime()) / 1000));

  return { missions, secondsUntilDailyReset };
}

export async function claimMissionReward(uid: string, missionId: string) {
  const def = MISSIONS_CATALOG.find((m) => m.id === missionId);
  if (!def) throw new Error('Misión no encontrada');

  const user = await getUserByUid(uid);
  if (!user) throw new Error('Usuario no encontrado');

  const progress = normalizeMissionProgress(
    (user as { missionProgress?: MissionProgressState }).missionProgress,
  );
  if (progress.claimedIds.includes(missionId)) {
    throw new Error('Esta misión ya fue reclamada.');
  }

  const currentVal = progress.stats[def.statKey] ?? 0;
  if (currentVal < def.target) {
    throw new Error('Todavía no completas esta misión.');
  }

  const nextProgress: MissionProgressState = {
    ...progress,
    claimedIds: [...progress.claimedIds, missionId],
  };

  const nextXp = user.xp + def.rewardXp;
  const [updated] = await db
    .update(users)
    .set({
      coins: user.coins + def.rewardCoins,
      xp: nextXp,
      level: getLevelFromXp(nextXp),
      missionProgress: nextProgress,
      updatedAt: new Date(),
    })
    .where(eq(users.uid, uid))
    .returning();

  const missionState = await getUserMissions(uid);
  return {
    rewardCoins: def.rewardCoins,
    rewardXp: def.rewardXp,
    user: sanitizeUserRecord(updated),
    missions: missionState?.missions || [],
  };
}

// ============================================================================
// Centro Social: Jugadores, Presencia y Amigos
// ============================================================================

export async function searchSocialPlayers(params: {
  viewerUid: string;
  query?: string;
  onlineUids: Set<string>;
  onlineOnly?: boolean;
  sort?: 'famous' | 'recent' | 'elo';
  limit?: number;
}) {
  const q = (params.query || '').trim();
  const limit = Math.min(60, Math.max(1, params.limit ?? 32));

  const whereExpr = q
    ? and(
        eq(users.isBanned, false),
        ne(users.uid, params.viewerUid),
        or(ilike(users.displayName, `%${q}%`), ilike(users.username, `%${q}%`)),
      )
    : and(eq(users.isBanned, false), ne(users.uid, params.viewerUid));

  const orderExpr =
    params.sort === 'famous'
      ? [desc(users.wins), desc(users.elo)]
      : params.sort === 'elo'
        ? [desc(users.elo), desc(users.level)]
        : [desc(users.updatedAt), desc(users.level)];

  const rows = await db
    .select({
      uid: users.uid,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      level: users.level,
      elo: users.elo,
      rankTier: users.rankTier,
      wins: users.wins,
      losses: users.losses,
      coins: users.coins,
      activeSkin: users.activeSkin,
    })
    .from(users)
    .where(whereExpr)
    .orderBy(...orderExpr)
    .limit(limit * 2);

  const relRows = await db
    .select()
    .from(friendships)
    .where(
      or(
        eq(friendships.requesterUid, params.viewerUid),
        eq(friendships.addresseeUid, params.viewerUid),
      ),
    );

  const relationByUid = new Map<string, 'friends' | 'pending_sent' | 'pending_received'>();
  for (const r of relRows) {
    const otherUid = r.requesterUid === params.viewerUid ? r.addresseeUid : r.requesterUid;
    if (r.status === 'accepted') {
      relationByUid.set(otherUid, 'friends');
    } else if (r.requesterUid === params.viewerUid) {
      relationByUid.set(otherUid, 'pending_sent');
    } else {
      relationByUid.set(otherUid, 'pending_received');
    }
  }

  const mapped = rows.map((p) => ({
    ...p,
    isOnline: params.onlineUids.has(p.uid),
    friendStatus: relationByUid.get(p.uid) ?? 'none',
  }));

  const filtered = params.onlineOnly ? mapped.filter((p) => p.isOnline) : mapped;
  return filtered.slice(0, limit);
}

export async function listUserFriendships(uid: string, onlineUids: Set<string>) {
  const relRows = await db
    .select()
    .from(friendships)
    .where(or(eq(friendships.requesterUid, uid), eq(friendships.addresseeUid, uid)))
    .orderBy(desc(friendships.updatedAt));

  if (relRows.length === 0) {
    return { friends: [], incomingRequests: [], outgoingRequests: [] };
  }

  const otherUids = Array.from(
    new Set(relRows.map((r) => (r.requesterUid === uid ? r.addresseeUid : r.requesterUid))),
  );

  const profileRows = await db
    .select({
      uid: users.uid,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      level: users.level,
      elo: users.elo,
      rankTier: users.rankTier,
      wins: users.wins,
      losses: users.losses,
      coins: users.coins,
    })
    .from(users)
    .where(sql`${users.uid} IN (${sql.join(otherUids.map((id) => sql`${id}`), sql`, `)})`);

  const profileMap = new Map(profileRows.map((p) => [p.uid, p]));
  const friends: any[] = [];
  const incomingRequests: any[] = [];
  const outgoingRequests: any[] = [];

  for (const r of relRows) {
    const otherUid = r.requesterUid === uid ? r.addresseeUid : r.requesterUid;
    const profile = profileMap.get(otherUid);
    if (!profile) continue;
    const item = {
      friendshipId: r.id,
      ...profile,
      isOnline: onlineUids.has(otherUid),
      createdAt: r.createdAt,
    };
    if (r.status === 'accepted') {
      friends.push(item);
    } else if (r.addresseeUid === uid) {
      incomingRequests.push(item);
    } else {
      outgoingRequests.push(item);
    }
  }

  return { friends, incomingRequests, outgoingRequests };
}

export async function sendFriendRequest(requesterUid: string, targetUid: string) {
  if (!targetUid || requesterUid === targetUid) {
    throw new Error('Jugador inválido para solicitud de amistad.');
  }
  const target = await getPublicPlayerProfile(targetUid);
  if (!target) throw new Error('Jugador no encontrado.');

  const existing = await db
    .select()
    .from(friendships)
    .where(
      or(
        and(eq(friendships.requesterUid, requesterUid), eq(friendships.addresseeUid, targetUid)),
        and(eq(friendships.requesterUid, targetUid), eq(friendships.addresseeUid, requesterUid)),
      ),
    )
    .limit(1);

  if (existing.length > 0) {
    const rel = existing[0];
    if (rel.status === 'accepted') {
      return { status: 'friends', friendship: rel };
    }
    if (rel.requesterUid === targetUid) {
      // Mutual request: auto-accept!
      const [accepted] = await db
        .update(friendships)
        .set({ status: 'accepted', updatedAt: new Date() })
        .where(eq(friendships.id, rel.id))
        .returning();
      return { status: 'friends', friendship: accepted };
    }
    return { status: 'pending_sent', friendship: rel };
  }

  const [created] = await db
    .insert(friendships)
    .values({
      requesterUid,
      addresseeUid: targetUid,
      status: 'pending',
    })
    .returning();

  return { status: 'pending_sent', friendship: created };
}

export async function respondFriendRequest(
  viewerUid: string,
  requesterUid: string,
  action: 'accept' | 'decline',
) {
  const existing = await db
    .select()
    .from(friendships)
    .where(
      and(
        eq(friendships.requesterUid, requesterUid),
        eq(friendships.addresseeUid, viewerUid),
        eq(friendships.status, 'pending'),
      ),
    )
    .limit(1);

  if (existing.length === 0) {
    throw new Error('Solicitud de amistad no encontrada.');
  }

  if (action === 'decline') {
    await db.delete(friendships).where(eq(friendships.id, existing[0].id));
    return { status: 'declined' };
  }

  const [accepted] = await db
    .update(friendships)
    .set({ status: 'accepted', updatedAt: new Date() })
    .where(eq(friendships.id, existing[0].id))
    .returning();

  return { status: 'accepted', friendship: accepted };
}

export async function removeFriendship(viewerUid: string, targetUid: string) {
  await db
    .delete(friendships)
    .where(
      or(
        and(eq(friendships.requesterUid, viewerUid), eq(friendships.addresseeUid, targetUid)),
        and(eq(friendships.requesterUid, targetUid), eq(friendships.addresseeUid, viewerUid)),
      ),
    );
  return { ok: true };
}

// ============================================================================
// Chat Global y Privado
// ============================================================================

export async function listGlobalChatMessages(limit = 50) {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.channelType, 'global'))
    .orderBy(desc(chatMessages.createdAt))
    .limit(limit);
  return rows.reverse();
}

export async function insertGlobalChatMessage(params: {
  senderUid: string;
  senderName: string;
  senderAvatar: string;
  senderLevel: number;
  text: string;
}) {
  const cleanText = params.text.trim().slice(0, 320);
  if (!cleanText) throw new Error('Escribe un mensaje antes de enviar.');
  const [inserted] = await db
    .insert(chatMessages)
    .values({
      channelType: 'global',
      senderUid: params.senderUid,
      senderName: params.senderName,
      senderAvatar: params.senderAvatar,
      senderLevel: params.senderLevel,
      recipientUid: null,
      text: cleanText,
    })
    .returning();
  return inserted;
}

export async function listPrivateChatMessages(viewerUid: string, peerUid: string, limit = 60) {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.channelType, 'private'),
        or(
          and(eq(chatMessages.senderUid, viewerUid), eq(chatMessages.recipientUid, peerUid)),
          and(eq(chatMessages.senderUid, peerUid), eq(chatMessages.recipientUid, viewerUid)),
        ),
      ),
    )
    .orderBy(desc(chatMessages.createdAt))
    .limit(limit);
  return rows.reverse();
}

export async function insertPrivateChatMessage(params: {
  senderUid: string;
  senderName: string;
  senderAvatar: string;
  senderLevel: number;
  recipientUid: string;
  text: string;
}) {
  const cleanText = params.text.trim().slice(0, 400);
  if (!cleanText) throw new Error('Escribe un mensaje antes de enviar.');
  if (params.senderUid === params.recipientUid) {
    throw new Error('No puedes enviarte un mensaje privado a ti mismo.');
  }
  const recipient = await getPublicPlayerProfile(params.recipientUid);
  if (!recipient) throw new Error('Destinatario no encontrado.');

  const [inserted] = await db
    .insert(chatMessages)
    .values({
      channelType: 'private',
      senderUid: params.senderUid,
      senderName: params.senderName,
      senderAvatar: params.senderAvatar,
      senderLevel: params.senderLevel,
      recipientUid: params.recipientUid,
      text: cleanText,
    })
    .returning();
  return inserted;
}

export async function listPrivateConversations(viewerUid: string, onlineUids: Set<string>) {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.channelType, 'private'),
        or(eq(chatMessages.senderUid, viewerUid), eq(chatMessages.recipientUid, viewerUid)),
      ),
    )
    .orderBy(desc(chatMessages.createdAt))
    .limit(120);

  const latestByPeer = new Map<string, (typeof rows)[number]>();
  for (const m of rows) {
    const peerUid = m.senderUid === viewerUid ? m.recipientUid : m.senderUid;
    if (!peerUid || latestByPeer.has(peerUid)) continue;
    latestByPeer.set(peerUid, m);
  }

  const peerUids = Array.from(latestByPeer.keys());
  if (peerUids.length === 0) return [];

  const profileRows = await db
    .select({
      uid: users.uid,
      username: users.username,
      displayName: users.displayName,
      avatarUrl: users.avatarUrl,
      level: users.level,
      rankTier: users.rankTier,
    })
    .from(users)
    .where(sql`${users.uid} IN (${sql.join(peerUids.map((id) => sql`${id}`), sql`, `)})`);

  const profileMap = new Map(profileRows.map((p) => [p.uid, p]));

  return peerUids
    .map((peerUid) => {
      const peer = profileMap.get(peerUid);
      const last = latestByPeer.get(peerUid)!;
      if (!peer) return null;
      return {
        ...peer,
        isOnline: onlineUids.has(peerUid),
        lastMessage: last.text,
        lastSenderUid: last.senderUid,
        lastMessageAt: last.createdAt,
      };
    })
    .filter(Boolean);
}

// ============================================================================
// Noticias y Avisos del Administrador
// ============================================================================

export async function listClubNews(limit = 20) {
  return db
    .select()
    .from(clubNews)
    .orderBy(desc(clubNews.createdAt), desc(clubNews.id))
    .limit(limit);
}

export async function createClubNews(params: {
  title: string;
  body: string;
  authorUid: string;
  authorName: string;
}) {
  const cleanTitle = params.title.trim().slice(0, 90);
  const cleanBody = params.body.trim().slice(0, 800);
  if (cleanTitle.length < 3) {
    throw new Error('El título debe tener al menos 3 caracteres.');
  }
  if (cleanBody.length < 3) {
    throw new Error('El contenido de la noticia debe tener al menos 3 caracteres.');
  }

  const [created] = await db
    .insert(clubNews)
    .values({
      title: cleanTitle,
      body: cleanBody,
      authorUid: params.authorUid,
      authorName: params.authorName.trim().slice(0, 40) || 'Admin Imperial',
    })
    .returning();
  return created;
}

export async function deleteClubNews(id: number) {
  const deleted = await db.delete(clubNews).where(eq(clubNews.id, id)).returning({ id: clubNews.id });
  return deleted.length > 0;
}


