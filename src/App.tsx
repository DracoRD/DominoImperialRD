import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy,
  Eye,
  Lock,
  Megaphone,
  MessageCircle,
  Mic,
  MicOff,
  Pause,
  PhoneOff,
  Radio,
  RotateCcw,
  Sparkles,
  Swords,
  Trophy,
  User,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import ChatHubModal, { ChatMessageItem, FriendQuickItem } from './components/ChatHubModal';
import ClubLobbyHub, { ClubHubTab, FriendRecord } from './components/ClubLobbyHub';
import DominoTable2D, { DominoTable2DHandle, PlayOriginHint } from './components/DominoTable2D';
import DominoTileButton, { RealisticDominoFace } from './components/DominoTileButton';
import LobbyModals, { ActiveModalTab, UserProfile } from './components/LobbyModals';
import {
  type ClubNewsItem,
  DominicanRulesModal,
  InboxModal,
  InboxRoomInvite,
  WelcomeCalendarModal,
  WelcomeStatus,
} from './components/WelcomeCalendarModal';
import { useVoiceChat } from './hooks/useVoiceChat';
import { getSkinSpec, GAME_RULE_VARIANTS } from './game/catalog';
import { soundEngine } from './audio/soundEngine';
import {
  BoardSide,
  computeLevelProgress,
  DominoMatchState,
  DominoTile,
  GameMode,
  getValidSides,
  hasAnyValidMove,
  RoomVisibility,
  RuleVariant,
} from './game/dominoEngine';

type GameShellState = 'title' | 'playing' | 'paused' | 'gameover';

export interface ConnectRoomOptions {
  mode: GameMode;
  ruleVariant?: RuleVariant;
  visibility?: RoomVisibility;
  playerCount: 2 | 3 | 4;
  teamMode?: boolean;
  roomCode?: string;
  joinOnly?: boolean;
  autoStart: boolean;
  matchmaking?: boolean;
  tournamentId?: number;
  title?: string;
  targetScore?: number;
  anteCoins?: number;
}

interface RoomSnapshot {
  roomCode: string;
  title: string;
  mode: GameMode;
  ruleVariant?: RuleVariant;
  visibility?: RoomVisibility;
  playerCount: 2 | 3 | 4;
  teamMode?: boolean;
  targetScore: number;
  anteCoins: number;
  hostUid: string;
  hostName?: string;
  tournamentId?: number;
  tableEnded?: boolean;
  isSpectator?: boolean;
  spectatorCount?: number;
  seats: Array<{
    seat: number;
    uid: string;
    displayName: string;
    avatarUrl: string;
    isBot: boolean;
    connected: boolean;
    disconnectDeadlineMs?: number | null;
    elo: number;
    rankTier: string;
    level: number;
    activeSkin: string;
    voiceActive?: boolean;
    voiceMuted?: boolean;
  }>;
  match: (DominoMatchState & { boneyardCount?: number }) | null;
}

interface MatchmakingQueuedPlayer {
  uid: string;
  displayName: string;
  avatarUrl?: string;
  elo: number;
  rankTier: string;
  level: number;
  joinedAt: number;
}

interface MatchmakingState {
  mode: 'casual' | 'ranked';
  ruleVariant: RuleVariant;
  playerCount: 2 | 3 | 4;
  teamMode: boolean;
  targetScore: number;
  anteCoins: number;
  neededPlayers: number;
  queuedPlayers: MatchmakingQueuedPlayer[];
  startedAt: number;
}

const AUTH_TOKEN_STORAGE_KEY = 'domino_imperial_session_v1';
const SEEN_NEWS_ID_KEY = 'domino_imperial_seen_news_id';
const DISMISSED_NEWS_ID_KEY = 'domino_imperial_dismissed_news_id';

const DEFAULT_GUEST: UserProfile = {
  uid: 'pending_user',
  username: '',
  email: '',
  displayName: 'Jugador',
  avatarUrl: '',
  coins: 1500,
  xp: 0,
  level: 1,
  elo: 1000,
  rankTier: 'Bronce',
  wins: 0,
  losses: 0,
  streak: 0,
  bestStreak: 0,
  tournamentsWon: 0,
  activeSkin: 'ivory_classic',
  unlockedSkins: ['ivory_classic'],
  activeTableTheme: 'emerald_mahogany',
  unlockedThemes: ['emerald_mahogany'],
  lastDailyClaim: '',
};

interface InspectedPlayerProfile {
  uid: string;
  username?: string | null;
  displayName: string;
  avatarUrl?: string;
  isBot?: boolean;
  elo: number;
  rankTier: string;
  level: number;
  coins?: number;
  wins?: number;
  losses?: number;
  streak?: number;
  bestStreak?: number;
  tournamentsWon?: number;
  activeSkin?: string;
  loading?: boolean;
}

const QUICK_EMOTES = ['¡Dominó!', '¡Buena!', '¡Capicúa!', '¡Trancado!'];

export default function App() {
  const [shellState, setShellState] = useState<GameShellState>('title');
  const [user, setUser] = useState<UserProfile>(DEFAULT_GUEST);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  // Login / Register Gate States
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authUsername, setAuthUsername] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [pendingInviteRoomCode, setPendingInviteRoomCode] = useState<string | null>(null);
  const [inspectedPlayer, setInspectedPlayer] = useState<InspectedPlayerProfile | null>(null);

  const [quickMode, setQuickMode] = useState<GameMode>('casual');
  const [quickRuleVariant, setQuickRuleVariant] = useState<RuleVariant>('classic');
  const [quickPlayers, setQuickPlayers] = useState<2 | 3 | 4>(4);
  const [quickTeamMode, setQuickTeamMode] = useState<boolean>(true);
  const [quickTargetScore, setQuickTargetScore] = useState<number>(100);
  const [quickStakeCoins, setQuickStakeCoins] = useState<number>(500);
  const [roomsVersion, setRoomsVersion] = useState<number>(0);
  const [tournamentsVersion, setTournamentsVersion] = useState<number>(0);
  const [hubTab, setHubTab] = useState<ClubHubTab>('inicio');
  const [modalTab, setModalTab] = useState<ActiveModalTab>(null);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [welcomeStatus, setWelcomeStatus] = useState<WelcomeStatus | null>(null);
  const [welcomeBusy, setWelcomeBusy] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInitialTab, setChatInitialTab] = useState<'global' | 'private'>('global');
  const [chatInitialPeer, setChatInitialPeer] = useState<FriendQuickItem | null>(null);
  const [globalMessages, setGlobalMessages] = useState<ChatMessageItem[]>([]);
  const [privateMessagesByPeer, setPrivateMessagesByPeer] = useState<
    Record<string, ChatMessageItem[]>
  >({});
  const [unreadChatsCount, setUnreadChatsCount] = useState(0);
  const [onlineCount, setOnlineCount] = useState(1);
  const [friendsList, setFriendsList] = useState<FriendRecord[]>([]);
  const [incomingFriendRequests, setIncomingFriendRequests] = useState<FriendRecord[]>([]);
  const [roomInvites, setRoomInvites] = useState<InboxRoomInvite[]>([]);
  const [clubNews, setClubNews] = useState<ClubNewsItem[]>([]);
  const [seenNewsId, setSeenNewsId] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(SEEN_NEWS_ID_KEY) || 0) || 0;
    } catch {
      return 0;
    }
  });
  const [dismissedNewsId, setDismissedNewsId] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(DISMISSED_NEWS_ID_KEY) || 0) || 0;
    } catch {
      return 0;
    }
  });
  const [liveNewsAlert, setLiveNewsAlert] = useState<ClubNewsItem | null>(null);
  const [activeReconnectRoom, setActiveReconnectRoom] = useState<{
    roomCode: string;
    title: string;
    deadlineMs: number;
  } | null>(null);
  const [connectionLostBanner, setConnectionLostBanner] = useState<{
    roomCode: string;
    deadlineMs: number;
  } | null>(null);
  const [eventInviteAlert, setEventInviteAlert] = useState<{
    id: number;
    code: string;
    name: string;
    tier: string;
    entryFee: number;
    prizePool: number;
    maxPlayers: number;
    startsAt: string;
  } | null>(null);
  const [eventRespondBusy, setEventRespondBusy] = useState(false);
  const [liveClockMs, setLiveClockMs] = useState(() => Date.now());

  const [matchmakingState, setMatchmakingState] = useState<MatchmakingState | null>(null);
  const [matchmakingElapsedSec, setMatchmakingElapsedSec] = useState(0);

  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [selectedTileId, setSelectedTileId] = useState<string | null>(null);
  const [hoveredTileId, setHoveredTileId] = useState<string | null>(null);
  const [playOriginHint, setPlayOriginHint] = useState<PlayOriginHint | null>(null);
  const [dragState, setDragState] = useState<{
    tile: DominoTile;
    x: number;
    y: number;
    width: number;
    height: number;
    hoverSide: BoardSide | null;
  } | null>(null);
  const [muted, setMuted] = useState(false);
  const [toastText, setToastText] = useState<string | null>(null);
  const [emoteBanner, setEmoteBanner] = useState<{ name: string; text: string } | null>(null);
  const [matchRewardSummary, setMatchRewardSummary] = useState<{
    coinDelta: number;
    xpDelta: number;
    eloDelta: number;
  } | null>(null);

  const tableRef = useRef<DominoTable2DHandle | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const clubWsRef = useRef<WebSocket | null>(null);
  const manualExitRef = useRef(false);
  const roomRef = useRef<RoomSnapshot | null>(null);
  roomRef.current = room;
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const userRef = useRef(user);
  userRef.current = user;
  const idTokenRef = useRef(idToken);
  idTokenRef.current = idToken;
  const adminTokenRef = useRef(adminToken);
  adminTokenRef.current = adminToken;

  const voice = useVoiceChat({
    wsRef,
    myUid: user.uid,
    seats: room?.seats || [],
  });
  const handleVoiceSignalRef = useRef(voice.handleSignalMessage);
  handleVoiceSignalRef.current = voice.handleSignalMessage;

  // Sync document.body.dataset.state
  useEffect(() => {
    document.body.dataset.state = shellState;
  }, [shellState]);

  useEffect(() => {
    if (!matchmakingState) {
      setMatchmakingElapsedSec(0);
      return;
    }
    const updateElapsed = () => {
      setMatchmakingElapsedSec(Math.max(0, Math.floor((Date.now() - matchmakingState.startedAt) / 1000)));
    };
    updateElapsed();
    const timer = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(timer);
  }, [matchmakingState?.startedAt]);

  const hasDisconnectedSeat = Boolean(
    room?.seats.some((s) => !s.isBot && !s.connected && s.disconnectDeadlineMs),
  );

  // 1-second live clock when reconnect countdown or event pre-start alert is visible
  useEffect(() => {
    if (!activeReconnectRoom && !connectionLostBanner && !eventInviteAlert && !hasDisconnectedSeat) {
      return;
    }
    setLiveClockMs(Date.now());
    const timer = window.setInterval(() => {
      const now = Date.now();
      setLiveClockMs(now);
      setActiveReconnectRoom((curr) => (curr && curr.deadlineMs <= now ? null : curr));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [Boolean(activeReconnectRoom), Boolean(connectionLostBanner), Boolean(eventInviteAlert), hasDisconnectedSeat]);

  const showToast = useCallback((msg: string) => {
    setToastText(msg);
    setTimeout(() => {
      setToastText((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const handleForcedBan = useCallback((banMessage?: string) => {
    try {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
    wsRef.current?.close();
    wsRef.current = null;
    clubWsRef.current?.close();
    clubWsRef.current = null;
    setRoom(null);
    setMatchmakingState(null);
    setModalTab(null);
    setWelcomeOpen(false);
    setChatOpen(false);
    setInboxOpen(false);
    setRulesOpen(false);
    setInspectedPlayer(null);
    setShellState('title');
    setUser(DEFAULT_GUEST);
    setIsAuthenticated(false);
    setIdToken(null);
    setAdminToken(null);
    setAuthMode('login');
    setAuthError(banMessage || 'Tu cuenta ha sido baneada por un administrador.');
  }, []);

  // Validate saved username/password session token on load
  useEffect(() => {
    let cancelled = false;
    async function restoreSession() {
      let savedToken: string | null = null;
      try {
        savedToken = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
      } catch {
        savedToken = null;
      }

      if (!savedToken) {
        if (!cancelled) setAuthChecked(true);
        return;
      }

      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${savedToken}` },
        });
        const data = await res.json();
        if (!cancelled && res.ok && data.user) {
          setUser(data.user);
          setIdToken(savedToken);
          setIsAuthenticated(true);
        } else {
          try {
            localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
      } catch {
        // Keep unauthenticated on transient network error
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    }

    restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const cleanUsername = authUsername.trim();
    if (cleanUsername.length < 3) {
      setAuthError('El usuario debe tener al menos 3 caracteres.');
      return;
    }
    if (authPassword.length < 6) {
      setAuthError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (authMode === 'register' && authPassword !== authConfirmPassword) {
      setAuthError('Las contraseñas no coinciden.');
      return;
    }

    setAuthBusy(true);
    try {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body =
        authMode === 'register'
          ? {
              username: cleanUsername,
              password: authPassword,
              displayName: authDisplayName.trim() || cleanUsername,
            }
          : {
              username: cleanUsername,
              password: authPassword,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || !data.token || !data.user) {
        setAuthError(data.error || 'No se pudo iniciar sesión.');
        return;
      }

      try {
        localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, data.token);
      } catch {
        // ignore storage quota errors
      }
      setUser(data.user);
      setIdToken(data.token);
      setIsAuthenticated(true);
      setAuthPassword('');
      setAuthConfirmPassword('');
      showToast(
        authMode === 'register'
          ? `¡Bienvenido al club, ${data.user.displayName}!`
          : `Sesión iniciada como ${data.user.displayName}`,
      );
    } catch {
      setAuthError('Error de conexión con el servidor.');
    } finally {
      setAuthBusy(false);
    }
  };

  const refreshFriends = useCallback(async () => {
    const tok = idTokenRef.current;
    if (!tok) return;
    try {
      const res = await fetch('/api/social/friends', {
        headers: { Authorization: `Bearer ${tok}` },
      });
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data.friends)) setFriendsList(data.friends);
        if (Array.isArray(data.incomingRequests)) setIncomingFriendRequests(data.incomingRequests);
        if (typeof data.onlineCount === 'number') setOnlineCount(data.onlineCount);
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshNews = useCallback(async () => {
    try {
      const res = await fetch('/api/news');
      const data = await res.json();
      if (res.ok && Array.isArray(data.news)) {
        setClubNews(data.news);
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshWelcomeAndChat = useCallback(async () => {
    const tok = idTokenRef.current;
    if (!tok) return;
    try {
      const [wRes, gRes, nRes] = await Promise.all([
        fetch('/api/rewards/welcome', { headers: { Authorization: `Bearer ${tok}` } }),
        fetch('/api/chat/global', { headers: { Authorization: `Bearer ${tok}` } }),
        fetch('/api/news'),
      ]);
      const wData = await wRes.json();
      const gData = await gRes.json();
      const nData = await nRes.json();
      if (wRes.ok && wData.rewards) setWelcomeStatus(wData);
      if (gRes.ok && Array.isArray(gData.messages)) setGlobalMessages(gData.messages);
      if (nRes.ok && Array.isArray(nData.news)) setClubNews(nData.news);
    } catch {
      // ignore
    }
  }, []);

  // Live Club WebSocket for presence, global/private chat, friend requests, and room invites
  useEffect(() => {
    if (!isAuthenticated || !idToken) {
      clubWsRef.current?.close();
      clubWsRef.current = null;
      return;
    }

    refreshFriends();
    refreshWelcomeAndChat();

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    clubWsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'club_connect', idToken }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'club_presence' && typeof msg.onlineCount === 'number') {
          setOnlineCount(msg.onlineCount);
        } else if (msg.type === 'chat_global_message' && msg.message) {
          setGlobalMessages((prev) =>
            prev.some((m) => m.id === msg.message.id) ? prev : [...prev.slice(-79), msg.message],
          );
        } else if (msg.type === 'chat_private_message' && msg.message) {
          const m = msg.message as ChatMessageItem;
          const peerUid = m.senderUid === userRef.current.uid ? m.recipientUid : m.senderUid;
          if (!peerUid) return;
          setPrivateMessagesByPeer((prev) => {
            const existing = prev[peerUid] || [];
            if (existing.some((x) => x.id === m.id)) return prev;
            return { ...prev, [peerUid]: [...existing, m] };
          });
          if (m.senderUid !== userRef.current.uid && !chatOpenRef.current) {
            setUnreadChatsCount((c) => c + 1);
            showToast(`Mensaje privado de ${m.senderName}`);
          }
        } else if (msg.type === 'friend_event') {
          refreshFriends();
          if (msg.action === 'request' && msg.fromUser?.displayName) {
            showToast(`Solicitud de amistad de ${msg.fromUser.displayName}`);
          } else if (msg.action === 'accepted' && msg.fromUser?.displayName) {
            showToast(`${msg.fromUser.displayName} aceptó tu solicitud de amistad`);
          }
        } else if (msg.type === 'room_invite' && msg.roomCode && msg.fromUser) {
          const invite: InboxRoomInvite = {
            id: `${msg.roomCode}_${Date.now()}`,
            roomCode: String(msg.roomCode),
            fromName: String(msg.fromUser.displayName || 'Jugador'),
            fromUid: String(msg.fromUser.uid || ''),
            createdAt: Date.now(),
          };
          setRoomInvites((prev) => [invite, ...prev.slice(0, 9)]);
          showToast(`${invite.fromName} te invitó a la mesa ${invite.roomCode}`);
        } else if (msg.type === 'rooms_updated') {
          setRoomsVersion((v) => v + 1);
        } else if (msg.type === 'tournaments_updated') {
          setTournamentsVersion((v) => v + 1);
        } else if (msg.type === 'account_banned') {
          handleForcedBan(msg.message);
        } else if (msg.type === 'club_news' && msg.news) {
          const incoming = msg.news as ClubNewsItem;
          setClubNews((prev) =>
            prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev.slice(0, 24)],
          );
          setLiveNewsAlert(incoming);
          showToast(`Noticia del Club: ${incoming.title}`);
        } else if (msg.type === 'club_news_deleted' && typeof msg.id === 'number') {
          setClubNews((prev) => prev.filter((n) => n.id !== msg.id));
          setLiveNewsAlert((curr) => (curr?.id === msg.id ? null : curr));
        } else if (msg.type === 'active_room_reconnect' && msg.roomCode) {
          setActiveReconnectRoom({
            roomCode: String(msg.roomCode),
            title: String(msg.title || 'Partida en Curso'),
            deadlineMs: Number(msg.deadlineMs || Date.now() + 30000),
          });
        } else if (msg.type === 'active_room_cleared') {
          setActiveReconnectRoom(null);
          setConnectionLostBanner(null);
        } else if (msg.type === 'match_forfeited') {
          setActiveReconnectRoom(null);
          setConnectionLostBanner(null);
          if (msg.lostUid === userRef.current.uid) {
            showToast('Pasaron 30s sin reconectar. Perdiste la partida por abandono.');
          } else {
            showToast(`${msg.lostName || 'Tu rival'} no reconectó en 30s. ¡Ganaste!`);
          }
        } else if (msg.type === 'event_starting_soon' && msg.event) {
          setEventInviteAlert(msg.event);
          soundEngine.playCoinChime();
          showToast(`¡Evento próximo a iniciar: ${msg.event.name}!`);
        }
      } catch {
        // ignore parse errors
      }
    };

    const pingTimer = window.setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'club_ping' }));
      }
    }, 25000);

    return () => {
      window.clearInterval(pingTimer);
      ws.close();
      if (clubWsRef.current === ws) clubWsRef.current = null;
    };
  }, [isAuthenticated, idToken, refreshFriends, refreshWelcomeAndChat, showToast, handleForcedBan]);

  const handleSignOut = async () => {
    try {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
    wsRef.current?.close();
    wsRef.current = null;
    clubWsRef.current?.close();
    clubWsRef.current = null;
    setRoom(null);
    setMatchmakingState(null);
    setModalTab(null);
    setWelcomeOpen(false);
    setChatOpen(false);
    setInboxOpen(false);
    setRulesOpen(false);
    setInspectedPlayer(null);
    setShellState('title');
    setUser(DEFAULT_GUEST);
    setIsAuthenticated(false);
    setIdToken(null);
    setAdminToken(null);
    setFriendsList([]);
    setIncomingFriendRequests([]);
    setGlobalMessages([]);
    setPrivateMessagesByPeer({});
    setUnreadChatsCount(0);
    showToast('Sesión cerrada');
  };

  const handleInspectPlayer = useCallback(
    async (base: {
      uid: string;
      displayName: string;
      avatarUrl?: string;
      isBot?: boolean;
      elo: number;
      rankTier: string;
      level: number;
      activeSkin?: string;
    }) => {
      const canFetchRemote =
        !base.isBot && !base.uid.startsWith('bot_') && !base.uid.startsWith('guest_');
      setInspectedPlayer({
        uid: base.uid,
        displayName: base.displayName,
        avatarUrl: base.avatarUrl,
        isBot: base.isBot,
        elo: base.elo,
        rankTier: base.rankTier,
        level: base.level,
        activeSkin: base.activeSkin,
        loading: canFetchRemote,
      });

      if (!canFetchRemote) return;

      try {
        const res = await fetch(`/api/players/${encodeURIComponent(base.uid)}`);
        if (!res.ok) {
          setInspectedPlayer((prev) => (prev && prev.uid === base.uid ? { ...prev, loading: false } : prev));
          return;
        }
        const data = await res.json();
        if (data.player) {
          setInspectedPlayer((prev) =>
            prev && prev.uid === base.uid
              ? {
                  ...prev,
                  ...data.player,
                  isBot: false,
                  loading: false,
                }
              : prev,
          );
        }
      } catch {
        setInspectedPlayer((prev) => (prev && prev.uid === base.uid ? { ...prev, loading: false } : prev));
      }
    },
    [],
  );

  const attachRoomWsHandlers = useCallback(
    (ws: WebSocket) => {
      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'matchmaking_status') {
            setMatchmakingState((prev) => ({
              mode: msg.mode === 'ranked' ? 'ranked' : 'casual',
              ruleVariant: msg.ruleVariant ?? 'classic',
              playerCount: msg.playerCount ?? 4,
              teamMode: Boolean(msg.teamMode),
              targetScore: msg.targetScore ?? 100,
              anteCoins: msg.anteCoins ?? 75,
              neededPlayers: msg.neededPlayers ?? msg.playerCount ?? 4,
              queuedPlayers: Array.isArray(msg.queuedPlayers) ? msg.queuedPlayers : [],
              startedAt: prev?.startedAt ?? Date.now(),
            }));
          } else if (msg.type === 'matchmaking_found') {
            setMatchmakingState(null);
            setShellState('playing');
            soundEngine.playCoinChime();
          } else if (msg.type === 'matchmaking_cancelled') {
            setMatchmakingState(null);
            setShellState('title');
          } else if (msg.type === 'room_state') {
            const incomingRoom: RoomSnapshot = msg.room;
            setMatchmakingState(null);
            setActiveReconnectRoom(null);
            setConnectionLostBanner(null);
            setRoom(incomingRoom);
            if (incomingRoom.match) {
              if (incomingRoom.match.phase === 'match_end') {
                setShellState('gameover');
                if (!incomingRoom.isSpectator) {
                  const mySeat = incomingRoom.match.players.findIndex(
                    (p) => p.uid === userRef.current.uid,
                  );
                  const resolvedSeat = mySeat >= 0 ? mySeat : 0;
                  const won =
                    incomingRoom.match.teamMode && incomingRoom.match.winnerTeam !== null
                      ? incomingRoom.match.winnerTeam === (resolvedSeat % 2)
                      : incomingRoom.match.winnerSeat === resolvedSeat;
                  if (won) {
                    soundEngine.playVictoryFanfare();
                  } else {
                    soundEngine.playDefeatSting();
                  }
                }
              } else {
                setShellState((prev) => (prev === 'paused' ? 'paused' : 'playing'));
              }
            } else {
              setShellState('playing');
            }
          } else if (msg.type === 'tile_played') {
            const prefersReduced =
              typeof window !== 'undefined' &&
              window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
            const isDouble = Boolean(msg.tile?.isDouble);
            const isCapicua = Boolean(msg.capicua);
            setTimeout(() => {
              soundEngine.playTileClack(isDouble, isCapicua);
            }, prefersReduced ? 0 : 145);
          } else if (msg.type === 'player_passed') {
            soundEngine.playKnock();
          } else if (msg.type === 'player_disconnected') {
            if (msg.uid !== userRef.current.uid) {
              showToast(`${msg.displayName || 'Un jugador'} perdió conexión (30s para reconectar)`);
            }
          } else if (msg.type === 'player_reconnected') {
            if (msg.uid !== userRef.current.uid) {
              showToast(`${msg.displayName || 'Un jugador'} se reconectó a la partida`);
            }
          } else if (msg.type === 'match_forfeited') {
            setActiveReconnectRoom(null);
            setConnectionLostBanner(null);
            if (msg.lostUid === userRef.current.uid) {
              showToast('Pasaron 30s sin reconectar. Perdiste la partida.');
            } else {
              showToast(`${msg.lostName || 'Tu rival'} no reconectó en 30s. ¡Ganaste la mesa!`);
            }
          } else if (msg.type === 'pass_bonus') {
            soundEngine.playCoinChime();
            const bonusTxt = `¡PASE CORRIDO! +${msg.points || 30} pts`;
            showToast(`${msg.displayName}: ${bonusTxt}`);
            setEmoteBanner({ name: msg.displayName || 'Jugador', text: bonusTxt });
            setTimeout(() => setEmoteBanner(null), 2600);
          } else if (msg.type === 'emote') {
            setEmoteBanner({ name: msg.displayName, text: msg.text });
            setTimeout(() => setEmoteBanner(null), 2200);
          } else if (msg.type === 'match_rewards') {
            const myReward = (msg.rewards || []).find((r: any) => r.uid === userRef.current.uid);
            if (myReward) {
              setMatchRewardSummary(myReward);
              setUser((prev) => {
                const nextXp = prev.xp + myReward.xpDelta;
                const lvl = computeLevelProgress(nextXp).level;
                const nextElo = Math.max(400, prev.elo + myReward.eloDelta);
                return {
                  ...prev,
                  coins: Math.max(100, prev.coins + myReward.coinDelta),
                  xp: nextXp,
                  level: lvl,
                  elo: nextElo,
                  wins: prev.wins + (myReward.coinDelta > 0 ? 1 : 0),
                  losses: prev.losses + (myReward.coinDelta <= 0 ? 1 : 0),
                };
              });
              if (myReward.coinDelta > 0) soundEngine.playCoinChime();
            }
          } else if (
            msg.type === 'voice_peer_joined' ||
            msg.type === 'voice_peer_left' ||
            msg.type === 'rtc_offer' ||
            msg.type === 'rtc_answer' ||
            msg.type === 'rtc_ice_candidate'
          ) {
            handleVoiceSignalRef.current(msg);
          } else if (msg.type === 'account_banned') {
            handleForcedBan(msg.message);
          } else if (msg.type === 'error') {
            showToast(msg.message);
            setConnectionLostBanner(null);
            setMatchmakingState((curr) => {
              if (curr) {
                ws.close();
                return null;
              }
              return curr;
            });
          }
        } catch {
          // ignore parse error
        }
      };

      ws.onclose = () => {
        const curRoom = roomRef.current;
        if (
          !manualExitRef.current &&
          wsRef.current === ws &&
          curRoom &&
          !curRoom.isSpectator &&
          !curRoom.tableEnded &&
          curRoom.match &&
          curRoom.match.phase !== 'match_end' &&
          curRoom.match.phase !== 'waiting'
        ) {
          setConnectionLostBanner((prev) =>
            prev ?? {
              roomCode: curRoom.roomCode,
              deadlineMs: Date.now() + 30000,
            },
          );
        }
      };
    },
    [showToast, handleForcedBan],
  );

  // Connect & send to WebSocket multiplayer server (Public / Private Rooms / Tournament)
  const connectAndJoinRoom = useCallback(
    (opts: ConnectRoomOptions) => {
      manualExitRef.current = true;
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      manualExitRef.current = false;
      setMatchmakingState(null);
      setMatchRewardSummary(null);
      setSelectedTileId(null);
      setConnectionLostBanner(null);

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;
      attachRoomWsHandlers(ws);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'create_or_quick_join',
            mode: opts.mode,
            ruleVariant: opts.ruleVariant ?? 'classic',
            visibility: opts.visibility ?? (opts.mode === 'private' ? 'private' : 'public'),
            playerCount: opts.playerCount,
            teamMode: opts.teamMode,
            roomCode: opts.roomCode,
            joinOnly: opts.joinOnly,
            autoStart: opts.mode === 'tournament' ? false : opts.autoStart,
            matchmaking: opts.matchmaking,
            tournamentId: opts.tournamentId,
            title: opts.title,
            targetScore: opts.targetScore,
            anteCoins: opts.anteCoins,
            idToken: idTokenRef.current,
            player: {
              uid: userRef.current.uid,
              displayName: userRef.current.displayName,
              avatarUrl: userRef.current.avatarUrl,
              elo: userRef.current.elo,
              rankTier: userRef.current.rankTier,
              level: userRef.current.level,
              activeSkin: userRef.current.activeSkin,
            },
          }),
        );
      };
    },
    [attachRoomWsHandlers],
  );

  const handleReconnectToRoom = useCallback(
    (roomCode: string) => {
      manualExitRef.current = true;
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      manualExitRef.current = false;
      setMatchmakingState(null);
      setModalTab(null);
      setShellState('playing');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;
      attachRoomWsHandlers(ws);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'reconnect_room',
            roomCode,
            idToken: idTokenRef.current,
            player: {
              uid: userRef.current.uid,
              displayName: userRef.current.displayName,
            },
          }),
        );
      };
    },
    [attachRoomWsHandlers],
  );

  // Automatic background reconnect attempts when connection drops unexpectedly
  useEffect(() => {
    if (!connectionLostBanner) return;
    const { roomCode, deadlineMs } = connectionLostBanner;
    const retryTimer = window.setInterval(() => {
      if (Date.now() >= deadlineMs) {
        window.clearInterval(retryTimer);
        return;
      }
      const state = wsRef.current?.readyState;
      if (!wsRef.current || (state !== WebSocket.OPEN && state !== WebSocket.CONNECTING)) {
        handleReconnectToRoom(roomCode);
      }
    }, 2500);
    return () => window.clearInterval(retryTimer);
  }, [connectionLostBanner?.roomCode, connectionLostBanner?.deadlineMs, handleReconnectToRoom]);

  const handleSpectateRoom = useCallback(
    (roomCode: string) => {
      manualExitRef.current = true;
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      manualExitRef.current = false;
      setMatchmakingState(null);
      setMatchRewardSummary(null);
      setSelectedTileId(null);
      setModalTab(null);
      setShellState('playing');

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;
      attachRoomWsHandlers(ws);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'spectate_room',
            roomCode,
            adminToken: adminTokenRef.current,
            idToken: idTokenRef.current,
          }),
        );
      };
    },
    [attachRoomWsHandlers],
  );

  // Real-Player-Only Matchmaking Queue Search (Clásica or Clasificatoria)
  const handleStartQuickMatch = useCallback(
    (modeOverride?: GameMode) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      const chosenMode: 'casual' | 'ranked' =
        (modeOverride ?? quickMode) === 'ranked' ? 'ranked' : 'casual';
      setQuickMode(chosenMode);
      setModalTab(null);
      setMatchRewardSummary(null);
      setSelectedTileId(null);

      const teamMode = quickPlayers === 4 ? quickTeamMode : false;

      manualExitRef.current = true;
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
      manualExitRef.current = false;

      setMatchmakingState({
        mode: chosenMode,
        ruleVariant: quickRuleVariant,
        playerCount: quickPlayers,
        teamMode,
        targetScore: quickTargetScore,
        anteCoins: quickStakeCoins,
        neededPlayers: quickPlayers,
        queuedPlayers: [
          {
            uid: userRef.current.uid,
            displayName: userRef.current.displayName,
            avatarUrl: userRef.current.avatarUrl,
            elo: userRef.current.elo,
            rankTier: userRef.current.rankTier,
            level: userRef.current.level,
            joinedAt: Date.now(),
          },
        ],
        startedAt: Date.now(),
      });

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;
      attachRoomWsHandlers(ws);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'join_matchmaking',
            mode: chosenMode,
            ruleVariant: quickRuleVariant,
            playerCount: quickPlayers,
            teamMode,
            targetScore: quickTargetScore,
            anteCoins: quickStakeCoins,
            idToken: idTokenRef.current,
            player: {
              uid: userRef.current.uid,
              displayName: userRef.current.displayName,
              avatarUrl: userRef.current.avatarUrl,
              elo: userRef.current.elo,
              rankTier: userRef.current.rankTier,
              level: userRef.current.level,
              activeSkin: userRef.current.activeSkin,
            },
          }),
        );
      };
    },
    [
      attachRoomWsHandlers,
      quickMode,
      quickRuleVariant,
      quickPlayers,
      quickTeamMode,
      quickTargetScore,
      quickStakeCoins,
    ],
  );

  const handleCancelMatchmaking = useCallback(() => {
    manualExitRef.current = true;
    if (wsRef.current) {
      if (wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'cancel_matchmaking' }));
      }
      wsRef.current.close();
      wsRef.current = null;
    }
    setMatchmakingState(null);
    setShellState('title');
  }, []);

  const handleCreateFriendsRoom = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setModalTab(null);
    setShellState('playing');
    connectAndJoinRoom({
      mode: 'private',
      ruleVariant: quickRuleVariant,
      visibility: 'private',
      playerCount: quickPlayers,
      teamMode: quickPlayers === 4 ? quickTeamMode : false,
      autoStart: false,
      title:
        quickPlayers === 4 && quickTeamMode
          ? 'Parejas 2v2 Privada'
          : quickPlayers === 3
            ? 'Mesa 3J Privada'
            : 'Sala Privada',
      targetScore: quickTargetScore,
    });
  }, [connectAndJoinRoom, quickRuleVariant, quickPlayers, quickTeamMode, quickTargetScore]);

  const handlePrivateMessagesLoaded = useCallback((peerUid: string, msgs: ChatMessageItem[]) => {
    setPrivateMessagesByPeer((prev) => ({ ...prev, [peerUid]: msgs }));
  }, []);

  const handleCopyInviteLink = useCallback(
    async (roomCode: string) => {
      const url = `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`;
      try {
        await navigator.clipboard.writeText(url);
        showToast(`Enlace copiado: ${roomCode}`);
      } catch {
        showToast(`Código de sala: ${roomCode}`);
      }
    },
    [showToast],
  );

  // Capture ?room=DOM-XXXX invite on mount; auto-join once authenticated
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinRoomCode = params.get('room')?.trim().toUpperCase();
    if (joinRoomCode) {
      setPendingInviteRoomCode(joinRoomCode);
    }
    return () => {
      wsRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !pendingInviteRoomCode) return;
    const code = pendingInviteRoomCode;
    setPendingInviteRoomCode(null);
    setShellState('playing');
    connectAndJoinRoom({
      mode: 'casual',
      playerCount: 4,
      roomCode: code,
      autoStart: false,
    });
  }, [isAuthenticated, pendingInviteRoomCode, connectAndJoinRoom]);

  // Keyboard shortcuts: Enter/Space on Inicio when no modal/input focused; Esc/P pause; M mute
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (matchmakingState && e.key === 'Escape') {
        e.preventDefault();
        handleCancelMatchmaking();
        return;
      }
      if (
        isAuthenticated &&
        shellState === 'title' &&
        hubTab === 'inicio' &&
        !matchmakingState &&
        !modalTab &&
        !welcomeOpen &&
        !rulesOpen &&
        !inboxOpen &&
        !chatOpen &&
        !inspectedPlayer &&
        (e.key === 'Enter' || e.key === ' ')
      ) {
        e.preventDefault();
        handleStartQuickMatch();
        return;
      }
      if ((shellState === 'playing' || shellState === 'paused') && (e.key === 'Escape' || e.key.toLowerCase() === 'p')) {
        e.preventDefault();
        setShellState((s) => (s === 'playing' ? 'paused' : 'playing'));
        return;
      }
      if (e.key.toLowerCase() === 'm') {
        setMuted((prev) => {
          const next = !prev;
          soundEngine.setMuted(next);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isAuthenticated,
    shellState,
    hubTab,
    matchmakingState,
    modalTab,
    welcomeOpen,
    rulesOpen,
    inboxOpen,
    chatOpen,
    inspectedPlayer,
    handleStartQuickMatch,
    handleCancelMatchmaking,
  ]);

  const match = room?.match ?? null;
  const isSpectator = Boolean(room?.isSpectator);
  const mySeatIndex = useMemo(() => {
    if (!match) return 0;
    if (isSpectator) return 0;
    const idx = match.players.findIndex((p) => p.uid === user.uid);
    return idx >= 0 ? idx : 0;
  }, [match, user.uid, isSpectator]);

  const myPlayer = match?.players[mySeatIndex] ?? null;
  const isMyTurn = Boolean(
    !isSpectator && match && match.phase === 'playing' && match.currentTurnSeat === mySeatIndex,
  );
  const boneyardCount = match?.boneyardCount ?? match?.boneyard.length ?? 0;

  const selectedTile = useMemo<DominoTile | null>(() => {
    if (!selectedTileId || !myPlayer) return null;
    return myPlayer.hand.find((t) => t.id === selectedTileId) ?? null;
  }, [selectedTileId, myPlayer]);

  const selectedTileSides = useMemo<BoardSide[]>(() => {
    if (!selectedTile || !match || !isMyTurn) return [];
    return getValidSides(selectedTile, match.leftEnd, match.rightEnd, match.board.length);
  }, [selectedTile, match, isMyTurn]);

  const hoveredTile = useMemo<DominoTile | null>(() => {
    if (!hoveredTileId || !myPlayer) return null;
    return myPlayer.hand.find((t) => t.id === hoveredTileId) ?? null;
  }, [hoveredTileId, myPlayer]);

  const previewTile = dragState?.tile ?? selectedTile ?? hoveredTile;

  const canPlayAny = useMemo(() => {
    if (!myPlayer || !match || !isMyTurn) return false;
    return hasAnyValidMove(myPlayer.hand, match.leftEnd, match.rightEnd, match.board.length);
  }, [myPlayer, match, isMyTurn]);

  const sendMove = (tileId: string, side: BoardSide, originOverride?: PlayOriginHint) => {
    if (isSpectator || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    if (originOverride) {
      setPlayOriginHint(originOverride);
    } else {
      const el = document.querySelector(`[data-testid="hand-tile-${tileId}"]`);
      if (el) {
        const r = el.getBoundingClientRect();
        setPlayOriginHint({
          tileId,
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          width: r.width,
          height: r.height,
          isDragDrop: false,
          timestamp: Date.now(),
        });
      }
    }
    wsRef.current.send(JSON.stringify({ type: 'play_tile', tileId, side }));
    setSelectedTileId(null);
    setHoveredTileId(null);
    setDragState(null);
  };

  const handleHandTileClick = (tile: DominoTile) => {
    if (isSpectator || !match || !isMyTurn) return;
    const sides = getValidSides(tile, match.leftEnd, match.rightEnd, match.board.length);
    if (sides.length === 0) return;

    // 1st tap: select the tile so the user sees the selection animation and valid board ends.
    // 2nd tap on the same selected tile: if only 1 valid placement (or empty board / equal ends), place immediately!
    if (selectedTileId !== tile.id) {
      setSelectedTileId(tile.id);
      return;
    }

    if (sides.length === 1 || match.leftEnd === match.rightEnd || match.board.length === 0) {
      sendMove(tile.id, sides[0]);
      return;
    }

    // Both ends differ and both match -> keep selected or deselect on second tap so user taps Left or Right
    setSelectedTileId(null);
  };

  const handleDrawBoneyard = () => {
    if (isSpectator || !wsRef.current || !isMyTurn) return;
    soundEngine.playDraw();
    wsRef.current.send(JSON.stringify({ type: 'draw_boneyard' }));
  };

  const handlePassTurn = () => {
    if (isSpectator || !wsRef.current || !isMyTurn) return;
    soundEngine.playKnock();
    wsRef.current.send(JSON.stringify({ type: 'pass_turn' }));
  };

  const handleNextRound = () => {
    if (isSpectator) return;
    wsRef.current?.send(JSON.stringify({ type: 'next_round' }));
  };

  const handleRematch = () => {
    if (isSpectator) return;
    setMatchRewardSummary(null);
    setShellState('playing');
    wsRef.current?.send(JSON.stringify({ type: 'rematch' }));
  };

  const handleReturnToTitle = () => {
    voice.leaveVoice();
    setMatchmakingState(null);
    manualExitRef.current = true;
    const isActiveTable =
      room &&
      !room.isSpectator &&
      !room.tableEnded &&
      room.match &&
      room.match.phase !== 'match_end' &&
      room.match.phase !== 'waiting';
    if (isActiveTable && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'leave_room_grace' }));
      setActiveReconnectRoom({
        roomCode: room.roomCode,
        title: room.title,
        deadlineMs: Date.now() + 30000,
      });
      showToast('Tienes 30 segundos para reconectar antes de perder la mesa.');
    } else {
      wsRef.current?.close();
    }
    wsRef.current = null;
    setRoom(null);
    setConnectionLostBanner(null);
    setSelectedTileId(null);
    setDragState(null);
    setMatchRewardSummary(null);
    setShellState('title');
  };

  // Opponents relative to mySeatIndex (ordered Left, Top, Right)
  const opponents = useMemo(() => {
    if (!match) return [];
    const list = [];
    for (let offset = 1; offset < match.players.length; offset++) {
      const seatIdx = (mySeatIndex + offset) % match.players.length;
      list.push(match.players[seatIdx]);
    }
    return list;
  }, [match, mySeatIndex]);

  const toggleMute = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* 2D Overhead Dominoes Table (Zero-Gap Board, Live Tile Preview, Smooth Camera & Flight) */}
      <DominoTable2D
        ref={tableRef}
        gameState={shellState}
        match={match}
        activeSkin={user.activeSkin}
        activeTableTheme={user.activeTableTheme}
        previewTile={previewTile}
        isPreviewSelected={Boolean(selectedTile)}
        dragHoverSide={dragState?.hoverSide ?? null}
        isDraggingTile={Boolean(dragState)}
        isMyTurn={isMyTurn}
        mySeatIndex={mySeatIndex}
        canDrawFromBoneyard={isMyTurn && !canPlayAny && boneyardCount > 0}
        playOriginHint={playOriginHint}
        onSelectEnd={(side) => {
          if (selectedTile) {
            sendMove(selectedTile.id, side);
          }
        }}
        onDeselectTile={() => {
          if (!dragState) setSelectedTileId(null);
        }}
        onDrawBoneyard={handleDrawBoneyard}
      />

      {/* ===================================================================== */}
      {/* SCREEN 0: AUTHENTICATION GATE (LOGIN / REGISTRO ANTES DEL CLUB)       */}
      {/* ===================================================================== */}
      {!authChecked && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#070d0b]/75 pointer-events-auto">
          <div className="px-6 py-4 rounded-2xl bg-[#0c1613]/95 border border-[#d4af37]/35 text-sm font-semibold text-[#f4d06f] shadow-2xl">
            Cargando club de dominó...
          </div>
        </div>
      )}

      {authChecked && !isAuthenticated && (
        <div
          data-testid="auth-gate"
          className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 pb-safe bg-[#070d0b]/70 pointer-events-auto overflow-y-auto salon-scroll"
        >
          <div className="w-full max-w-md p-5 sm:p-7 rounded-2xl bg-[#0c1613]/96 border border-[#d4af37]/40 shadow-2xl space-y-4 sm:space-y-5 my-auto">
            <div className="flex items-center gap-3.5">
              <img
                src="/src/assets/images/domino_club_crest_1796370590905.jpg"
                alt="Emblema Dominó Imperial"
                className="w-12 h-12 rounded-xl object-cover border-2 border-[#d4af37]/70 shadow-lg shrink-0"
              />
              <div>
                <h1 className="font-display text-2xl font-bold text-[#f5efe6] leading-tight">
                  Dominó Imperial
                </h1>
                <p className="text-[11px] font-semibold tracking-wider text-[#f4d06f] uppercase">
                  Club Dominicano Online
                </p>
              </div>
            </div>

            {pendingInviteRoomCode && (
              <div className="px-3.5 py-2 rounded-xl bg-emerald-950/70 border border-emerald-400/40 text-xs text-emerald-200">
                Inicia sesión o regístrate para entrar a la mesa invitada{' '}
                <strong className="font-mono-num text-[#f4d06f]">{pendingInviteRoomCode}</strong>.
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#070e0c] border border-white/10">
              <button
                type="button"
                data-testid="auth-tab-login"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'login'
                    ? 'bg-[#d4af37] text-[#111513] shadow'
                    : 'text-[#c7c0b3] hover:text-white'
                }`}
              >
                Iniciar Sesión
              </button>
              <button
                type="button"
                data-testid="auth-tab-register"
                onClick={() => {
                  setAuthMode('register');
                  setAuthError(null);
                }}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'register'
                    ? 'bg-[#d4af37] text-[#111513] shadow'
                    : 'text-[#c7c0b3] hover:text-white'
                }`}
              >
                Crear Cuenta
              </button>
            </div>

            {authError && (
              <div
                data-testid="auth-error"
                className="px-3.5 py-2.5 rounded-xl bg-red-950/80 border border-red-400/45 text-xs text-red-200"
              >
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs text-[#c7c0b3] mb-1">Nombre de Usuario</label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  data-testid="auth-username-input"
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  placeholder="ej. caribe_66"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070e0c] border border-white/15 text-sm text-white placeholder-[#6f685c] focus:outline-none focus:border-[#d4af37]"
                />
              </div>

              {authMode === 'register' && (
                <div>
                  <label className="block text-xs text-[#c7c0b3] mb-1">
                    Nombre en la Mesa (opcional)
                  </label>
                  <input
                    type="text"
                    data-testid="auth-displayname-input"
                    value={authDisplayName}
                    onChange={(e) => setAuthDisplayName(e.target.value)}
                    placeholder="ej. Carlos RD"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#070e0c] border border-white/15 text-sm text-white placeholder-[#6f685c] focus:outline-none focus:border-[#d4af37]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs text-[#c7c0b3] mb-1">Contraseña</label>
                <input
                  type="password"
                  required
                  autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                  data-testid="auth-password-input"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#070e0c] border border-white/15 text-sm text-white placeholder-[#6f685c] focus:outline-none focus:border-[#d4af37]"
                />
              </div>

              {authMode === 'register' && (
                <div>
                  <label className="block text-xs text-[#c7c0b3] mb-1">Confirmar Contraseña</label>
                  <input
                    type="password"
                    required
                    autoComplete="new-password"
                    data-testid="auth-confirm-password-input"
                    value={authConfirmPassword}
                    onChange={(e) => setAuthConfirmPassword(e.target.value)}
                    placeholder="Repite tu contraseña"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#070e0c] border border-white/15 text-sm text-white placeholder-[#6f685c] focus:outline-none focus:border-[#d4af37]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                data-testid="auth-submit-btn"
                className="w-full py-3 rounded-xl bg-[#d4af37] hover:bg-[#e5c24f] text-[#111513] font-bold text-sm transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 shadow-xl"
              >
                <Lock className="w-4 h-4" />
                <span>
                  {authBusy
                    ? 'Verificando...'
                    : authMode === 'register'
                      ? 'Crear Cuenta y Entrar'
                      : 'Entrar al Club'}
                </span>
              </button>
            </form>

            <div className="pt-2 border-t border-white/10 text-[11px] text-[#a79f91] text-center">
              Reglas Dominicanas · Salida 6-6 · Jugada a la derecha · +30 pts Pase Corrido
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SCREEN 1: CLUB HUB (EVENTOS, MISIONES, INICIO, PUESTOS, SOCIAL, CHATS) */}
      {/* ===================================================================== */}
      {authChecked && isAuthenticated && shellState === 'title' && (
        <ClubLobbyHub
          activeTab={hubTab}
          onChangeTab={setHubTab}
          user={user}
          idToken={idToken}
          adminToken={adminToken}
          muted={muted}
          onToggleMute={() => {
            const next = !muted;
            setMuted(next);
            soundEngine.setMuted(next);
          }}
          onSignOut={handleSignOut}
          onOpenModal={setModalTab}
          onOpenWelcome={() => setWelcomeOpen(true)}
          onOpenRules={() => setRulesOpen(true)}
          onOpenInbox={() => {
            setInboxOpen(true);
            setLiveNewsAlert(null);
            const maxId = clubNews.reduce((acc, item) => Math.max(acc, item.id), seenNewsId);
            if (maxId > seenNewsId) {
              setSeenNewsId(maxId);
              try {
                localStorage.setItem(SEEN_NEWS_ID_KEY, String(maxId));
              } catch {
                // ignore
              }
            }
          }}
          onOpenChats={(tab = 'global', peer) => {
            setChatInitialTab(tab);
            if (peer) setChatInitialPeer(peer);
            setUnreadChatsCount(0);
            setChatOpen(true);
          }}
          welcomeStatus={welcomeStatus}
          unreadInboxCount={
            incomingFriendRequests.length +
            roomInvites.length +
            clubNews.filter((n) => n.id > seenNewsId).length
          }
          unreadChatsCount={unreadChatsCount}
          onlineCount={onlineCount}
          quickMode={quickMode}
          setQuickMode={setQuickMode}
          quickRuleVariant={quickRuleVariant}
          setQuickRuleVariant={setQuickRuleVariant}
          quickPlayers={quickPlayers}
          setQuickPlayers={setQuickPlayers}
          quickTeamMode={quickTeamMode}
          setQuickTeamMode={setQuickTeamMode}
          quickTargetScore={quickTargetScore}
          setQuickTargetScore={setQuickTargetScore}
          quickStakeCoins={quickStakeCoins}
          setQuickStakeCoins={setQuickStakeCoins}
          roomsVersion={roomsVersion}
          tournamentsVersion={tournamentsVersion}
          roomInvites={roomInvites}
          clubNews={clubNews}
          dismissedNewsId={dismissedNewsId}
          onDismissNewsBanner={(id) => {
            setDismissedNewsId(id);
            try {
              localStorage.setItem(DISMISSED_NEWS_ID_KEY, String(id));
            } catch {
              // ignore
            }
          }}
          onStartQuickMatch={handleStartQuickMatch}
          onCreateFriendsRoom={handleCreateFriendsRoom}
          onInspectPlayer={handleInspectPlayer}
          onUserUpdated={setUser}
          onShowToast={showToast}
          incomingFriendRequests={incomingFriendRequests}
          friendsList={friendsList}
          onRefreshFriends={refreshFriends}
          onRespondFriendRequest={async (requesterUid, action) => {
            if (!idToken) return;
            const res = await fetch('/api/social/friends/respond', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({ requesterUid, action }),
            });
            if (res.ok) {
              showToast(action === 'accept' ? '¡Amigo agregado!' : 'Solicitud rechazada');
              await refreshFriends();
            }
          }}
          onJoinOrCreateRoom={(opts) => {
            setShellState('playing');
            connectAndJoinRoom(opts);
          }}
        />
      )}

      {/* ===================================================================== */}
      {/* SCREEN 2: ADAPTIVE PLAYING HUD (PHONE / TABLET / PC)                  */}
      {/* ===================================================================== */}
      {(shellState === 'playing' || shellState === 'paused') && room && (
        <div className="fixed inset-0 z-20 flex flex-col justify-between p-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:p-4 pointer-events-none">
          {/* Top Perimeter HUD Bar + NOS/ELLOS Scoreboard + Voice Controls */}
          <div className="flex flex-wrap items-center justify-between gap-1 sm:gap-2">
            <div className="pointer-events-auto flex flex-wrap items-center gap-1 sm:gap-3 px-2 py-1 sm:px-3.5 sm:py-2 rounded-xl bg-[#0d1815]/94 border border-[#d4af37]/35 text-[10px] sm:text-xs shadow-lg min-w-0">
              <span className="font-mono-num font-bold text-[#f4d06f] shrink-0">{room.roomCode}</span>
              {match && match.teamMode ? (
                <>
                  <span className="text-white/25">·</span>
                  <div
                    data-testid="team-scoreboard"
                    className="flex items-center gap-1 sm:gap-1.5 font-mono-num font-extrabold"
                  >
                    <span className="text-sky-300">
                      NOS {match.teamScores[mySeatIndex % 2]}
                    </span>
                    <span className="px-1 sm:px-1.5 py-0.5 rounded bg-[#d4af37] text-[#111513] text-[9px] sm:text-[10px]">
                      {match.targetScore}
                    </span>
                    <span className="text-rose-300">
                      {match.teamScores[1 - (mySeatIndex % 2)]} ELLOS
                    </span>
                  </div>
                </>
              ) : (
                <>
                  <span className="text-white/25">·</span>
                  <span className="text-[#e6dfd3] font-medium tabular-nums truncate">
                    {match
                      ? `${match.players.length === 3 ? '3J · ' : ''}R${match.roundNumber} · ${match.targetScore}p`
                      : room.teamMode
                        ? 'Parejas 2v2'
                        : `${room.playerCount}J · Sala`}
                  </span>
                </>
              )}
              {match && (
                <>
                  <span className="hidden sm:inline text-white/25">·</span>
                  <span className="hidden sm:inline text-[#f4d06f] font-mono-num font-semibold">
                    Pozo {match.potCoins}
                  </span>
                  {match.leftEnd !== null && match.rightEnd !== null && (
                    <>
                      <span className="text-white/25">·</span>
                      <span className="font-mono-num text-emerald-300 font-bold whitespace-nowrap" data-testid="board-ends">
                        [{match.leftEnd}]—[{match.rightEnd}]
                      </span>
                    </>
                  )}
                </>
              )}
            </div>

            <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
              {isSpectator ? (
                <>
                  <span
                    data-testid="spectator-mode-badge"
                    className="inline-flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-[#d4af37]/20 border border-[#f4d06f]/60 text-[10px] sm:text-xs font-extrabold text-[#f4d06f]"
                  >
                    <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                    <span className="sm:hidden">Espectador</span>
                    <span className="hidden sm:inline">MODO ESPECTADOR</span>
                  </span>
                  <button
                    type="button"
                    data-testid="spectator-exit-btn"
                    onClick={handleReturnToTitle}
                    className="px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-red-950/85 hover:bg-red-900 border border-red-400/50 text-[10px] sm:text-xs font-bold text-red-100 cursor-pointer"
                  >
                    <span className="sm:hidden">Salir</span>
                    <span className="hidden sm:inline">Salir de Espectador</span>
                  </button>
                </>
              ) : (
                <>
                  {/* Voice Chat Controls (Enabled in Waiting Room & Live Match) */}
                  {(() => {
                    const voicePeersCount = room.seats.filter((s) => s.voiceActive && !s.isBot).length;
                    return !voice.inVoice ? (
                      <button
                        type="button"
                        data-testid="voice-join-btn"
                        onClick={() => {
                          voice.joinVoice();
                        }}
                        title="Unirse al chat de voz"
                        className="flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-3 py-1 sm:py-2 rounded-lg bg-emerald-800/85 hover:bg-emerald-700 border border-emerald-400/50 text-[10px] sm:text-xs font-bold text-white shadow cursor-pointer"
                      >
                        <Mic className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-200 shrink-0" />
                        <span className="sm:hidden">Voz{voicePeersCount > 0 ? ` (${voicePeersCount})` : ''}</span>
                        <span className="hidden sm:inline">Chat de Voz{voicePeersCount > 0 ? ` (${voicePeersCount})` : ''}</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg bg-[#0d1815]/95 border border-emerald-400/60 shadow">
                        <button
                          type="button"
                          data-testid="voice-mute-btn"
                          onClick={voice.toggleMicMute}
                          aria-label={voice.micMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
                          className={`flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-md text-xs font-bold cursor-pointer ${
                            voice.micMuted
                              ? 'bg-red-900/70 text-red-200'
                              : voice.isSpeaking
                                ? 'bg-emerald-400 text-[#0c1512]'
                                : 'bg-emerald-700/80 text-emerald-100'
                          }`}
                        >
                          {voice.micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                          <span className="hidden sm:inline">
                            {voice.micMuted ? 'Silenciado' : `Voz (${Math.max(1, voicePeersCount)})`}
                          </span>
                        </button>
                        <button
                          type="button"
                          data-testid="voice-leave-btn"
                          onClick={voice.leaveVoice}
                          aria-label="Salir del chat de voz"
                          className="p-1 sm:p-1.5 rounded-md bg-white/10 hover:bg-red-900/70 text-[#e6dfd3] cursor-pointer"
                        >
                          <PhoneOff className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })()}
                </>
              )}

              <button
                type="button"
                onClick={toggleMute}
                tabIndex={-1}
                aria-label={muted ? 'Activar sonido [M]' : 'Silenciar [M]'}
                className="p-1 sm:p-2 rounded-lg bg-[#0d1815]/92 border border-white/15 text-[#e6dfd3] hover:border-[#d4af37] cursor-pointer"
              >
                {muted ? <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />}
              </button>
              {!isSpectator && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    setShellState((s) => (s === 'playing' ? 'paused' : 'playing'));
                  }}
                  tabIndex={-1}
                  aria-label="Pausa [P]"
                  className="p-1 sm:p-2 rounded-lg bg-[#0d1815]/92 border border-white/15 text-[#e6dfd3] hover:border-[#d4af37] cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              )}
            </div>
          </div>

          {!isSpectator && voice.voiceError && (
            <div className="pointer-events-auto self-end mt-1 px-3 py-1 rounded-lg bg-red-950/90 border border-red-400/40 text-[11px] text-red-200">
              {voice.voiceError}
            </div>
          )}

          {/* Waiting Room Overlay (when online room is waiting for players) */}
          {!match && isSpectator && (
            <div
              data-testid="spectator-waiting-banner"
              className="pointer-events-auto m-auto w-full max-w-md max-h-[82dvh] overflow-y-auto salon-scroll p-4 sm:p-6 rounded-2xl bg-[#101c18]/96 border border-[#d4af37]/45 space-y-3.5 sm:space-y-4 text-center"
            >
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#d4af37]/15 text-[#f4d06f] text-xs font-extrabold">
                <Eye className="w-3.5 h-3.5" />
                <span>MODO ESPECTADOR</span>
              </div>
              <div className="font-mono-num text-2xl font-bold text-white tracking-wider">
                {room.roomCode}
              </div>
              <p className="text-xs text-[#b8b0a2]">
                Esperando que inicie la partida en la sala ({room.seats.length}/{room.playerCount} jugadores sentados).
              </p>
              <div className="space-y-1.5 text-left">
                {room.seats.map((s) => (
                  <div
                    key={s.uid}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0c1512] border border-white/10 text-xs"
                  >
                    <span className="font-semibold text-white">{s.displayName}</span>
                    <span className="text-emerald-300">{s.rankTier} · Nv.{s.level}</span>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={handleReturnToTitle}
                className="w-full py-2.5 rounded-xl bg-white/10 text-white text-sm font-semibold hover:bg-white/20 cursor-pointer"
              >
                Salir de Espectador
              </button>
            </div>
          )}

          {!match && !isSpectator && (
            <div
              data-testid="friends-waiting-room"
              className="pointer-events-auto m-auto w-full max-w-md max-h-[82dvh] overflow-y-auto salon-scroll p-4 sm:p-6 rounded-2xl bg-[#101c18]/96 border border-[#d4af37]/40 space-y-3.5 sm:space-y-4 text-center"
            >
              <div className="text-xs font-semibold text-[#f4d06f]">
                {room.mode === 'tournament'
                  ? 'EVENTO OFICIAL · SOLO JUGADORES REALES (SIN BOTS)'
                  : `SALA ONLINE · ${room.teamMode ? 'PAREJAS 2V2' : `${room.playerCount} JUGADORES`} · ${room.targetScore} PTS`}
              </div>
              <div className="font-mono-num text-3xl font-bold text-white tracking-wider" data-testid="waiting-room-code">
                {room.roomCode}
              </div>
              <p className="text-xs text-[#b8b0a2]">
                {room.mode === 'tournament'
                  ? `Esperando a otro jugador real inscrito en "${room.title}" (${room.seats.length}/${room.playerCount}). No hay bots en los torneos.`
                  : 'Comparte el enlace con tus amigos para que entren directo a esta mesa, o inicia completando con bots.'}
              </p>

              {room.mode !== 'tournament' && (
                <button
                  type="button"
                  data-testid="copy-invite-link-btn"
                  onClick={() => handleCopyInviteLink(room.roomCode)}
                  className="w-full py-2 px-3 rounded-xl bg-emerald-800/70 hover:bg-emerald-700 border border-emerald-400/40 text-xs font-semibold text-emerald-100 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar Enlace para Amigos</span>
                </button>
              )}

              <div className="space-y-2 text-left">
                {room.seats.map((s) => (
                  <button
                    key={s.uid}
                    type="button"
                    onClick={() => handleInspectPlayer(s)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#0c1512] hover:bg-white/5 border border-white/10 hover:border-[#d4af37]/50 text-xs transition-colors cursor-pointer text-left"
                  >
                    <span className="font-semibold text-white">
                      {s.displayName}
                      {room.teamMode && (
                        <span className="ml-2 text-[10px] text-emerald-300">
                          (Pareja {(s.seat % 2) + 1})
                        </span>
                      )}
                    </span>
                    <span className="text-emerald-300">{s.rankTier} · Nv.{s.level} · Ver perfil</span>
                  </button>
                ))}
              </div>

              <div className="flex gap-2 pt-2">
                {room.hostUid === user.uid && room.mode !== 'tournament' && (
                  <button
                    type="button"
                    data-testid="waiting-start-btn"
                    onClick={() => wsRef.current?.send(JSON.stringify({ type: 'start_with_bots' }))}
                    className="flex-1 py-2.5 rounded-xl bg-[#d4af37] text-[#111513] font-bold text-sm hover:bg-[#e5c24f] cursor-pointer"
                  >
                    Iniciar Partida
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleReturnToTitle}
                  className={`${room.mode === 'tournament' || room.hostUid !== user.uid ? 'w-full' : 'px-4'} py-2.5 rounded-xl bg-white/10 text-white text-sm hover:bg-white/20 cursor-pointer`}
                >
                  Salir
                </button>
              </div>
            </div>
          )}

          {/* Seated Opponents — Dominican Counter-Clockwise ("Jugada a la derecha": Bottom -> Right -> Top -> Left) */}
          {match && (
            <div className="relative flex-1 pointer-events-none">
              {/* Left Seat (West - Previous player who passes to you: Seat +2 in 3P or Seat +3 in 4P) */}
              {opponents.length >= 2 && (
                <div
                  data-testid="seat-left"
                  className="absolute left-0.5 sm:left-2 top-9 sm:top-[44%] sm:-translate-y-1/2"
                >
                  {(() => {
                    const leftPlayer = opponents.length === 2 ? opponents[1] : opponents[2];
                    const seatInfo = room.seats.find((s) => s.uid === leftPlayer.uid);
                    const disconnectSec =
                      seatInfo && !seatInfo.connected && seatInfo.disconnectDeadlineMs
                        ? Math.max(0, Math.ceil((seatInfo.disconnectDeadlineMs - liveClockMs) / 1000))
                        : null;
                    return (
                      <OpponentBadge
                        position="left"
                        player={leftPlayer}
                        seatVoice={seatInfo}
                        disconnectRemainingSec={disconnectSec}
                        isTurn={match.currentTurnSeat === leftPlayer.seat && match.phase === 'playing'}
                        teamLabel={
                          match.teamMode
                            ? leftPlayer.seat % 2 === mySeatIndex % 2
                              ? 'Tu Pareja'
                              : 'Rival'
                            : undefined
                        }
                        isPartner={Boolean(match.teamMode && leftPlayer.seat % 2 === mySeatIndex % 2)}
                        onInspect={() => handleInspectPlayer(leftPlayer)}
                      />
                    );
                  })()}
                </div>
              )}

              {/* Top Seat (North - Opposite player in 1v1 and 4P/2v2; omitted in 3P for balanced Left/Right symmetry) */}
              {(opponents.length === 1 || opponents.length >= 3) && (
                <div
                  data-testid="seat-top"
                  className="absolute left-1/2 -translate-x-1/2 top-0.5 sm:top-2"
                >
                  {(() => {
                    const topPlayer = opponents.length === 1 ? opponents[0] : opponents[1];
                    const seatInfo = room.seats.find((s) => s.uid === topPlayer.uid);
                    const disconnectSec =
                      seatInfo && !seatInfo.connected && seatInfo.disconnectDeadlineMs
                        ? Math.max(0, Math.ceil((seatInfo.disconnectDeadlineMs - liveClockMs) / 1000))
                        : null;
                    return (
                      <OpponentBadge
                        position="top"
                        player={topPlayer}
                        seatVoice={seatInfo}
                        disconnectRemainingSec={disconnectSec}
                        isTurn={match.currentTurnSeat === topPlayer.seat && match.phase === 'playing'}
                        teamLabel={
                          match.teamMode
                            ? topPlayer.seat % 2 === mySeatIndex % 2
                              ? 'Tu Pareja'
                              : 'Rival'
                            : undefined
                        }
                        isPartner={Boolean(match.teamMode && topPlayer.seat % 2 === mySeatIndex % 2)}
                        onInspect={() => handleInspectPlayer(topPlayer)}
                      />
                    );
                  })()}
                </div>
              )}

              {/* Right Seat (East - Next player after you: Seat +1 in 3P and 4P — Jugada a la derecha) */}
              {opponents.length >= 2 && (
                <div
                  data-testid="seat-right"
                  className="absolute right-0.5 sm:right-2 top-9 sm:top-[44%] sm:-translate-y-1/2"
                >
                  {(() => {
                    const seatInfo = room.seats.find((s) => s.uid === opponents[0].uid);
                    const disconnectSec =
                      seatInfo && !seatInfo.connected && seatInfo.disconnectDeadlineMs
                        ? Math.max(0, Math.ceil((seatInfo.disconnectDeadlineMs - liveClockMs) / 1000))
                        : null;
                    return (
                      <OpponentBadge
                        position="right"
                        player={opponents[0]}
                        seatVoice={seatInfo}
                        disconnectRemainingSec={disconnectSec}
                        isTurn={match.currentTurnSeat === opponents[0].seat && match.phase === 'playing'}
                        teamLabel={
                          match.teamMode
                            ? opponents[0].seat % 2 === mySeatIndex % 2
                              ? 'Tu Pareja'
                              : 'Rival'
                            : undefined
                        }
                        isPartner={Boolean(match.teamMode && opponents[0].seat % 2 === mySeatIndex % 2)}
                        onInspect={() => handleInspectPlayer(opponents[0])}
                      />
                    );
                  })()}
                </div>
              )}

              {/* Emote / Pase Corrido Floating Banner */}
              {emoteBanner && (
                <div
                  data-testid="table-emote-banner"
                  className="absolute top-16 sm:top-20 left-1/2 -translate-x-1/2 max-w-[calc(100vw-2rem)] truncate px-3.5 sm:px-4 py-1 sm:py-1.5 rounded-xl bg-[#d4af37] text-[#111513] text-[11px] sm:text-xs font-bold shadow-lg"
                >
                  {emoteBanner.name}: {emoteBanner.text}
                </div>
              )}
            </div>
          )}

          {/* Unified Bottom Player Hand Dock (or Read-Only Spectator Seat 0 Strip) */}
          {match && myPlayer && isSpectator && (
            <div
              data-testid="spectator-bottom-seat"
              className="pointer-events-auto mx-auto w-full max-w-2xl px-3 py-2 sm:px-4 sm:py-2.5 rounded-2xl bg-[#0d1815]/95 border border-[#d4af37]/45 flex items-center justify-between gap-2.5 sm:gap-3"
            >
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#152620] border border-[#d4af37] flex items-center justify-center text-[10px] sm:text-xs font-bold text-[#f4d06f] shrink-0">
                  {myPlayer.displayName.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] sm:text-xs font-bold text-white flex items-center gap-1.5 truncate">
                    <span className="truncate">{myPlayer.displayName}</span>
                    {match.teamMode && (
                      <span className="text-[10px] text-emerald-300 shrink-0">
                        · P{(mySeatIndex % 2) + 1}
                      </span>
                    )}
                    {match.currentTurnSeat === mySeatIndex && match.phase === 'playing' && (
                      <span className="text-[#f4d06f] shrink-0">· TURNO</span>
                    )}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-[#b8b0a2] font-mono-num truncate">
                    {match.teamMode
                      ? `Pareja: ${match.teamScores[mySeatIndex % 2]}`
                      : `Puntos: ${myPlayer.score}`}{' '}
                    · {myPlayer.handCount ?? myPlayer.hand.length} fichas · {match.lastActionText}
                  </div>
                </div>
              </div>
              <span className="px-2 sm:px-2.5 py-1 rounded-lg bg-[#d4af37]/15 border border-[#d4af37]/40 text-[9px] sm:text-[10px] font-bold text-[#f4d06f] shrink-0">
                Vista Admin
              </span>
            </div>
          )}

          {match && myPlayer && !isSpectator && (
            <div className="pointer-events-auto mx-auto w-full max-w-5xl flex flex-col items-center gap-1.5 sm:gap-2">
              {/* Contextual choice / draw / pass bar + last move whisper */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-3 px-2.5 py-1 sm:px-4 sm:py-2 rounded-xl bg-[#0d1815]/95 border border-[#d4af37]/45 max-w-full">
                {isMyTurn ? (
                  selectedTile ? (
                    selectedTileSides.length > 1 && match.leftEnd !== match.rightEnd ? (
                      <>
                        <span className="text-[11px] sm:text-xs text-[#f5efe6] font-medium">
                          Elige extremo [{selectedTile.a}|{selectedTile.b}]:
                        </span>
                        <button
                          type="button"
                          onClick={() => sendMove(selectedTile.id, 'left')}
                          className="px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg bg-[#d4af37] text-[#111513] text-[11px] sm:text-xs font-bold hover:bg-[#e5c24f] cursor-pointer"
                        >
                          Izquierda [{match.leftEnd}]
                        </button>
                        <button
                          type="button"
                          onClick={() => sendMove(selectedTile.id, 'right')}
                          className="px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg bg-[#d4af37] text-[#111513] text-[11px] sm:text-xs font-bold hover:bg-[#e5c24f] cursor-pointer"
                        >
                          Derecha [{match.rightEnd}]
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="text-[11px] sm:text-xs text-[#f4d06f] font-medium">
                          {match.board.length === 0
                            ? `Salir con [${selectedTile.a}|${selectedTile.b}]`
                            : `Extremo ${selectedTileSides[0] === 'left' ? `IZQ [${match.leftEnd}]` : `DER [${match.rightEnd}]`}`}
                        </span>
                        <button
                          type="button"
                          data-testid="confirm-play-selected-btn"
                          onClick={() => sendMove(selectedTile.id, selectedTileSides[0] ?? 'left')}
                          className="px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg bg-[#d4af37] text-[#111513] text-[11px] sm:text-xs font-bold hover:bg-[#e5c24f] cursor-pointer"
                        >
                          Colocar [{selectedTile.a}|{selectedTile.b}]
                        </button>
                      </>
                    )
                  ) : !canPlayAny ? (
                    boneyardCount > 0 ? (
                      <button
                        type="button"
                        onClick={handleDrawBoneyard}
                        className="px-3.5 sm:px-4 py-1 sm:py-1.5 rounded-lg bg-[#d4af37] text-[#111513] text-[11px] sm:text-xs font-bold hover:bg-[#e5c24f] cursor-pointer"
                      >
                        Robar del Pozo ({boneyardCount} fichas)
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handlePassTurn}
                        className="px-3.5 sm:px-4 py-1 sm:py-1.5 rounded-lg bg-amber-600 text-white text-[11px] sm:text-xs font-bold hover:bg-amber-500 cursor-pointer"
                      >
                        Sin jugada · Pasar Turno
                      </button>
                    )
                  ) : (
                    <span className="text-[11px] sm:text-xs font-semibold text-[#f4d06f] truncate max-w-[90vw]">
                      Tu turno · {match.lastActionText}
                    </span>
                  )
                ) : (
                  <span className="text-[11px] sm:text-xs text-[#d5cec2] truncate max-w-[90vw]">{match.lastActionText}</span>
                )}
              </div>

              {/* Hand + Player Score Strip */}
              <div className="w-full px-2 sm:px-4 py-1.5 sm:py-2.5 rounded-2xl bg-[#0d1815]/94 border border-white/15 flex flex-col sm:flex-row items-center justify-between gap-1.5 sm:gap-3">
                <button
                  type="button"
                  data-testid="inspect-seat-bottom"
                  onClick={() => handleInspectPlayer({ ...myPlayer, isBot: false })}
                  className="w-full sm:w-auto flex items-center justify-between sm:justify-start gap-2 shrink-0 text-left rounded-xl px-1.5 py-0.5 sm:py-1 hover:bg-white/5 transition-colors cursor-pointer"
                  title="Ver mi perfil en mesa"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={myPlayer.displayName}
                        className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full object-cover border-2 shrink-0 ${
                          voice.isSpeaking ? 'border-emerald-400' : 'border-[#d4af37]'
                        }`}
                      />
                    ) : (
                      <div
                        className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-[#152620] border-2 flex items-center justify-center text-[10px] sm:text-[11px] font-bold text-[#f4d06f] shrink-0 ${
                          voice.isSpeaking ? 'border-emerald-400' : 'border-[#d4af37]'
                        }`}
                      >
                        {myPlayer.displayName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] sm:text-xs font-semibold text-white flex items-center gap-1.5 truncate">
                        <span className="truncate">{myPlayer.displayName}</span>
                        {match.teamMode && (
                          <span className="text-[10px] font-bold text-emerald-300 shrink-0">
                            · Pareja {(mySeatIndex % 2) + 1}
                          </span>
                        )}
                        {isMyTurn && (
                          <span className="text-[#f4d06f] font-bold shrink-0">· TURNO</span>
                        )}
                      </div>
                      <div className="hidden sm:block text-xs text-[#b8b0a2] font-mono-num">
                        {match.teamMode ? 'Pareja: ' : 'Puntos: '}
                        <strong className="text-[#f4d06f]">
                          {match.teamMode ? match.teamScores[mySeatIndex % 2] : myPlayer.score}
                        </strong>{' '}
                        / {match.targetScore}
                        {boneyardCount > 0 ? ` · Pozo: ${boneyardCount}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="sm:hidden text-[11px] text-[#b8b0a2] font-mono-num shrink-0">
                    <strong className="text-[#f4d06f]">
                      {match.teamMode ? match.teamScores[mySeatIndex % 2] : myPlayer.score}
                    </strong>
                    /{match.targetScore}
                    {boneyardCount > 0 ? ` · P:${boneyardCount}` : ''}
                  </div>
                </button>

                {/* Domino Hand Tiles (Always single row, smooth horizontal scroll if >7 drawn tiles) */}
                <div className="w-full sm:w-auto overflow-x-auto sm:overflow-visible no-scrollbar flex">
                  <div className="mx-auto flex items-center gap-1 sm:gap-2 flex-nowrap py-0.5 px-0.5" data-testid="player-hand">
                  {myPlayer.hand.map((tile) => {
                    const sides = isMyTurn
                      ? getValidSides(tile, match.leftEnd, match.rightEnd, match.board.length)
                      : [];
                    const valid = sides.length > 0;
                    return (
                      <DominoTileButton
                        key={tile.id}
                        tile={tile}
                        skinId={user.activeSkin}
                        playable={valid}
                        validSides={sides}
                        sameEnds={match.leftEnd === match.rightEnd}
                        boardEmpty={match.board.length === 0}
                        selected={selectedTileId === tile.id}
                        isDragging={dragState?.tile.id === tile.id}
                        disabled={!isMyTurn}
                        onClick={() => handleHandTileClick(tile)}
                        onHoverChange={(hovered) => {
                          if (hovered && valid) {
                            setHoveredTileId(tile.id);
                          } else if (!hovered && hoveredTileId === tile.id) {
                            setHoveredTileId(null);
                          }
                        }}
                        onDragStart={(dragTile, clientX, clientY, rect) => {
                          if (!isMyTurn || !valid) return;
                          setSelectedTileId(dragTile.id);
                          setDragState({
                            tile: dragTile,
                            x: clientX,
                            y: clientY,
                            width: rect.width,
                            height: rect.height,
                            hoverSide: tableRef.current?.resolveDropSide(clientX, clientY) ?? null,
                          });
                        }}
                        onDragMove={(clientX, clientY) => {
                          setDragState((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  x: clientX,
                                  y: clientY,
                                  hoverSide: tableRef.current?.resolveDropSide(clientX, clientY) ?? null,
                                }
                              : null,
                          );
                        }}
                        onDragEnd={(dragTile, clientX, clientY) => {
                          const dropSide =
                            clientX > -1000
                              ? tableRef.current?.resolveDropSide(clientX, clientY) ?? null
                              : null;
                          const prevW = dragState?.width ?? 56;
                          const prevH = dragState?.height ?? 112;
                          setDragState(null);
                          if (dropSide && valid) {
                            sendMove(dragTile.id, dropSide, {
                              tileId: dragTile.id,
                              x: clientX,
                              y: clientY,
                              width: prevW,
                              height: prevH,
                              isDragDrop: true,
                              timestamp: Date.now(),
                            });
                          }
                        }}
                      />
                    );
                  })}
                  </div>
                </div>

                {/* Quick Emotes */}
                <div className="hidden lg:grid lg:grid-cols-2 gap-1 shrink-0">
                  {QUICK_EMOTES.map((txt) => (
                    <button
                      key={txt}
                      type="button"
                      onClick={() =>
                        wsRef.current?.send(JSON.stringify({ type: 'emote', text: txt }))
                      }
                      className="px-2 py-1 rounded-md bg-white/8 hover:bg-white/18 text-[11px] text-[#e6dfd3] cursor-pointer"
                    >
                      {txt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Round End Modal Overlay */}
          {match && match.phase === 'round_end' && match.lastRoundSummary && shellState === 'playing' && (
            <div className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 bg-[#070d0b]/80 pointer-events-auto">
              <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto salon-scroll p-4 sm:p-6 rounded-2xl bg-[#101c18] border border-[#d4af37]/45 shadow-2xl space-y-3.5 sm:space-y-4 text-center">
                <div className="text-xs font-semibold text-[#f4d06f] tracking-wider">
                  FIN DE RONDA {match.lastRoundSummary.roundNumber}
                </div>
                <h3 className="font-display text-2xl font-bold text-white">
                  {match.lastRoundSummary.reason === 'tie_blocked'
                    ? 'Tranca Empatada'
                    : match.teamMode && match.lastRoundSummary.winnerSeat !== null
                      ? `¡Gana Pareja ${(match.lastRoundSummary.winnerSeat % 2) + 1} (${match.lastRoundSummary.winnerName})!`
                      : `¡Gana ${match.lastRoundSummary.winnerName}!`}
                </h3>
                {match.lastRoundSummary.capicua && (
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#d4af37]/20 text-[#f4d06f] text-xs font-bold">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      BONO CAPICÚA (+{match.ruleVariant === 'capicua_x2' ? 50 : 25} pts)
                    </span>
                  </div>
                )}
                <p className="text-sm text-[#d5cec2] tabular-nums">
                  {match.lastRoundSummary.pointsAwarded > 0
                    ? `Suma +${match.lastRoundSummary.pointsAwarded} puntos al marcador.`
                    : 'Nadie suma puntos en este empate.'}
                </p>

                <div className="space-y-1.5 text-left bg-[#0c1512] p-3.5 rounded-xl border border-white/10">
                  {match.players.map((p) => (
                    <div key={p.uid} className="flex justify-between text-xs">
                      <span className="text-[#e6dfd3] font-medium">
                        {p.displayName}
                        {match.teamMode && (
                          <span className="ml-1.5 text-[10px] text-emerald-300">
                            (P{(p.seat % 2) + 1})
                          </span>
                        )}
                      </span>
                      <span className="font-mono-num text-[#f4d06f]">
                        {match.teamMode ? match.teamScores[p.seat % 2] : p.score} pts (mano:{' '}
                        {match.lastRoundSummary?.remainingPipsBySeat[p.seat] ?? 0})
                      </span>
                    </div>
                  ))}
                </div>

                {!isSpectator ? (
                  <button
                    type="button"
                    onClick={handleNextRound}
                    className="w-full py-3 rounded-xl bg-[#d4af37] text-[#111513] font-bold text-sm hover:bg-[#e5c24f] cursor-pointer"
                  >
                    Siguiente Ronda
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleReturnToTitle}
                    className="w-full py-3 rounded-xl bg-white/10 text-white font-semibold text-sm hover:bg-white/20 cursor-pointer"
                  >
                    Salir de Espectador
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* SCREEN 3: PAUSE MODAL                                                 */}
      {/* ===================================================================== */}
      {shellState === 'paused' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-[#070d0b]/85 pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Juego en pausa"
        >
          <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto salon-scroll p-5 sm:p-6 rounded-2xl bg-[#101c18] border border-[#d4af37]/40 shadow-2xl space-y-4 sm:space-y-5 text-center">
            <h2 className="font-display text-2xl font-bold text-white">Partida en Pausa</h2>
            <p className="text-xs text-[#b8b0a2]">
              Mesa {room?.roomCode} · {match ? `Ronda ${match.roundNumber}` : 'Sala'}
            </p>
            {match && match.phase !== 'match_end' && !isSpectator && (
              <p className="text-[11px] text-amber-200 bg-amber-950/50 border border-amber-400/30 rounded-xl px-3 py-2">
                Si sales de la partida tendrás 30 segundos para reconectar o perderás la mesa.
              </p>
            )}
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setShellState('playing')}
                className="w-full py-3 rounded-xl bg-[#d4af37] text-[#111513] font-bold text-sm hover:bg-[#e5c24f] cursor-pointer"
              >
                Continuar Partida
              </button>
              <button
                type="button"
                onClick={handleRematch}
                className="w-full py-3 rounded-xl bg-white/10 text-white font-semibold text-sm hover:bg-white/20 cursor-pointer flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reiniciar Mesa</span>
              </button>
              <button
                type="button"
                data-testid="pause-exit-club-btn"
                onClick={handleReturnToTitle}
                className="w-full py-3 rounded-xl bg-white/5 text-[#c7c0b3] font-medium text-sm hover:bg-white/15 cursor-pointer"
              >
                Salir al Club
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SCREEN 4: MATCH VICTORY / GAME OVER MODAL                             */}
      {/* ===================================================================== */}
      {shellState === 'gameover' && match && (
        <div
          data-testid="match-gameover-modal"
          className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-[#070d0b]/85 pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Resultado de la partida"
        >
          {(() => {
            const didWin =
              match.teamMode && match.winnerTeam !== null
                ? match.winnerTeam === (mySeatIndex % 2)
                : match.winnerSeat === mySeatIndex;
            const winner = match.players[match.winnerSeat ?? 0];
            const isForfeitEnd = match.lastRoundSummary?.reason === 'forfeit' || Boolean(room?.tableEnded);
            return (
              <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto salon-scroll p-4 sm:p-6 rounded-2xl bg-[#101c18] border border-[#d4af37]/50 shadow-2xl space-y-4 sm:space-y-5 text-center">
                <div className="mx-auto w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#d4af37]/15 border border-[#d4af37]/40 flex items-center justify-center">
                  <Trophy className={`w-6 h-6 sm:w-7 sm:h-7 ${didWin ? 'text-[#f4d06f]' : 'text-[#9c9488]'}`} />
                </div>

                <div>
                  <div className="text-xs font-semibold text-[#f4d06f]">
                    {isForfeitEnd
                      ? didWin
                        ? 'VICTORIA POR ABANDONO (30S)'
                        : 'DERROTA POR DESCONEXIÓN'
                      : didWin
                        ? 'VICTORIA IMPERIAL'
                        : 'PARTIDA FINALIZADA'}
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
                    {didWin
                      ? match.teamMode
                        ? '¡Ganó tu Pareja!'
                        : '¡Dominaste la Mesa!'
                      : match.teamMode && match.winnerTeam !== null
                        ? `Ganó la Pareja ${match.winnerTeam + 1}`
                        : `Ganó ${winner?.displayName}`}
                  </h2>
                  {isForfeitEnd && (
                    <p data-testid="forfeit-reason-text" className="text-xs text-amber-200 mt-1.5">
                      {match.lastActionText} La mesa ha finalizado.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                  <div className="p-2 sm:p-3 rounded-xl bg-[#0c1512] border border-white/10">
                    <div className="text-[10px] sm:text-[11px] text-[#9c9488]">
                      {match.teamMode ? 'Tu Pareja' : 'Tu Puntuación'}
                    </div>
                    <div className="font-mono-num text-base sm:text-lg font-bold text-white">
                      {match.teamMode
                        ? match.teamScores[mySeatIndex % 2]
                        : myPlayer?.score ?? 0}
                    </div>
                  </div>
                  <div className="p-2 sm:p-3 rounded-xl bg-[#0c1512] border border-white/10">
                    <div className="text-[10px] sm:text-[11px] text-[#9c9488]">Monedas</div>
                    <div className="font-mono-num text-base sm:text-lg font-bold text-[#f4d06f]">
                      {matchRewardSummary
                        ? `${matchRewardSummary.coinDelta >= 0 ? '+' : ''}${matchRewardSummary.coinDelta}`
                        : didWin
                          ? `+${match.potCoins}`
                          : `-${match.anteCoins}`}
                    </div>
                  </div>
                  <div className="p-2 sm:p-3 rounded-xl bg-[#0c1512] border border-white/10">
                    <div className="text-[10px] sm:text-[11px] text-[#9c9488]">ELO / XP</div>
                    <div className="font-mono-num text-sm sm:text-lg font-bold text-emerald-300">
                      {matchRewardSummary
                        ? `${matchRewardSummary.eloDelta >= 0 ? '+' : ''}${matchRewardSummary.eloDelta} / +${matchRewardSummary.xpDelta}`
                        : '+45 XP'}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5 text-left bg-[#0c1512] p-3.5 rounded-xl border border-white/10">
                  {match.players.map((p) => {
                    const playerWon =
                      match.teamMode && match.winnerTeam !== null
                        ? p.seat % 2 === match.winnerTeam
                        : p.seat === match.winnerSeat;
                    return (
                      <div key={p.uid} className="flex justify-between text-xs">
                        <span className={playerWon ? 'text-[#f4d06f] font-bold' : 'text-[#d5cec2]'}>
                          {p.displayName}
                          {match.teamMode && (
                            <span className="ml-1.5 text-[10px] text-emerald-300">
                              (Pareja {(p.seat % 2) + 1})
                            </span>
                          )}
                        </span>
                        <span className="font-mono-num text-white">
                          {match.teamMode ? match.teamScores[p.seat % 2] : p.score} pts
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex gap-2.5">
                  {!isSpectator && !isForfeitEnd && (
                    <button
                      type="button"
                      data-start="true"
                      onClick={handleRematch}
                      className="flex-1 py-3 rounded-xl bg-[#d4af37] text-[#111513] font-bold text-sm hover:bg-[#e5c24f] cursor-pointer"
                    >
                      Jugar de Nuevo
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="gameover-return-club-btn"
                    onClick={handleReturnToTitle}
                    className={`${isSpectator || isForfeitEnd ? 'w-full' : 'px-4'} py-3 rounded-xl bg-white/10 text-white font-semibold text-sm hover:bg-white/20 cursor-pointer`}
                  >
                    {isSpectator ? 'Salir de Espectador' : 'Ir al Club'}
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Real-Player-Only Live Matchmaking Queue Overlay */}
      {matchmakingState && (
        <div
          data-testid="matchmaking-overlay"
          className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-4 bg-[#070d0b]/86 pointer-events-auto overflow-y-auto salon-scroll"
          role="dialog"
          aria-modal="true"
          aria-label="Sistema de Emparejamiento Online"
        >
          {(() => {
            const isRanked = matchmakingState.mode === 'ranked';
            const variantLabel =
              GAME_RULE_VARIANTS.find((v) => v.id === matchmakingState.ruleVariant)?.label ||
              'Clásico Dominicano';
            const formatLabel = matchmakingState.teamMode
              ? 'Parejas 2v2'
              : matchmakingState.playerCount === 2
                ? 'Duelo 1v1'
                : matchmakingState.playerCount === 3
                  ? 'Mesa 3 Jugadores'
                  : '4 Jugadores Solo';
            const mins = String(Math.floor(matchmakingElapsedSec / 60)).padStart(2, '0');
            const secs = String(matchmakingElapsedSec % 60).padStart(2, '0');

            return (
              <div className="w-full max-w-lg max-h-[92dvh] flex flex-col rounded-2xl sm:rounded-3xl bg-[#101c18] border border-[#d4af37]/50 shadow-2xl overflow-hidden my-auto">
                <div className="px-4 sm:px-6 py-3 sm:py-4 bg-[#0c1512] border-b border-white/10 flex items-center justify-between gap-2.5 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isRanked
                          ? 'bg-[#d4af37]/20 border border-[#f4d06f]/50 text-[#f4d06f]'
                          : 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                      }`}
                    >
                      {isRanked ? (
                        <Swords className="w-5 h-5" />
                      ) : (
                        <Radio className="w-5 h-5 animate-pulse" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div
                        data-testid="matchmaking-mode-badge"
                        className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide leading-tight ${
                          isRanked ? 'text-[#f4d06f]' : 'text-emerald-300'
                        }`}
                      >
                        {isRanked
                          ? 'CLASIFICATORIA ELO · SOLO REALES'
                          : 'PARTIDA CLÁSICA · SOLO REALES'}
                      </div>
                      <h2 className="font-display text-base sm:text-lg font-bold text-white leading-tight">
                        Sistema de Emparejamiento
                      </h2>
                    </div>
                  </div>
                  <div className="font-mono-num text-xs sm:text-sm font-bold px-2.5 py-1 rounded-lg bg-[#15241f] border border-white/10 text-[#f4d06f] shrink-0">
                    {mins}:{secs}
                  </div>
                </div>

                <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto salon-scroll pb-safe">
                  <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#0c1512] border border-white/10 text-xs">
                    <span className="text-[#c7c0b3]">
                      {variantLabel} · {formatLabel} · {matchmakingState.targetScore} pts
                    </span>
                    <span className="font-mono-num font-bold text-[#f4d06f] shrink-0">
                      {matchmakingState.anteCoins} monedas
                    </span>
                  </div>

                  <p className="text-xs text-[#d5cec2] text-center">
                    {isRanked
                      ? 'Buscando rivales online en Clasificatoria ELO. Solo se emparejan jugadores reales en este modo (sin bots).'
                      : 'Buscando jugadores online en Partida Clásica. Solo se emparejan jugadores reales en este modo (sin bots).'}
                  </p>

                  {/* Live Queue Progress */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-emerald-300">Jugadores en cola</span>
                      <span data-testid="matchmaking-count" className="font-mono-num text-white">
                        {matchmakingState.queuedPlayers.length} / {matchmakingState.neededPlayers}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {Array.from({ length: matchmakingState.neededPlayers }).map((_, idx) => {
                        const qp = matchmakingState.queuedPlayers[idx];
                        if (qp) {
                          return (
                            <div
                              key={qp.uid}
                              data-testid={`matchmaking-slot-${idx}`}
                              className="flex items-center gap-2.5 p-3 rounded-xl bg-[#15241f] border border-emerald-400/50"
                            >
                              {qp.avatarUrl ? (
                                <img
                                  src={qp.avatarUrl}
                                  alt={qp.displayName}
                                  className="w-9 h-9 rounded-full object-cover border border-[#d4af37]"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-full bg-[#0c1512] border border-[#d4af37]/60 flex items-center justify-center text-xs font-bold text-[#f4d06f]">
                                  {qp.displayName.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">
                                  {qp.displayName}
                                  {qp.uid === user.uid ? ' (Tú)' : ''}
                                </div>
                                <div className="text-[10px] text-emerald-300 font-medium">
                                  {qp.rankTier} · {qp.elo} ELO
                                </div>
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div
                            key={`empty-${idx}`}
                            data-testid={`matchmaking-slot-${idx}`}
                            className="flex items-center gap-2.5 p-3 rounded-xl bg-[#0c1512]/90 border border-dashed border-white/15"
                          >
                            <div className="w-9 h-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
                              <Radio className="w-4 h-4 text-[#f4d06f] animate-pulse" />
                            </div>
                            <div className="text-xs text-[#9c9488] font-medium">
                              Buscando jugador real...
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid="cancel-matchmaking-btn"
                    onClick={handleCancelMatchmaking}
                    className="w-full py-3 rounded-xl bg-red-950/75 hover:bg-red-900 border border-red-400/40 text-xs sm:text-sm font-bold text-red-100 cursor-pointer transition-colors"
                  >
                    Cancelar Búsqueda
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* Lobby / Ranked / Profile / Studio / Admin Modals */}
      <LobbyModals
        activeTab={modalTab}
        onClose={() => setModalTab(null)}
        onSwitchTab={setModalTab}
        user={user}
        isAuthenticated={isAuthenticated}
        idToken={idToken}
        adminToken={adminToken}
        onAdminAuthenticated={(tok, adminProf) => {
          setAdminToken(tok);
          if (adminProf) setUser(adminProf);
        }}
        onSignInGoogle={async () => {}}
        onSignOut={handleSignOut}
        onUserUpdated={setUser}
        onNewsChanged={refreshNews}
        onTournamentsChanged={() => setTournamentsVersion((v) => v + 1)}
        onSpectateRoom={handleSpectateRoom}
        onJoinOrCreateRoom={connectAndJoinRoom}
      />

      {/* Welcome 7-Day Streak Modal */}
      <WelcomeCalendarModal
        isOpen={welcomeOpen}
        onClose={() => setWelcomeOpen(false)}
        status={welcomeStatus}
        busy={welcomeBusy}
        onClaim={async () => {
          if (!idToken) return;
          setWelcomeBusy(true);
          try {
            const res = await fetch('/api/rewards/welcome/claim', {
              method: 'POST',
              headers: { Authorization: `Bearer ${idToken}` },
            });
            const data = await res.json();
            if (!res.ok) {
              showToast(data.error || 'No se pudo reclamar');
              return;
            }
            if (data.user) setUser(data.user);
            if (data.status) setWelcomeStatus(data.status);
            if (!data.alreadyClaimed) {
              soundEngine.playCoinChime();
              showToast(`+${data.rewardCoins} monedas del Día ${data.claimedDay}`);
            }
          } catch {
            showToast('Error al reclamar recompensa');
          } finally {
            setWelcomeBusy(false);
          }
        }}
      />

      {/* Dominican Rules Modal */}
      <DominicanRulesModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} />

      {/* Inbox Modal (News, Friend Requests & Room Invites) */}
      <InboxModal
        isOpen={inboxOpen}
        onClose={() => setInboxOpen(false)}
        incomingRequests={incomingFriendRequests}
        roomInvites={roomInvites}
        clubNews={clubNews}
        onRespondFriend={async (requesterUid, action) => {
          if (!idToken) return;
          const res = await fetch('/api/social/friends/respond', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ requesterUid, action }),
          });
          if (res.ok) {
            showToast(action === 'accept' ? '¡Amigo agregado!' : 'Solicitud rechazada');
            await refreshFriends();
          }
        }}
        onAcceptRoomInvite={(inv) => {
          setRoomInvites((prev) => prev.filter((x) => x.id !== inv.id));
          setInboxOpen(false);
          setShellState('playing');
          connectAndJoinRoom({
            mode: 'casual',
            playerCount: 4,
            roomCode: inv.roomCode,
            autoStart: false,
          });
        }}
        onDismissInvite={(inviteId) => {
          setRoomInvites((prev) => prev.filter((x) => x.id !== inviteId));
        }}
      />

      {/* Global & Private Chat Modal */}
      <ChatHubModal
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        idToken={idToken}
        myUid={user.uid}
        initialTab={chatInitialTab}
        initialPeer={chatInitialPeer}
        friends={friendsList}
        globalMessages={globalMessages}
        privateMessagesByPeer={privateMessagesByPeer}
        onGlobalMessageSent={(msg) => {
          setGlobalMessages((prev) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-79), msg],
          );
        }}
        onPrivateMessagesLoaded={handlePrivateMessagesLoaded}
        onPrivateMessageSent={(peerUid, msg) => {
          setPrivateMessagesByPeer((prev) => {
            const existing = prev[peerUid] || [];
            if (existing.some((x) => x.id === msg.id)) return prev;
            return { ...prev, [peerUid]: [...existing, msg] };
          });
        }}
        onInspectPlayer={(base) => {
          setChatOpen(false);
          handleInspectPlayer(base);
        }}
      />

      {/* Seated / Hub Player Public Profile Inspection Modal */}
      {inspectedPlayer && (
        <div
          data-testid="player-profile-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#070d0b]/82 pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Perfil del Jugador"
          onClick={() => setInspectedPlayer(null)}
        >
          <div
            className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-2xl bg-[#101c18] border border-[#d4af37]/45 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 sm:px-5 py-3 sm:py-3.5 border-b border-white/10 bg-[#0c1512] shrink-0">
              <div className="flex items-center gap-2 text-[#f4d06f] text-sm font-semibold">
                <User className="w-4 h-4" />
                <span>Perfil del Jugador</span>
              </div>
              <button
                type="button"
                data-testid="close-player-profile-btn"
                onClick={() => setInspectedPlayer(null)}
                aria-label="Cerrar perfil"
                className="p-1.5 rounded-lg text-[#c7c0b3] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5 sm:space-y-4 overflow-y-auto salon-scroll pb-safe">
              <div className="flex items-center gap-4">
                {inspectedPlayer.avatarUrl ? (
                  <img
                    src={inspectedPlayer.avatarUrl}
                    alt={inspectedPlayer.displayName}
                    className="w-16 h-16 rounded-full object-cover border-2 border-[#d4af37]"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-[#152620] border-2 border-[#d4af37] flex items-center justify-center text-lg font-display font-bold text-[#f4d06f]">
                    {inspectedPlayer.displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-display text-xl font-bold text-white truncate">
                      {inspectedPlayer.displayName}
                    </h3>
                    {inspectedPlayer.isBot && (
                      <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-semibold text-[#c7c0b3]">
                        Bot del Club
                      </span>
                    )}
                  </div>
                  {inspectedPlayer.username && (
                    <div className="text-xs text-[#f4d06f] font-semibold">
                      @{inspectedPlayer.username}
                    </div>
                  )}
                  <div className="text-xs text-emerald-300 font-medium mt-0.5">
                    {inspectedPlayer.rankTier} · Nivel {inspectedPlayer.level}
                  </div>
                </div>
              </div>

              {inspectedPlayer.loading ? (
                <div className="py-4 text-center text-xs text-[#b8b0a2]">
                  Cargando estadísticas del jugador...
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div className="p-3 rounded-xl bg-[#15241f] border border-white/10">
                      <div className="text-[11px] text-[#9c9488]">ELO Club</div>
                      <div className="font-mono-num text-lg font-bold text-white">
                        {inspectedPlayer.elo}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#15241f] border border-white/10">
                      <div className="text-[11px] text-[#9c9488]">Victorias</div>
                      <div className="font-mono-num text-lg font-bold text-emerald-300">
                        {inspectedPlayer.wins ?? 0} / {(inspectedPlayer.wins ?? 0) + (inspectedPlayer.losses ?? 0)}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#15241f] border border-white/10">
                      <div className="text-[11px] text-[#9c9488]">% Victoria</div>
                      <div className="font-mono-num text-lg font-bold text-[#f4d06f]">
                        {(() => {
                          const total = (inspectedPlayer.wins ?? 0) + (inspectedPlayer.losses ?? 0);
                          return total > 0
                            ? `${Math.round(((inspectedPlayer.wins ?? 0) / total) * 100)}%`
                            : '0%';
                        })()}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#15241f] border border-white/10">
                      <div className="text-[11px] text-[#9c9488]">Mejor Racha</div>
                      <div className="font-mono-num text-lg font-bold text-white">
                        {inspectedPlayer.bestStreak ?? 0}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#15241f] border border-white/10">
                      <div className="text-[11px] text-[#9c9488]">Torneos</div>
                      <div className="font-mono-num text-lg font-bold text-white">
                        {inspectedPlayer.tournamentsWon ?? 0}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-[#15241f] border border-white/10">
                      <div className="text-[11px] text-[#9c9488]">Monedas</div>
                      <div className="font-mono-num text-lg font-bold text-[#f4d06f]">
                        {inspectedPlayer.coins !== undefined
                          ? inspectedPlayer.coins.toLocaleString('es-ES')
                          : '—'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0c1512] border border-white/10 text-xs">
                    <span className="text-[#9c9488]">Ficha Equipada</span>
                    <span className="font-semibold text-[#f4d06f]">
                      {getSkinSpec(inspectedPlayer.activeSkin || 'ivory_classic').name}
                    </span>
                  </div>

                  {!inspectedPlayer.isBot &&
                    !inspectedPlayer.uid.startsWith('bot_') &&
                    inspectedPlayer.uid !== user.uid && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {!friendsList.some((f) => f.uid === inspectedPlayer.uid) && (
                          <button
                            type="button"
                            data-testid="profile-add-friend-btn"
                            onClick={async () => {
                              if (!idToken) return;
                              const res = await fetch('/api/social/friends/request', {
                                method: 'POST',
                                headers: {
                                  'Content-Type': 'application/json',
                                  Authorization: `Bearer ${idToken}`,
                                },
                                body: JSON.stringify({ targetUid: inspectedPlayer.uid }),
                              });
                              const data = await res.json();
                              if (res.ok) {
                                showToast(
                                  data.status === 'friends'
                                    ? '¡Ahora son amigos!'
                                    : 'Solicitud enviada',
                                );
                                refreshFriends();
                              } else {
                                showToast(data.error || 'No se pudo agregar');
                              }
                            }}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>Agregar Amigo</span>
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid="profile-send-dm-btn"
                          onClick={() => {
                            const target = inspectedPlayer;
                            setInspectedPlayer(null);
                            setChatInitialTab('private');
                            setChatInitialPeer({
                              uid: target.uid,
                              displayName: target.displayName,
                              avatarUrl: target.avatarUrl || '',
                              level: target.level,
                              rankTier: target.rankTier,
                            });
                            setChatOpen(true);
                          }}
                          className="flex-1 py-2.5 px-3 rounded-xl bg-[#d4af37] hover:bg-[#e5c24f] text-[#111513] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Enviar Mensaje</span>
                        </button>
                        {room && !match && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!idToken) return;
                              await fetch('/api/social/invite-room', {
                                method: 'POST',
                                headers: {
                                  'Content-Type': 'application/json',
                                  Authorization: `Bearer ${idToken}`,
                                },
                                body: JSON.stringify({
                                  targetUid: inspectedPlayer.uid,
                                  roomCode: room.roomCode,
                                }),
                              });
                              showToast(`Invitación enviada a ${inspectedPlayer.displayName}`);
                            }}
                            className="w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Users className="w-3.5 h-3.5 text-[#f4d06f]" />
                            <span>Invitar a Mesa {room.roomCode}</span>
                          </button>
                        )}
                      </div>
                    )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Drag-to-Play Tile Preview */}
      {dragState && (
        <div
          aria-hidden="true"
          data-testid="dragging-tile-preview"
          style={{
            position: 'fixed',
            left: dragState.x - dragState.width / 2,
            top: dragState.y - dragState.height / 2,
            width: dragState.width,
            height: dragState.height,
            zIndex: 48,
            pointerEvents: 'none',
            transform: `scale(1.08) rotate(${
              dragState.hoverSide === 'left'
                ? '-16deg'
                : dragState.hoverSide === 'right'
                  ? '16deg'
                  : '-4deg'
            })`,
            transition: 'transform 120ms ease-out',
            willChange: 'transform',
          }}
        >
          <RealisticDominoFace
            firstPip={dragState.tile.a}
            secondPip={dragState.tile.b}
            skinId={user.activeSkin}
            orientation="vertical"
            selected
            highlighted={Boolean(dragState.hoverSide)}
          />
        </div>
      )}

      {/* Live Club News Push Alert */}
      {liveNewsAlert && (
        <div
          data-testid="live-news-alert"
          className="fixed top-14 sm:top-20 right-2 sm:right-4 z-50 w-[calc(100vw-1rem)] sm:w-80 rounded-2xl bg-[#14231d]/98 border-2 border-[#f4d06f] shadow-2xl p-3.5 pointer-events-auto space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#f4d06f] uppercase tracking-wider">
              <Megaphone className="w-4 h-4 shrink-0" />
              <span>Noticia del Club</span>
            </div>
            <button
              type="button"
              onClick={() => setLiveNewsAlert(null)}
              aria-label="Cerrar aviso"
              className="p-1 rounded-lg text-[#c7c0b3] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="text-xs font-bold text-white">{liveNewsAlert.title}</div>
          <p className="text-[11px] text-[#d5cec2] line-clamp-3">{liveNewsAlert.body}</p>
          <div className="flex items-center justify-between pt-1">
            <span className="text-[10px] text-emerald-300">Por {liveNewsAlert.authorName}</span>
            <button
              type="button"
              onClick={() => {
                setLiveNewsAlert(null);
                setInboxOpen(true);
                const maxId = clubNews.reduce((acc, item) => Math.max(acc, item.id), seenNewsId);
                if (maxId > seenNewsId) {
                  setSeenNewsId(maxId);
                  try {
                    localStorage.setItem(SEEN_NEWS_ID_KEY, String(maxId));
                  } catch {
                    // ignore
                  }
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-[#d4af37] hover:bg-[#e5c24f] text-[#111513] text-[11px] font-bold cursor-pointer"
            >
              Leer en Buzón
            </button>
          </div>
        </div>
      )}

      {/* Urgent Active Match Reconnect Floating Card (30s Grace Window) */}
      {isAuthenticated && shellState === 'title' && activeReconnectRoom && (
        <div
          data-testid="active-match-reconnect-banner"
          className="fixed bottom-20 sm:bottom-6 left-1/2 -translate-x-1/2 z-50 w-[calc(100vw-1rem)] max-w-md rounded-2xl bg-[#2a1608]/98 border-2 border-[#f4d06f] shadow-2xl p-3.5 sm:p-4 pointer-events-auto flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#f4d06f]">
              Partida en Curso · {Math.max(0, Math.ceil((activeReconnectRoom.deadlineMs - liveClockMs) / 1000))}s
            </div>
            <div className="text-xs font-bold text-white truncate">
              {activeReconnectRoom.title} ({activeReconnectRoom.roomCode})
            </div>
            <div className="text-[11px] text-amber-200">
              Reconecta antes de 30s o perderás la partida.
            </div>
          </div>
          <button
            type="button"
            data-testid="reconnect-active-match-btn"
            onClick={() => handleReconnectToRoom(activeReconnectRoom.roomCode)}
            className="px-3.5 py-2.5 rounded-xl bg-[#f5b400] hover:bg-[#ffc629] text-[#1a1204] text-xs font-extrabold shrink-0 shadow cursor-pointer"
          >
            Reconectar
          </button>
        </div>
      )}

      {/* Unexpected Connection Drop Recovery Overlay While At Table */}
      {(shellState === 'playing' || shellState === 'paused') && connectionLostBanner && (
        <div
          data-testid="table-connection-lost-overlay"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#070d0b]/85 pointer-events-auto"
        >
          <div className="w-full max-w-sm p-5 rounded-2xl bg-[#101c18] border-2 border-[#f4d06f] shadow-2xl text-center space-y-3.5">
            <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Conexión Interrumpida
            </div>
            <h3 className="font-display text-xl font-bold text-white">
              Reconectando ({Math.max(0, Math.ceil((connectionLostBanner.deadlineMs - liveClockMs) / 1000))}s)
            </h3>
            <p className="text-xs text-[#d5cec2]">
              Mesa {connectionLostBanner.roomCode}. Si pasan 30 segundos sin reconectar perderás la partida.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                data-testid="retry-table-reconnect-btn"
                onClick={() => handleReconnectToRoom(connectionLostBanner.roomCode)}
                className="flex-1 py-2.5 rounded-xl bg-[#d4af37] hover:bg-[#e5c24f] text-[#111513] font-bold text-xs cursor-pointer"
              >
                Reconectar Ahora
              </button>
              <button
                type="button"
                onClick={handleReturnToTitle}
                className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs cursor-pointer"
              >
                Ir al Club
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scheduled Event Near-Start Notification (Enter or Reject) */}
      {isAuthenticated && eventInviteAlert && (
        <div
          data-testid="event-starting-alert"
          role="dialog"
          aria-modal="true"
          aria-label="Notificación de Evento Próximo"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#070d0b]/80 pointer-events-auto"
        >
          <div className="w-full max-w-md rounded-3xl bg-[#101c18] border-2 border-[#f4d06f] shadow-2xl p-5 sm:p-6 space-y-4 text-center">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#d4af37]/20 border border-[#f4d06f]/50 flex items-center justify-center">
              <Trophy className="w-6 h-6 text-[#f4d06f]" />
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                ¡Evento Cerca de Comenzar! · Solo Jugadores Reales
              </div>
              <h3 className="font-display text-2xl font-bold text-white">
                {eventInviteAlert.name}
              </h3>
              <p className="text-xs text-[#d5cec2]">
                Categoría {eventInviteAlert.tier} · Premio {eventInviteAlert.prizePool.toLocaleString('es-ES')} monedas
              </p>
            </div>
            <div className="px-3.5 py-2 rounded-xl bg-[#0c1512] border border-white/10 text-xs font-mono-num text-[#f4d06f]">
              {(() => {
                const diffSec = Math.floor(
                  (new Date(eventInviteAlert.startsAt).getTime() - liveClockMs) / 1000,
                );
                if (diffSec <= 0) return '¡El evento ya está iniciando!';
                const mins = Math.floor(diffSec / 60);
                const secs = diffSec % 60;
                return `Comienza en ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
              })()}
            </div>
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={eventRespondBusy}
                data-testid="event-alert-reject-btn"
                onClick={async () => {
                  if (!idToken) return;
                  setEventRespondBusy(true);
                  try {
                    const res = await fetch(`/api/tournaments/${eventInviteAlert.id}/respond`, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${idToken}`,
                      },
                      body: JSON.stringify({ action: 'reject' }),
                    });
                    const data = await res.json();
                    if (res.ok) {
                      if (data.user) setUser(data.user);
                      setTournamentsVersion((v) => v + 1);
                      showToast('Rechazaste el evento. Se reembolsó tu inscripción.');
                      setEventInviteAlert(null);
                    } else {
                      showToast(data.error || 'No se pudo rechazar el evento');
                    }
                  } finally {
                    setEventRespondBusy(false);
                  }
                }}
                className="flex-1 py-3 rounded-xl bg-red-950/85 hover:bg-red-900 border border-red-400/50 text-red-100 font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
              >
                Rechazar
              </button>
              <button
                type="button"
                disabled={eventRespondBusy}
                data-testid="event-alert-enter-btn"
                onClick={async () => {
                  if (!idToken) return;
                  const ev = eventInviteAlert;
                  setEventRespondBusy(true);
                  try {
                    const res = await fetch(`/api/tournaments/${ev.id}/respond`, {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${idToken}`,
                      },
                      body: JSON.stringify({ action: 'accept' }),
                    });
                    if (res.ok) {
                      setEventInviteAlert(null);
                      setTournamentsVersion((v) => v + 1);
                      setShellState('playing');
                      connectAndJoinRoom({
                        mode: 'tournament',
                        tournamentId: ev.id,
                        playerCount: 2,
                        targetScore: ev.tier === 'Diamante' ? 200 : 100,
                        autoStart: false,
                        title: ev.name,
                      });
                    } else {
                      const data = await res.json();
                      showToast(data.error || 'No se pudo entrar al evento');
                    }
                  } finally {
                    setEventRespondBusy(false);
                  }
                }}
                className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-sm shadow-lg cursor-pointer disabled:opacity-50"
              >
                Entrar al Evento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notice */}
      {toastText && (
        <div className="fixed top-16 sm:top-28 left-1/2 -translate-x-1/2 max-w-[calc(100vw-1.5rem)] text-center z-50 pointer-events-none px-4 py-2 rounded-xl bg-[#162721] border border-[#d4af37]/50 text-xs font-semibold text-[#f5efe6] shadow-xl">
          {toastText}
        </div>
      )}
    </div>
  );
}

function OpponentBadge({
  position,
  player,
  seatVoice,
  disconnectRemainingSec,
  isTurn,
  teamLabel,
  isPartner = false,
  onInspect,
}: {
  position: 'left' | 'top' | 'right';
  player: {
    uid: string;
    displayName: string;
    avatarUrl?: string;
    score: number;
    hand: DominoTile[];
    handCount?: number;
    rankTier: string;
    level: number;
    connected?: boolean;
  };
  seatVoice?: { voiceActive?: boolean; voiceMuted?: boolean };
  disconnectRemainingSec?: number | null;
  isTurn: boolean;
  teamLabel?: string;
  isPartner?: boolean;
  onInspect?: () => void;
}) {
  const count = player.handCount ?? player.hand.length;
  const tileCount = Math.min(7, count);

  const containerClass =
    position === 'top'
      ? 'flex flex-col items-center gap-1.5'
      : position === 'left'
        ? 'flex flex-row items-center gap-1.5 sm:gap-2'
        : 'flex flex-row-reverse items-center gap-1.5 sm:gap-2';

  return (
    <div className={containerClass}>
      <button
        type="button"
        data-testid={`inspect-seat-${position}`}
        onClick={onInspect}
        title={`Ver perfil de ${player.displayName}`}
        className={`pointer-events-auto cursor-pointer text-left px-1.5 py-1 sm:px-3 sm:py-2 rounded-xl border transition-colors hover:border-[#f4d06f] ${
          isTurn
            ? 'bg-[#1a2e26]/95 border-[#f4d06f] shadow-[0_0_16px_rgba(244,208,111,0.28)]'
            : isPartner
              ? 'bg-[#0e221b]/94 border-emerald-400/50'
              : 'bg-[#0d1815]/92 border-white/15'
        }`}
      >
        <div className="flex items-center gap-1 sm:gap-2">
          {player.avatarUrl ? (
            <img
              src={player.avatarUrl}
              alt={player.displayName}
              className="w-5 h-5 sm:w-6 sm:h-6 rounded-full object-cover border border-[#d4af37]/60 shrink-0"
            />
          ) : (
            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#152620] border border-[#d4af37]/40 flex items-center justify-center text-[9px] sm:text-[10px] font-bold text-[#f4d06f] shrink-0">
              {player.displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <span className="text-[10px] sm:text-xs font-semibold text-white truncate max-w-[54px] sm:max-w-[115px]">
                {player.displayName}
              </span>
              {teamLabel && (
                <span
                  className={`text-[9px] sm:text-[10px] font-bold shrink-0 ${
                    isPartner ? 'text-emerald-300' : 'text-[#b8b0a2]'
                  }`}
                >
                  <span className="sm:hidden">{isPartner ? '·Par' : '·Riv'}</span>
                  <span className="hidden sm:inline">· {teamLabel}</span>
                </span>
              )}
              {seatVoice?.voiceActive && (
                <span
                  className={`inline-flex items-center ${seatVoice.voiceMuted ? 'text-red-300' : 'text-emerald-300'}`}
                  title={seatVoice.voiceMuted ? 'Micrófono silenciado' : 'En chat de voz'}
                >
                  {seatVoice.voiceMuted ? (
                    <MicOff className="w-3 h-3" />
                  ) : (
                    <Mic className="w-3 h-3" />
                  )}
                </span>
              )}
              {isTurn && <span className="hidden sm:inline text-[11px] font-bold text-[#f4d06f]">· Turno</span>}
            </div>
            <div className="text-[9px] sm:text-[11px] text-[#b8b0a2] font-mono-num whitespace-nowrap">
              {player.score}p · {count}f
              <span className="hidden sm:inline"> · {player.rankTier}</span>
            </div>
            {(disconnectRemainingSec !== null && disconnectRemainingSec !== undefined) ||
            player.connected === false ? (
              <div
                data-testid="seat-reconnect-timer"
                className="mt-0.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-[9px] sm:text-[10px] font-bold text-amber-200 font-mono-num"
              >
                <span>Reconectando</span>
                <span>
                  {disconnectRemainingSec !== null && disconnectRemainingSec !== undefined
                    ? `${disconnectRemainingSec}s`
                    : '30s'}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </button>

      {/* Face-down mini domino tiles anchored directly in front of each seat */}
      {tileCount > 0 && (
        <div
          className={
            position === 'top'
              ? 'flex flex-row gap-1 opacity-85'
              : 'hidden sm:flex flex-col gap-1 opacity-85'
          }
          aria-hidden="true"
        >
          {Array.from({ length: tileCount }).map((_, idx) => (
            <div
              key={idx}
              className={
                position === 'top'
                  ? 'w-2.5 h-4 sm:w-3 sm:h-5 rounded-[3px] bg-[#eae2d2] border border-[#19191b]/35 shadow-sm'
                  : 'w-5 h-2.5 rounded-[3px] bg-[#eae2d2] border border-[#19191b]/35 shadow-sm'
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
