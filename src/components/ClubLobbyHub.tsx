import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  Coins,
  Crown,
  Flame,
  Gift,
  Globe,
  Info,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Swords,
  Target,
  Trophy,
  User,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { ActiveModalTab, LeaderItem, RoomSummary, TournamentItem, UserProfile } from './LobbyModals';
import { ClubNewsItem, InboxRoomInvite, WelcomeStatus } from './WelcomeCalendarModal';
import { COIN_STAKE_PRESETS, GAME_RULE_VARIANTS, MATCH_TARGET_SCORES } from '../game/catalog';
import { GameMode, RoomVisibility, RuleVariant } from '../game/dominoEngine';

export type ClubHubTab = 'eventos' | 'misiones' | 'inicio' | 'puestos' | 'social';

export interface MissionItem {
  id: string;
  cadence: 'daily' | 'weekly';
  description: string;
  target: number;
  rewardCoins: number;
  rewardXp: number;
  modeHint: 'casual' | 'ranked' | '2v2';
  modeLabel: string;
  progress: number;
  completed: boolean;
  claimed: boolean;
}

export interface SocialPlayerCard {
  uid: string;
  username?: string | null;
  displayName: string;
  avatarUrl: string;
  level: number;
  elo: number;
  rankTier: string;
  wins: number;
  losses: number;
  coins: number;
  activeSkin?: string;
  isOnline: boolean;
  friendStatus: 'none' | 'friends' | 'pending_sent' | 'pending_received';
}

export interface FriendRecord {
  friendshipId: number;
  uid: string;
  username?: string | null;
  displayName: string;
  avatarUrl: string;
  level: number;
  elo: number;
  rankTier: string;
  wins: number;
  losses: number;
  coins: number;
  isOnline: boolean;
}

interface ClubLobbyHubProps {
  activeTab: ClubHubTab;
  onChangeTab: (tab: ClubHubTab) => void;
  user: UserProfile;
  idToken: string | null;
  adminToken: string | null;
  muted: boolean;
  onToggleMute: () => void;
  onSignOut: () => void;
  onOpenModal: (tab: ActiveModalTab) => void;
  onOpenWelcome: () => void;
  onOpenRules: () => void;
  onOpenInbox: () => void;
  onOpenChats: (tab?: 'global' | 'private', peer?: { uid: string; displayName: string; avatarUrl: string; level: number; rankTier: string; isOnline?: boolean }) => void;
  welcomeStatus: WelcomeStatus | null;
  unreadInboxCount: number;
  unreadChatsCount: number;
  onlineCount: number;
  quickMode: GameMode;
  setQuickMode: (m: GameMode) => void;
  quickRuleVariant: RuleVariant;
  setQuickRuleVariant: (v: RuleVariant) => void;
  quickPlayers: 2 | 3 | 4;
  setQuickPlayers: (n: 2 | 3 | 4) => void;
  quickTeamMode: boolean;
  setQuickTeamMode: (v: boolean) => void;
  quickTargetScore: number;
  setQuickTargetScore: (pts: number) => void;
  quickStakeCoins: number;
  setQuickStakeCoins: (coins: number) => void;
  roomsVersion: number;
  tournamentsVersion?: number;
  roomInvites: InboxRoomInvite[];
  clubNews?: ClubNewsItem[];
  dismissedNewsId?: number;
  onDismissNewsBanner?: (id: number) => void;
  onStartQuickMatch: (modeOverride?: GameMode) => void;
  onCreateFriendsRoom: () => void;
  onInspectPlayer: (base: {
    uid: string;
    displayName: string;
    avatarUrl?: string;
    isBot?: boolean;
    elo: number;
    rankTier: string;
    level: number;
    activeSkin?: string;
  }) => void;
  onUserUpdated: (u: UserProfile) => void;
  onShowToast: (msg: string) => void;
  incomingFriendRequests: FriendRecord[];
  friendsList: FriendRecord[];
  onRefreshFriends: () => Promise<void>;
  onRespondFriendRequest: (requesterUid: string, action: 'accept' | 'decline') => Promise<void>;
  onJoinOrCreateRoom: (opts: {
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
  }) => void;
}

export default function ClubLobbyHub({
  activeTab,
  onChangeTab,
  user,
  idToken,
  adminToken,
  muted,
  onToggleMute,
  onSignOut,
  onOpenModal,
  onOpenWelcome,
  onOpenRules,
  onOpenInbox,
  onOpenChats,
  welcomeStatus,
  unreadInboxCount,
  unreadChatsCount,
  onlineCount,
  quickMode,
  setQuickMode,
  quickRuleVariant,
  setQuickRuleVariant,
  quickPlayers,
  setQuickPlayers,
  quickTeamMode,
  setQuickTeamMode,
  quickTargetScore,
  setQuickTargetScore,
  quickStakeCoins,
  setQuickStakeCoins,
  roomsVersion,
  tournamentsVersion = 0,
  roomInvites,
  clubNews = [],
  dismissedNewsId = 0,
  onDismissNewsBanner,
  onStartQuickMatch,
  onCreateFriendsRoom,
  onInspectPlayer,
  onUserUpdated,
  onShowToast,
  incomingFriendRequests,
  friendsList,
  onRefreshFriends,
  onRespondFriendRequest,
  onJoinOrCreateRoom,
}: ClubLobbyHubProps) {
  const [menuOpen, setMenuOpen] = useState(false);

  // Creador de Sala
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const [creatorVisibility, setCreatorVisibility] = useState<RoomVisibility>('public');
  const [creatorMode, setCreatorMode] = useState<GameMode>('casual');
  const [creatorVariant, setCreatorVariant] = useState<RuleVariant>('classic');
  const [creatorPlayers, setCreatorPlayers] = useState<2 | 3 | 4>(4);
  const [creatorTeamMode, setCreatorTeamMode] = useState(true);
  const [creatorTargetScore, setCreatorTargetScore] = useState<number>(100);
  const [creatorAnteCoins, setCreatorAnteCoins] = useState<number>(100);
  const [creatorTitle, setCreatorTitle] = useState('');

  // Apuesta personalizada en Inicio
  const [stakeCustomMode, setStakeCustomMode] = useState<boolean>(false);

  // Eventos / Torneos
  const [tournaments, setTournaments] = useState<TournamentItem[]>([]);
  const [podiumSample, setPodiumSample] = useState<LeaderItem[]>([]);
  const [eventsBusy, setEventsBusy] = useState(false);
  const [eventNowMs, setEventNowMs] = useState(() => Date.now());

  // Misiones
  const [missionCadence, setMissionCadence] = useState<'daily' | 'weekly'>('daily');
  const [missions, setMissions] = useState<MissionItem[]>([]);
  const [countdownSec, setCountdownSec] = useState(0);
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null);

  // Puestos / Ranking
  const [rankingSort, setRankingSort] = useState<'wins' | 'coins'>('wins');
  const [leaders, setLeaders] = useState<LeaderItem[]>([]);
  const [rankingLoading, setRankingLoading] = useState(false);

  // Centro Social
  const [socialSubTab, setSocialSubTab] = useState<'amigos' | 'jugadores' | 'famoso'>('jugadores');
  const [socialQuery, setSocialQuery] = useState('');
  const [socialOnlineOnly, setSocialOnlineOnly] = useState(false);
  const [socialPlayers, setSocialPlayers] = useState<SocialPlayerCard[]>([]);
  const [socialOnlineCount, setSocialOnlineCount] = useState(onlineCount);
  const [socialLoading, setSocialLoading] = useState(false);

  useEffect(() => {
    setSocialOnlineCount(onlineCount);
  }, [onlineCount]);

  // Countdown timer tick for Missions
  useEffect(() => {
    if (countdownSec <= 0) return;
    const t = window.setInterval(() => {
      setCountdownSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [countdownSec > 0]);

  // Live 1s clock for Event countdowns when on Eventos tab
  useEffect(() => {
    if (activeTab !== 'eventos') return;
    setEventNowMs(Date.now());
    const t = window.setInterval(() => {
      setEventNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(t);
  }, [activeTab]);

  const loadTournaments = async () => {
    try {
      const [tRes, lRes] = await Promise.all([
        fetch('/api/tournaments'),
        fetch('/api/leaderboard?sort=elo'),
      ]);
      const tData = await tRes.json();
      const lData = await lRes.json();
      if (tData.tournaments) setTournaments(tData.tournaments);
      if (lData.leaders) setPodiumSample(lData.leaders.slice(0, 3));
    } catch {
      // ignore transient
    }
  };

  const loadMissions = async () => {
    if (!idToken) return;
    try {
      const res = await fetch('/api/missions', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (res.ok && data.missions) {
        setMissions(data.missions);
        setCountdownSec(data.secondsUntilDailyReset || 0);
      }
    } catch {
      // ignore
    }
  };

  const loadLeaderboard = async (sort: 'wins' | 'coins') => {
    setRankingLoading(true);
    try {
      const res = await fetch(`/api/leaderboard?sort=${sort}`);
      const data = await res.json();
      if (data.leaders) setLeaders(data.leaders);
    } catch {
      // ignore
    } finally {
      setRankingLoading(false);
    }
  };

  const loadSocialPlayers = async (
    q = socialQuery,
    onlyOnline = socialOnlineOnly,
    sortMode: 'recent' | 'famous' = socialSubTab === 'famoso' ? 'famous' : 'recent',
  ) => {
    if (!idToken) return;
    setSocialLoading(true);
    try {
      const params = new URLSearchParams({
        q: q.trim(),
        onlineOnly: onlyOnline ? '1' : '0',
        sort: sortMode,
      });
      const res = await fetch(`/api/social/players?${params.toString()}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.players)) {
        setSocialPlayers(data.players);
        if (typeof data.onlineCount === 'number') {
          setSocialOnlineCount(data.onlineCount);
        }
      }
    } catch {
      // ignore
    } finally {
      setSocialLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'eventos') {
      loadTournaments();
    } else if (activeTab === 'misiones') {
      loadMissions();
    } else if (activeTab === 'puestos') {
      loadLeaderboard(rankingSort);
    } else if (activeTab === 'social') {
      onRefreshFriends();
      loadSocialPlayers(
        socialQuery,
        socialOnlineOnly,
        socialSubTab === 'famoso' ? 'famous' : 'recent',
      );
    }
  }, [activeTab, rankingSort, socialSubTab, tournamentsVersion]);

  const formatCountdown = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
  };

  const handleClaimMission = async (missionId: string) => {
    if (!idToken || claimingMissionId) return;
    setClaimingMissionId(missionId);
    try {
      const res = await fetch('/api/missions/claim', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ missionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        onShowToast(data.error || 'No se pudo reclamar');
        return;
      }
      if (data.user) onUserUpdated(data.user);
      if (data.missions) setMissions(data.missions);
      onShowToast(`+${data.rewardCoins} monedas y +${data.rewardXp} XP reclamados`);
    } catch {
      onShowToast('Error al reclamar misión');
    } finally {
      setClaimingMissionId(null);
    }
  };

  const handleJoinTournament = async (t: TournamentItem) => {
    if (!idToken || eventsBusy) return;
    setEventsBusy(true);
    try {
      const res = await fetch(`/api/tournaments/${t.id}/join`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (!res.ok) {
        onShowToast(data.error || 'No se pudo inscribir');
        return;
      }
      if (data.user) onUserUpdated(data.user);
      onShowToast(`Inscrito en ${t.name}`);
      await loadTournaments();
    } catch {
      onShowToast('Error de conexión al inscribirse');
    } finally {
      setEventsBusy(false);
    }
  };

  const handleSendFriendRequest = async (targetUid: string) => {
    if (!idToken) return;
    try {
      const res = await fetch('/api/social/friends/request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ targetUid }),
      });
      const data = await res.json();
      if (!res.ok) {
        onShowToast(data.error || 'No se pudo enviar solicitud');
        return;
      }
      onShowToast(
        data.status === 'friends' ? '¡Ahora son amigos!' : 'Solicitud de amistad enviada',
      );
      await Promise.all([onRefreshFriends(), loadSocialPlayers()]);
    } catch {
      onShowToast('Error al enviar solicitud');
    }
  };

  const openRoomCreator = (visibility: RoomVisibility) => {
    setCreatorVisibility(visibility);
    setCreatorMode(quickMode === 'ranked' ? 'ranked' : 'casual');
    setCreatorVariant(quickRuleVariant);
    setCreatorPlayers(quickPlayers);
    setCreatorTeamMode(quickPlayers === 4 ? quickTeamMode : false);
    setCreatorTargetScore(quickTargetScore);
    setCreatorAnteCoins(quickStakeCoins);
    setCreatorTitle('');
    setCreateRoomOpen(true);
  };

  const claimableMissionsCount = missions.filter((m) => m.completed && !m.claimed).length;

  return (
    <div
      data-testid="club-hub"
      className="fixed inset-0 z-20 flex flex-col overflow-hidden pointer-events-none"
    >
      {/* ================================================================= */}
      {/* PERSISTENT TOP BAR + ACTION STRIP (SOLID & CRISP — NO OVERLAP)    */}
      {/* ================================================================= */}
      <header className="shrink-0 pointer-events-auto bg-[#160c07]/98 border-b border-[#d4af37]/40 shadow-xl px-2.5 sm:px-6 py-1.5 sm:py-2">
        <div className="max-w-5xl mx-auto space-y-1.5">
          {/* Row 1: Avatar + Coins + Sound */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              data-testid="top-profile-btn"
              onClick={() => onOpenModal('profile')}
              className="flex items-center gap-2.5 min-w-0 cursor-pointer group"
            >
              <div className="relative shrink-0">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.displayName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border-2 border-[#d4af37]"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#152620] border-2 border-[#d4af37] flex items-center justify-center text-xs font-display font-bold text-[#f4d06f]">
                    {user.displayName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <span className="absolute -bottom-1 -right-1 px-1.5 py-0.2 rounded-full bg-[#0c1512] border border-[#d4af37] text-[10px] font-mono-num font-bold text-[#f4d06f]">
                  {user.level}
                </span>
              </div>
              <div className="text-left min-w-0">
                <div className="text-xs sm:text-sm font-bold text-white truncate max-w-[120px] sm:max-w-[200px] group-hover:text-[#f4d06f] transition-colors">
                  {user.displayName}
                </div>
                <div className="text-[10px] text-emerald-300 font-semibold truncate">
                  {user.rankTier} · {user.elo} ELO
                </div>
              </div>
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onOpenModal('profile')}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#d4af37] hover:bg-[#e5c24f] text-[#111513] font-extrabold text-[11px] sm:text-xs shadow cursor-pointer"
                title="Tienda y Colección"
              >
                <Coins className="w-3.5 h-3.5" />
                <span data-testid="user-coins" className="font-mono-num">
                  {user.coins.toLocaleString('es-ES')}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
                className="p-2 rounded-xl bg-[#0c1512]/90 border border-white/15 text-[#e6dfd3] hover:border-[#d4af37] cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Row 2: Hamburger + Welcome Calendar + Monedas Gratis + Inbox */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <button
                  type="button"
                  data-testid="hamburger-menu-btn"
                  onClick={() => setMenuOpen((o) => !o)}
                  aria-label="Menú del Club"
                  className="p-2 rounded-xl bg-[#0c1512]/90 border border-white/15 hover:border-[#d4af37] text-[#f5efe6] cursor-pointer"
                >
                  {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                </button>

                {menuOpen && (
                  <div
                    data-testid="club-drawer-menu"
                    className="absolute left-0 top-11 z-50 w-56 rounded-2xl bg-[#101c18] border border-[#d4af37]/45 shadow-2xl p-2 space-y-1"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenModal('rooms');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-white hover:bg-white/10 cursor-pointer text-left"
                    >
                      <Users className="w-4 h-4 text-[#f4d06f]" />
                      <span>Salas Online y Código</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenModal('profile');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-white hover:bg-white/10 cursor-pointer text-left"
                    >
                      <Crown className="w-4 h-4 text-[#f4d06f]" />
                      <span>Mi Perfil y Tienda</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenModal('studio');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-white hover:bg-white/10 cursor-pointer text-left"
                    >
                      <Sparkles className="w-4 h-4 text-[#f4d06f]" />
                      <span>Estudio Creativo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenRules();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-white hover:bg-white/10 cursor-pointer text-left"
                    >
                      <BookOpen className="w-4 h-4 text-[#f4d06f]" />
                      <span>Reglas Dominicanas</span>
                    </button>
                    <button
                      type="button"
                      data-testid="open-admin-btn"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenModal('admin');
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-[#f4d06f] hover:bg-white/10 cursor-pointer text-left"
                    >
                      <Shield className="w-4 h-4" />
                      <span>
                        Panel Admin {user.role === 'admin' || adminToken ? '(Activo)' : ''}
                      </span>
                    </button>
                    <div className="h-[1px] bg-white/10 my-1" />
                    <button
                      type="button"
                      data-testid="logout-btn"
                      onClick={() => {
                        setMenuOpen(false);
                        onSignOut();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-300 hover:bg-red-950/60 cursor-pointer text-left"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Cerrar Sesión</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                data-testid="open-welcome-btn"
                onClick={onOpenWelcome}
                className="relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#0c1512]/90 border border-[#d4af37]/35 hover:border-[#f4d06f] text-[11px] font-bold text-[#f5efe6] cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5 text-[#f4d06f]" />
                <span>{welcomeStatus?.daysRemaining ?? 7} Días</span>
                {welcomeStatus?.canClaim && (
                  <span className="w-2 h-2 rounded-full bg-red-500" aria-label="Disponible" />
                )}
              </button>
            </div>

            <button
              type="button"
              data-testid="free-coins-btn"
              onClick={onOpenWelcome}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-emerald-700/90 hover:bg-emerald-600 border border-emerald-300/45 text-[10px] sm:text-[11px] font-extrabold text-white shadow cursor-pointer whitespace-nowrap shrink-0"
            >
              <Gift className="w-3.5 h-3.5 text-[#f4d06f] shrink-0" />
              <span>MONEDAS GRATIS</span>
            </button>

            <button
              type="button"
              data-testid="open-inbox-btn"
              onClick={onOpenInbox}
              aria-label="Buzón de solicitudes"
              className="relative p-2 rounded-xl bg-[#0c1512]/90 border border-[#d4af37]/35 hover:border-[#f4d06f] text-[#f4d06f] cursor-pointer"
            >
              <Mail className="w-4 h-4" />
              {unreadInboxCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadInboxCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* ================================================================= */}
      {/* MAIN SCROLLABLE CLUB CONTENT (min-h-0 PREVENTS MOBILE CLIPPING)   */}
      {/* ================================================================= */}
      <main className="flex-1 min-h-0 overflow-y-auto salon-scroll pointer-events-auto px-2.5 sm:px-6 pt-2.5 sm:pt-3 pb-28 sm:pb-24">
        <div className="max-w-5xl mx-auto">
          {/* --------------------------------------------------------------- */}
          {/* TAB 1: INICIO (LIMPIO: APUESTA + MODALIDAD + BUSCAR PARTIDA)    */}
          {/* --------------------------------------------------------------- */}
          {activeTab === 'inicio' && (() => {
            const latestNews = clubNews[0];
            const showNewsBanner = Boolean(latestNews && latestNews.id !== dismissedNewsId);
            const formatSummary =
              quickPlayers === 4 && quickTeamMode
                ? 'Parejas 2v2'
                : quickPlayers === 3
                  ? '3 Jugadores'
                  : quickPlayers === 2
                    ? '1v1'
                    : '4 Individual';
            return (
              <div className="max-w-xl mx-auto space-y-3.5">
                {showNewsBanner && latestNews && (
                  <div
                    data-testid="club-news-banner"
                    className="rounded-2xl bg-gradient-to-r from-[#2c1c0d]/95 via-[#182820]/96 to-[#101c18]/98 border border-[#d4af37]/55 px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[#d4af37]/20 border border-[#d4af37]/45 flex items-center justify-center text-[#f4d06f] shrink-0">
                        <Megaphone className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#f4d06f]">
                            Noticia del Club
                          </span>
                          <span className="text-xs font-bold text-white truncate">
                            {latestNews.title}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#d5cec2] truncate">
                          {latestNews.body}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        data-testid="club-news-banner-read"
                        onClick={onOpenInbox}
                        className="px-2.5 py-1 rounded-lg bg-[#d4af37] hover:bg-[#e5c24f] text-[#111513] text-[11px] font-bold cursor-pointer"
                      >
                        Ver
                      </button>
                      {onDismissNewsBanner && (
                        <button
                          type="button"
                          aria-label="Ocultar noticia"
                          onClick={() => onDismissNewsBanner(latestNews.id)}
                          className="p-1 rounded-lg text-[#b8b0a2] hover:text-white hover:bg-white/10 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div
                  data-testid="inicio-simple-card"
                  className="rounded-3xl bg-gradient-to-b from-[#26140b]/96 via-[#16100c]/96 to-[#0b1411]/98 border border-[#d4af37]/45 shadow-2xl p-3.5 sm:p-6 space-y-4 sm:space-y-5"
                >
                  {/* Clean Header */}
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#d4af37]/20">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src="/src/assets/images/domino_club_crest_1796370590905.jpg"
                        alt="Dominó Imperial"
                        className="w-10 h-10 rounded-xl object-cover border border-[#d4af37]/70 shrink-0"
                      />
                      <div className="min-w-0">
                        <h1 className="font-display text-lg sm:text-xl font-bold text-white leading-tight truncate">
                          Dominó Imperial
                        </h1>
                        <div className="text-[11px] font-semibold text-emerald-300">
                          {socialOnlineCount} jugadores conectados
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="open-rules-btn"
                      onClick={onOpenRules}
                      className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#0c1512] border border-[#d4af37]/40 hover:border-[#f4d06f] text-[11px] font-bold text-[#f4d06f] cursor-pointer"
                    >
                      <Info className="w-3.5 h-3.5" />
                      <span>REGLAS</span>
                    </button>
                  </div>

                  {/* Step 1: Select Bet (500 / 1,000 / 2,000 / Elegir) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold uppercase tracking-wider text-[#dfd5c7]">
                        1. Elige la Apuesta
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[#f4d06f]">
                        Pozo: {(quickStakeCoins * quickPlayers).toLocaleString('es-ES')} monedas
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {([500, 1000, 2000] as const).map((stake) => {
                        const active = !stakeCustomMode && quickStakeCoins === stake;
                        const canAfford = user.coins >= stake;
                        return (
                          <button
                            key={stake}
                            type="button"
                            data-testid={`stake-${stake}`}
                            onClick={() => {
                              setStakeCustomMode(false);
                              setQuickStakeCoins(stake);
                            }}
                            className={`py-2.5 px-2 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.98] flex flex-col items-center justify-center gap-0.5 ${
                              active
                                ? 'bg-gradient-to-b from-[#d4af37]/30 to-[#8a6a12]/30 border-[#f4d06f] shadow-[0_0_20px_rgba(244,208,111,0.22)]'
                                : 'bg-[#0c1512]/85 border-white/10 hover:border-[#d4af37]/40'
                            } ${!canAfford ? 'opacity-75' : ''}`}
                          >
                            <div className="flex items-center gap-1 text-[#f4d06f]">
                              <Coins className="w-4 h-4 shrink-0" />
                              <span
                                className={`font-mono-num text-base sm:text-lg font-extrabold ${
                                  active ? 'text-white' : 'text-[#f4d06f]'
                                }`}
                              >
                                {stake.toLocaleString('es-ES')}
                              </span>
                            </div>
                            <span className="text-[10px] font-semibold text-[#b8b0a2]">
                              monedas
                            </span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        data-testid="stake-custom"
                        onClick={() => setStakeCustomMode(true)}
                        className={`py-2.5 px-2 rounded-2xl border-2 transition-all cursor-pointer active:scale-[0.98] flex flex-col items-center justify-center gap-0.5 ${
                          stakeCustomMode
                            ? 'bg-gradient-to-b from-[#d4af37]/30 to-[#8a6a12]/30 border-[#f4d06f] shadow-[0_0_20px_rgba(244,208,111,0.22)]'
                            : 'bg-[#0c1512]/85 border-white/10 hover:border-[#d4af37]/40'
                        }`}
                      >
                        <div className="flex items-center gap-1 text-[#f4d06f]">
                          <Plus className="w-4 h-4 shrink-0" />
                          <span
                            className={`text-sm sm:text-base font-extrabold ${
                              stakeCustomMode ? 'text-white' : 'text-[#f4d06f]'
                            }`}
                          >
                            Elegir
                          </span>
                        </div>
                        <span className="text-[10px] font-semibold text-[#b8b0a2]">
                          {stakeCustomMode
                            ? `${quickStakeCoins.toLocaleString('es-ES')} m`
                            : 'Tu monto'}
                        </span>
                      </button>
                    </div>

                    {stakeCustomMode && (
                      <div
                        data-testid="stake-custom-panel"
                        className="p-3 rounded-2xl bg-[#0c1512]/95 border border-[#d4af37]/45 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-bold text-[#f4d06f]">
                            Elige tu apuesta (monedas)
                          </label>
                          <span className="text-[10px] text-[#b8b0a2] font-mono-num">
                            Saldo: {user.coins.toLocaleString('es-ES')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={50}
                            max={25000}
                            step={50}
                            data-testid="stake-custom-input"
                            value={quickStakeCoins}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              if (!Number.isFinite(raw)) return;
                              setQuickStakeCoins(Math.max(0, Math.min(25000, Math.round(raw))));
                            }}
                            className="flex-1 px-3 py-2 rounded-xl bg-[#070e0c] border border-white/20 text-sm font-mono-num font-bold text-white focus:outline-none focus:border-[#f4d06f]"
                          />
                          {([100, 250, 5000] as const).map((chip) => (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => setQuickStakeCoins(chip)}
                              className="px-2.5 py-2 rounded-xl bg-[#15241f] hover:bg-[#1e352d] border border-white/15 text-[11px] font-mono-num font-bold text-[#f4d06f] cursor-pointer shrink-0"
                            >
                              {chip.toLocaleString('es-ES')}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Step 2: Select Table Mode (Parejas, 3 Jugadores, 1v1, 4 Individual) */}
                  <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-[#dfd5c7]">
                      2. Modalidad de Mesa
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <button
                        type="button"
                        data-testid="format-2v2"
                        onClick={() => {
                          setQuickPlayers(4);
                          setQuickTeamMode(true);
                        }}
                        className={`py-3 px-2 rounded-2xl border-2 text-xs font-extrabold cursor-pointer transition-all active:scale-[0.98] ${
                          quickPlayers === 4 && quickTeamMode
                            ? 'bg-emerald-700/80 border-emerald-400 text-white shadow-lg'
                            : 'bg-[#0c1512]/85 border-white/10 text-[#c7c0b3] hover:text-white hover:border-white/25'
                        }`}
                      >
                        <div>Parejas</div>
                        <div className="text-[10px] font-semibold opacity-80 mt-0.5">2 vs 2</div>
                      </button>
                      <button
                        type="button"
                        data-testid="format-3p"
                        onClick={() => {
                          setQuickPlayers(3);
                          setQuickTeamMode(false);
                        }}
                        className={`py-3 px-2 rounded-2xl border-2 text-xs font-extrabold cursor-pointer transition-all active:scale-[0.98] ${
                          quickPlayers === 3
                            ? 'bg-emerald-700/80 border-emerald-400 text-white shadow-lg'
                            : 'bg-[#0c1512]/85 border-white/10 text-[#c7c0b3] hover:text-white hover:border-white/25'
                        }`}
                      >
                        <div>3 Jugadores</div>
                        <div className="text-[10px] font-semibold opacity-80 mt-0.5">Pozo</div>
                      </button>
                      <button
                        type="button"
                        data-testid="format-2p"
                        onClick={() => {
                          setQuickPlayers(2);
                          setQuickTeamMode(false);
                        }}
                        className={`py-3 px-2 rounded-2xl border-2 text-xs font-extrabold cursor-pointer transition-all active:scale-[0.98] ${
                          quickPlayers === 2
                            ? 'bg-emerald-700/80 border-emerald-400 text-white shadow-lg'
                            : 'bg-[#0c1512]/85 border-white/10 text-[#c7c0b3] hover:text-white hover:border-white/25'
                        }`}
                      >
                        <div>1 vs 1</div>
                        <div className="text-[10px] font-semibold opacity-80 mt-0.5">Duelo</div>
                      </button>
                      <button
                        type="button"
                        data-testid="format-4p"
                        onClick={() => {
                          setQuickPlayers(4);
                          setQuickTeamMode(false);
                        }}
                        className={`py-3 px-2 rounded-2xl border-2 text-xs font-extrabold cursor-pointer transition-all active:scale-[0.98] ${
                          quickPlayers === 4 && !quickTeamMode
                            ? 'bg-emerald-700/80 border-emerald-400 text-white shadow-lg'
                            : 'bg-[#0c1512]/85 border-white/10 text-[#c7c0b3] hover:text-white hover:border-white/25'
                        }`}
                      >
                        <div>4 Individual</div>
                        <div className="text-[10px] font-semibold opacity-80 mt-0.5">Todos vs todos</div>
                      </button>
                    </div>
                  </div>

                  {/* Step 3: Search Match (Normal vs Clasificatoria) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <button
                      type="button"
                      data-testid="search-classic-btn"
                      data-start="true"
                      onClick={() => onStartQuickMatch('casual')}
                      className="p-4 rounded-2xl bg-gradient-to-b from-[#7be024] to-[#3c8d0b] hover:brightness-105 border-2 border-[#d1ff94]/65 text-left shadow-[0_10px_28px_rgba(84,185,22,0.32)] active:scale-[0.98] transition-all cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-display font-extrabold text-base text-[#081502] leading-tight">
                          Partida Normal
                        </div>
                        <div className="text-[11px] font-bold text-[#143304] truncate mt-0.5">
                          {formatSummary} · {quickStakeCoins.toLocaleString('es-ES')} monedas
                        </div>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-[#0b1f03]/20 flex items-center justify-center shrink-0">
                        <Play className="w-5 h-5 text-[#081502] fill-current" />
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid="search-ranked-btn"
                      onClick={() => onStartQuickMatch('ranked')}
                      className="p-4 rounded-2xl bg-gradient-to-b from-[#ffcf48] via-[#e3a318] to-[#b56a08] hover:brightness-105 border-2 border-[#ffe99c]/70 text-left shadow-[0_10px_28px_rgba(227,163,24,0.3)] active:scale-[0.98] transition-all cursor-pointer flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-display font-extrabold text-base text-[#1c1002] leading-tight">
                          Clasificatoria
                        </div>
                        <div className="text-[11px] font-bold text-[#3b2204] truncate mt-0.5">
                          Ranked ELO · {quickStakeCoins.toLocaleString('es-ES')} monedas
                        </div>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-[#241302]/20 flex items-center justify-center shrink-0">
                        <Swords className="w-5 h-5 text-[#1c1002]" />
                      </div>
                    </button>
                  </div>

                  {/* Secondary Rooms Shortcuts */}
                  <div className="pt-2 border-t border-white/10 grid grid-cols-3 gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      data-testid="open-create-public-room-btn"
                      onClick={() => openRoomCreator('public')}
                      className="min-h-[40px] py-2 px-1.5 sm:px-2 rounded-xl bg-[#0c1512] hover:bg-white/10 border border-white/15 text-[10px] sm:text-[11px] font-bold text-emerald-300 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Sala Pública</span>
                    </button>
                    <button
                      type="button"
                      data-testid="open-create-private-room-btn"
                      onClick={() => openRoomCreator('private')}
                      className="min-h-[40px] py-2 px-1.5 sm:px-2 rounded-xl bg-[#0c1512] hover:bg-white/10 border border-white/15 text-[10px] sm:text-[11px] font-bold text-[#f4d06f] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Sala Privada</span>
                    </button>
                    <button
                      type="button"
                      data-testid="open-rooms-modal-btn"
                      onClick={() => onOpenModal('rooms')}
                      className="min-h-[40px] py-2 px-1.5 sm:px-2 rounded-xl bg-[#0c1512] hover:bg-white/10 border border-white/15 text-[10px] sm:text-[11px] font-bold text-[#e6dfd3] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Salas / Código</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* --------------------------------------------------------------- */}
          {/* TAB 2: EVENTOS (TORNEOS SEMANALES)                              */}
          {/* --------------------------------------------------------------- */}
          {activeTab === 'eventos' && (
            <div data-testid="tab-panel-eventos" className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="font-display text-2xl font-extrabold text-white tracking-wide">
                  EVENTOS Y TORNEOS
                </h1>
                <button
                  type="button"
                  onClick={() => onOpenModal('ranked')}
                  className="px-3 py-1.5 rounded-xl bg-[#0c1512] border border-[#d4af37]/40 text-xs font-bold text-[#f4d06f] cursor-pointer"
                >
                  Ver Llaves
                </button>
              </div>

              {tournaments.length === 0 ? (
                <div
                  data-testid="eventos-empty"
                  className="rounded-3xl bg-[#0c1613]/92 border border-[#d4af37]/35 p-8 text-center space-y-2"
                >
                  <Trophy className="w-8 h-8 text-[#f4d06f] mx-auto opacity-80" />
                  <div className="text-sm font-bold text-white">
                    No hay eventos activos en este momento
                  </div>
                  <p className="text-xs text-[#b8b0a2]">
                    Los administradores publicarán aquí los próximos torneos con premio y cupo de jugadores.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {tournaments.map((t, idx) => {
                    const isJoined = t.entries.some((e) => e.userUid === user.uid);
                    const isFull = t.entries.length >= t.maxPlayers;
                    const podiumOrder = [podiumSample[1], podiumSample[0], podiumSample[2]].filter(
                      Boolean,
                    );
                    return (
                      <div
                        key={t.id}
                        data-testid={`event-card-${t.id}`}
                        className={`rounded-3xl border-2 p-5 space-y-4 shadow-2xl ${
                          idx % 2 === 0
                            ? 'bg-gradient-to-b from-[#0e4a31]/95 to-[#082418]/98 border-emerald-400/45'
                            : 'bg-gradient-to-b from-[#422313]/95 to-[#1f1008]/98 border-[#d4af37]/45'
                        }`}
                      >
                        <div className="text-center space-y-2">
                          <h2 className="font-display text-xl font-extrabold text-white uppercase">
                            {t.name}
                          </h2>
                          <div className="inline-flex flex-wrap items-center justify-center gap-1.5 px-3.5 py-1 rounded-full bg-[#09120f]/90 border border-[#d4af37]/35 text-[11px] font-bold text-[#f4d06f]">
                            <span>{t.tier}</span>
                            <span>·</span>
                            <span>Premio {t.prizePool.toLocaleString('es-ES')}</span>
                            <span>·</span>
                            <span>
                              {t.entries.length}/{t.maxPlayers} reales
                            </span>
                          </div>
                          {t.startsAt && (
                            <div
                              data-testid={`event-countdown-${t.id}`}
                              className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono-num"
                            >
                              <span className="px-2.5 py-0.5 rounded-lg bg-[#09120f]/80 border border-white/15 text-[#e6dfd3]">
                                {new Date(t.startsAt).toLocaleString('es-ES', {
                                  day: '2-digit',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              {(() => {
                                const diffSec = Math.floor(
                                  (new Date(t.startsAt).getTime() - eventNowMs) / 1000,
                                );
                                if (diffSec <= 0) {
                                  return (
                                    <span className="px-2.5 py-0.5 rounded-lg bg-emerald-700/80 text-white font-bold">
                                      ¡En Curso! · Sin bots
                                    </span>
                                  );
                                }
                                const days = Math.floor(diffSec / 86400);
                                const hrs = Math.floor((diffSec % 86400) / 3600);
                                const mins = Math.floor((diffSec % 3600) / 60);
                                const secs = diffSec % 60;
                                const label =
                                  days > 0
                                    ? `${days}d ${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`
                                    : `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
                                return (
                                  <span className="px-2.5 py-0.5 rounded-lg bg-[#d4af37]/20 border border-[#f4d06f]/40 text-[#f4d06f] font-bold">
                                    Faltan {label}
                                  </span>
                                );
                              })()}
                            </div>
                          )}
                        </div>

                        {/* Top 3 Podium Preview */}
                        {podiumOrder.length > 0 && (
                          <div className="grid grid-cols-3 gap-2 items-end pt-1">
                            {podiumOrder.map((p, pIdx) => {
                              const rankNum = pIdx === 1 ? 1 : pIdx === 0 ? 2 : 3;
                              return (
                                <button
                                  key={p.uid}
                                  type="button"
                                  onClick={() =>
                                    onInspectPlayer({
                                      uid: p.uid,
                                      displayName: p.displayName,
                                      avatarUrl: p.avatarUrl,
                                      elo: p.elo,
                                      rankTier: p.rankTier,
                                      level: p.level,
                                    })
                                  }
                                  className={`p-2.5 rounded-2xl bg-[#30190e]/90 border text-center space-y-1 cursor-pointer hover:border-[#f4d06f] ${
                                    rankNum === 1
                                      ? 'border-[#f4d06f] -translate-y-1'
                                      : 'border-white/20'
                                  }`}
                                >
                                  <div className="text-[11px] font-mono-num font-extrabold text-[#f4d06f]">
                                    #{rankNum}
                                  </div>
                                  {p.avatarUrl ? (
                                    <img
                                      src={p.avatarUrl}
                                      alt={p.displayName}
                                      className="w-10 h-10 mx-auto rounded-full object-cover border border-[#d4af37]"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 mx-auto rounded-full bg-[#152620] border border-[#d4af37] flex items-center justify-center text-xs font-bold text-[#f4d06f]">
                                      {p.displayName.slice(0, 2).toUpperCase()}
                                    </div>
                                  )}
                                  <div className="text-[11px] font-bold text-white truncate">
                                    {p.displayName}
                                  </div>
                                  <div className="text-[10px] font-mono-num text-[#f4d06f]">
                                    {p.elo} ELO
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {!isJoined ? (
                          <button
                            type="button"
                            disabled={eventsBusy || isFull}
                            onClick={() => handleJoinTournament(t)}
                            data-testid={`join-event-btn-${t.id}`}
                            className="w-full py-3 rounded-2xl bg-[#f5b400] hover:bg-[#ffc629] disabled:opacity-50 text-[#1a1204] font-extrabold text-sm tracking-wide shadow-lg cursor-pointer"
                          >
                            {isFull
                              ? 'CUPO COMPLETO'
                              : `INSCRIBIRSE (${t.entryFee.toLocaleString('es-ES')} MONEDAS)`}
                          </button>
                        ) : (
                          <button
                            type="button"
                            data-testid={`enter-event-btn-${t.id}`}
                            onClick={() =>
                              onJoinOrCreateRoom({
                                mode: 'tournament',
                                tournamentId: t.id,
                                playerCount: 2,
                                targetScore: t.tier === 'Diamante' ? 200 : 100,
                                autoStart: false,
                                title: t.name,
                              })
                            }
                            className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm tracking-wide shadow-lg cursor-pointer flex items-center justify-center gap-2"
                          >
                            <Play className="w-4 h-4 fill-current" />
                            <span>ENTRAR AL EVENTO (SOLO REALES)</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* TAB 3: MISIONES (DIARIO / SEMANAL)                              */}
          {/* --------------------------------------------------------------- */}
          {activeTab === 'misiones' && (
            <div data-testid="tab-panel-misiones" className="max-w-xl mx-auto space-y-4">
              <div className="text-center space-y-3">
                <h1 className="font-display text-2xl font-extrabold text-white tracking-wide">
                  MISIONES
                </h1>
                <div className="grid grid-cols-2 p-1 rounded-full bg-[#091411] border border-white/15">
                  <button
                    type="button"
                    data-testid="missions-tab-daily"
                    onClick={() => setMissionCadence('daily')}
                    className={`py-2 rounded-full text-xs font-extrabold tracking-wide cursor-pointer transition-colors ${
                      missionCadence === 'daily'
                        ? 'bg-[#0e2d34] border border-cyan-400/60 text-[#f4d06f]'
                        : 'text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    DIARIO
                  </button>
                  <button
                    type="button"
                    data-testid="missions-tab-weekly"
                    onClick={() => setMissionCadence('weekly')}
                    className={`py-2 rounded-full text-xs font-extrabold tracking-wide cursor-pointer transition-colors ${
                      missionCadence === 'weekly'
                        ? 'bg-[#0e2d34] border border-cyan-400/60 text-[#f4d06f]'
                        : 'text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    SEMANAL
                  </button>
                </div>

                {countdownSec > 0 && (
                  <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-[#09120f] border border-white/10 text-xs font-mono-num text-[#f4d06f]">
                    <Target className="w-3.5 h-3.5" />
                    <span>Reinicio en {formatCountdown(countdownSec)}</span>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                {missions
                  .filter((m) => m.cadence === missionCadence)
                  .map((m) => {
                    const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
                    return (
                      <div
                        key={m.id}
                        className="rounded-2xl bg-[#efe3cf] text-[#22160c] border-2 border-[#9a6332] shadow-lg p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
                          <p className="text-xs sm:text-sm font-bold leading-snug min-w-[150px] flex-1">
                            {m.description}
                          </p>
                          <div className="text-center shrink-0">
                            <div className="text-[10px] font-extrabold uppercase text-[#7a4b1e]">
                              PREMIO
                            </div>
                            <div className="font-mono-num text-sm font-extrabold text-[#1a1208] flex items-center gap-1">
                              <Coins className="w-3.5 h-3.5 text-[#c88a12]" />
                              <span>{m.rewardCoins.toLocaleString('es-ES')}</span>
                            </div>
                          </div>
                          {m.claimed ? (
                            <span className="px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold shrink-0">
                              Reclamada
                            </span>
                          ) : m.completed ? (
                            <button
                              type="button"
                              disabled={claimingMissionId === m.id}
                              onClick={() => handleClaimMission(m.id)}
                              className="px-3.5 py-2 rounded-xl bg-[#d4af37] hover:bg-[#e5c24f] text-[#111513] text-xs font-extrabold shadow cursor-pointer shrink-0"
                            >
                              Reclamar
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (m.modeHint === '2v2') {
                                  setQuickMode('casual');
                                  setQuickPlayers(4);
                                  setQuickTeamMode(true);
                                } else if (m.modeHint === 'ranked') {
                                  setQuickMode('ranked');
                                } else {
                                  setQuickMode('casual');
                                }
                                onChangeTab('inicio');
                              }}
                              className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-extrabold cursor-pointer shrink-0"
                            >
                              Jugar {m.modeLabel}
                            </button>
                          )}
                        </div>

                        <div className="space-y-1">
                          <div className="text-center font-mono-num text-xs font-extrabold text-[#473018]">
                            {m.progress}/{m.target}
                          </div>
                          <div className="h-2.5 w-full rounded-full bg-[#cdb797] overflow-hidden">
                            <div
                              className="h-full bg-emerald-600 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* TAB 4: PUESTOS (CLASIFICACIONES)                                */}
          {/* --------------------------------------------------------------- */}
          {activeTab === 'puestos' && (
            <div data-testid="tab-panel-puestos" className="max-w-xl mx-auto space-y-4">
              <div className="text-center space-y-3">
                <h1 className="font-display text-2xl font-extrabold text-white tracking-wide">
                  CLASIFICACIONES
                </h1>
                <div className="grid grid-cols-2 p-1 rounded-full bg-[#091411] border border-white/15">
                  <button
                    type="button"
                    data-testid="ranking-sort-wins"
                    onClick={() => setRankingSort('wins')}
                    className={`py-2 px-2 rounded-full text-[11px] sm:text-xs font-extrabold tracking-wide cursor-pointer transition-colors ${
                      rankingSort === 'wins'
                        ? 'bg-[#0e2d34] border border-cyan-400/60 text-[#f4d06f]'
                        : 'text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    EL QUE MÁS HA GANADO
                  </button>
                  <button
                    type="button"
                    data-testid="ranking-sort-coins"
                    onClick={() => setRankingSort('coins')}
                    className={`py-2 px-2 rounded-full text-[11px] sm:text-xs font-extrabold tracking-wide cursor-pointer transition-colors ${
                      rankingSort === 'coins'
                        ? 'bg-[#0e2d34] border border-cyan-400/60 text-[#f4d06f]'
                        : 'text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    EL MÁS RICO
                  </button>
                </div>
                <p className="text-xs text-[#b8b0a2]">
                  Toca cualquier jugador para ver su perfil, agregarlo o enviarle mensaje.
                </p>
              </div>

              <div className="space-y-2">
                {rankingLoading ? (
                  <div className="py-10 text-center text-xs text-[#b8b0a2]">
                    Cargando clasificación...
                  </div>
                ) : leaders.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#b8b0a2]">
                    Aún no hay jugadores registrados en el ranking.
                  </div>
                ) : (
                  leaders.map((l, idx) => {
                    const isTop3 = idx < 3;
                    return (
                      <button
                        key={l.uid}
                        type="button"
                        onClick={() =>
                          onInspectPlayer({
                            uid: l.uid,
                            displayName: l.displayName,
                            avatarUrl: l.avatarUrl,
                            elo: l.elo,
                            rankTier: l.rankTier,
                            level: l.level,
                          })
                        }
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border-2 text-left cursor-pointer transition-colors ${
                          isTop3
                            ? 'bg-gradient-to-r from-[#4b2713] to-[#2e170a] border-[#d4af37]/75 hover:border-[#f4d06f]'
                            : 'bg-[#361c0f]/90 border-white/10 hover:border-[#d4af37]/45'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-7 text-center font-mono-num text-sm font-extrabold shrink-0 ${
                              idx === 0
                                ? 'text-[#f4d06f]'
                                : idx === 1
                                  ? 'text-slate-200'
                                  : idx === 2
                                    ? 'text-amber-400'
                                    : 'text-[#c7c0b3]'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div className="relative shrink-0">
                            {l.avatarUrl ? (
                              <img
                                src={l.avatarUrl}
                                alt={l.displayName}
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 rounded-full object-cover border border-[#d4af37]"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-full bg-[#152620] border border-[#d4af37]/60 flex items-center justify-center text-xs font-bold text-[#f4d06f]">
                                {l.displayName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <span className="absolute -bottom-1 -right-1 px-1 rounded-full bg-[#0c1512] border border-white/25 text-[9px] font-mono-num font-bold text-white">
                              {l.level}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">
                              {l.displayName}
                            </div>
                            <div className="text-[11px] text-[#c7c0b3]">
                              {l.rankTier} · {l.elo} ELO
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          {rankingSort === 'coins' ? (
                            <div className="flex items-center gap-1 font-mono-num text-sm font-extrabold text-[#f4d06f]">
                              <Coins className="w-3.5 h-3.5" />
                              <span>{l.coins.toLocaleString('es-ES')}</span>
                            </div>
                          ) : (
                            <div className="font-mono-num text-sm font-extrabold text-emerald-300">
                              {l.wins} vic.
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* --------------------------------------------------------------- */}
          {/* TAB 5: SOCIAL (AMIGOS / JUGADORES / MÁS FAMOSO)                 */}
          {/* --------------------------------------------------------------- */}
          {activeTab === 'social' && (
            <div data-testid="tab-panel-social" className="max-w-xl mx-auto space-y-4">
              <div className="text-center space-y-3">
                <h1 className="font-display text-2xl font-extrabold text-white tracking-wide">
                  CENTRO SOCIAL
                </h1>

                <div className="grid grid-cols-3 p-1 rounded-full bg-[#091411] border border-white/15">
                  <button
                    type="button"
                    data-testid="social-tab-amigos"
                    onClick={() => setSocialSubTab('amigos')}
                    className={`py-2 rounded-full text-xs font-extrabold cursor-pointer transition-colors ${
                      socialSubTab === 'amigos'
                        ? 'bg-[#0e2d34] border border-cyan-400/60 text-[#f4d06f]'
                        : 'text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    Amigos ({friendsList.length})
                  </button>
                  <button
                    type="button"
                    data-testid="social-tab-jugadores"
                    onClick={() => setSocialSubTab('jugadores')}
                    className={`py-2 rounded-full text-xs font-extrabold cursor-pointer transition-colors ${
                      socialSubTab === 'jugadores'
                        ? 'bg-[#0e2d34] border border-cyan-400/60 text-[#f4d06f]'
                        : 'text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    Jugadores
                  </button>
                  <button
                    type="button"
                    data-testid="social-tab-famoso"
                    onClick={() => setSocialSubTab('famoso')}
                    className={`py-2 rounded-full text-xs font-extrabold cursor-pointer transition-colors ${
                      socialSubTab === 'famoso'
                        ? 'bg-[#0e2d34] border border-cyan-400/60 text-[#f4d06f]'
                        : 'text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    Más Famoso
                  </button>
                </div>

                <div className="text-xs font-extrabold tracking-wide text-white">
                  <span className="font-mono-num text-emerald-400">{socialOnlineCount}</span>{' '}
                  USUARIOS ONLINE
                </div>
              </div>

              {socialSubTab === 'amigos' ? (
                <div className="space-y-4">
                  {incomingFriendRequests.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-[#f4d06f] uppercase tracking-wider">
                        Solicitudes Recibidas ({incomingFriendRequests.length})
                      </div>
                      {incomingFriendRequests.map((req) => (
                        <div
                          key={req.uid}
                          className="p-3 rounded-2xl bg-[#15241f] border border-[#d4af37]/40 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-10 h-10 rounded-full bg-[#0c1512] border border-[#d4af37] flex items-center justify-center text-xs font-bold text-[#f4d06f] shrink-0">
                              {req.displayName.slice(0, 2).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {req.displayName}
                              </div>
                              <div className="text-[11px] text-[#9c9488]">
                                {req.rankTier} · Nv.{req.level}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onRespondFriendRequest(req.uid, 'accept')}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer flex items-center gap-1"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Aceptar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onRespondFriendRequest(req.uid, 'decline')}
                              className="p-2 rounded-xl bg-white/10 hover:bg-red-900/70 text-[#e6dfd3] cursor-pointer"
                            >
                              <UserX className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold text-[#c7c0b3] uppercase tracking-wider">
                        Mis Amigos ({friendsList.length})
                      </div>
                      <button
                        type="button"
                        onClick={onRefreshFriends}
                        className="p-1.5 rounded-lg text-[#c7c0b3] hover:text-white cursor-pointer"
                        title="Actualizar lista"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {friendsList.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-[#0c1613]/90 border border-white/10 text-center space-y-2">
                        <p className="text-xs text-[#9c9488]">
                          Todavía no tienes amigos añadidos. Busca jugadores en la pestaña "Jugadores" para agregarlos.
                        </p>
                        <button
                          type="button"
                          onClick={() => setSocialSubTab('jugadores')}
                          className="px-4 py-2 rounded-xl bg-[#d4af37] text-[#111513] text-xs font-bold cursor-pointer"
                        >
                          Buscar Jugadores
                        </button>
                      </div>
                    ) : (
                      friendsList.map((f) => (
                        <div
                          key={f.uid}
                          className="p-3 rounded-2xl bg-[#0c1613]/95 border border-white/10 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onInspectPlayer({
                                uid: f.uid,
                                displayName: f.displayName,
                                avatarUrl: f.avatarUrl,
                                elo: f.elo,
                                rankTier: f.rankTier,
                                level: f.level,
                              })
                            }
                            className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                          >
                            <div className="relative shrink-0">
                              {f.avatarUrl ? (
                                <img
                                  src={f.avatarUrl}
                                  alt={f.displayName}
                                  className="w-10 h-10 rounded-full object-cover border border-[#d4af37]"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-full bg-[#152620] border border-[#d4af37]/60 flex items-center justify-center text-xs font-bold text-[#f4d06f]">
                                  {f.displayName.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <span
                                className={`absolute -top-0.5 -left-0.5 w-3 h-3 rounded-full border-2 border-[#0c1613] ${
                                  f.isOnline ? 'bg-emerald-400' : 'bg-white/25'
                                }`}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs sm:text-sm font-bold text-white truncate">
                                {f.displayName}
                              </div>
                              <div className="text-[11px] text-[#9c9488]">
                                {f.isOnline ? 'En línea' : 'Desconectado'} · Nv.{f.level}
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onOpenChats('private', {
                                  uid: f.uid,
                                  displayName: f.displayName,
                                  avatarUrl: f.avatarUrl,
                                  level: f.level,
                                  rankTier: f.rankTier,
                                  isOnline: f.isOnline,
                                })
                              }
                              className="px-3 py-1.5 rounded-xl bg-[#d4af37] hover:bg-[#e5c24f] text-[#111513] text-xs font-bold cursor-pointer flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Chat</span>
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Search Input + Solo Online Toggle */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadSocialPlayers();
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      data-testid="social-search-input"
                      value={socialQuery}
                      onChange={(e) => setSocialQuery(e.target.value)}
                      placeholder="Buscar usuario o nombre..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#091411] border border-white/15 text-xs sm:text-sm text-white placeholder-[#7f786b] focus:outline-none focus:border-[#d4af37]"
                    />
                    <button
                      type="submit"
                      data-testid="social-search-btn"
                      aria-label="Buscar jugadores"
                      className="p-2.5 rounded-xl bg-[#f5b400] hover:bg-[#ffc629] text-[#111513] font-bold cursor-pointer"
                    >
                      <Search className="w-5 h-5" />
                    </button>
                  </form>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#f4d06f] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={socialOnlineOnly}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setSocialOnlineOnly(checked);
                        loadSocialPlayers(socialQuery, checked);
                      }}
                      className="w-4 h-4 accent-emerald-500 rounded"
                    />
                    <span>Buscar solo online</span>
                  </label>

                  {socialLoading ? (
                    <div className="py-10 text-center text-xs text-[#9c9488]">
                      Buscando jugadores...
                    </div>
                  ) : socialPlayers.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#9c9488]">
                      No se encontraron jugadores con ese criterio.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3 pt-1">
                      {socialPlayers.map((p) => (
                        <div
                          key={p.uid}
                          className="p-2 rounded-2xl bg-[#0c1613]/85 border border-white/10 hover:border-[#d4af37]/50 flex flex-col items-center text-center gap-1.5"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onInspectPlayer({
                                uid: p.uid,
                                displayName: p.displayName,
                                avatarUrl: p.avatarUrl,
                                elo: p.elo,
                                rankTier: p.rankTier,
                                level: p.level,
                                activeSkin: p.activeSkin,
                              })
                            }
                            className="relative cursor-pointer"
                            title={`Ver perfil de ${p.displayName}`}
                          >
                            {p.avatarUrl ? (
                              <img
                                src={p.avatarUrl}
                                alt={p.displayName}
                                referrerPolicy="no-referrer"
                                className="w-14 h-14 rounded-full object-cover border-2 border-[#d4af37]/70"
                              />
                            ) : (
                              <div className="w-14 h-14 rounded-full bg-[#152620] border-2 border-[#d4af37]/60 flex items-center justify-center text-sm font-display font-bold text-[#f4d06f]">
                                {p.displayName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            {p.isOnline && (
                              <span
                                className="absolute top-0 left-0 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#0c1613]"
                                title="En línea"
                              />
                            )}
                            <span className="absolute -bottom-1 -right-1 px-1.5 rounded-full bg-[#0c1512] border border-white/30 text-[10px] font-mono-num font-bold text-white">
                              {p.level}
                            </span>
                          </button>
                          <div className="text-[11px] font-bold text-white truncate w-full">
                            {p.displayName}
                          </div>
                          <div className="flex items-center gap-1 w-full">
                            {p.friendStatus === 'friends' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenChats('private', {
                                    uid: p.uid,
                                    displayName: p.displayName,
                                    avatarUrl: p.avatarUrl,
                                    level: p.level,
                                    rankTier: p.rankTier,
                                    isOnline: p.isOnline,
                                  })
                                }
                                className="flex-1 py-1 rounded-lg bg-emerald-700/75 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Chat
                              </button>
                            ) : p.friendStatus === 'pending_sent' ? (
                              <span className="flex-1 py-1 rounded-lg bg-white/10 text-[#b8b0a2] text-[10px] font-semibold">
                                Enviada
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleSendFriendRequest(p.uid)}
                                className="flex-1 py-1 rounded-lg bg-[#d4af37]/20 hover:bg-[#d4af37] hover:text-[#111513] border border-[#d4af37]/40 text-[#f4d06f] text-[10px] font-bold cursor-pointer flex items-center justify-center gap-0.5 transition-colors"
                              >
                                <UserPlus className="w-3 h-3" />
                                <span>Amigo</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* ================================================================= */}
      {/* MODAL CREADOR DE SALA (REGLAS, VISIBILIDAD Y MONEDAS AL GUSTO)    */}
      {/* ================================================================= */}
      {createRoomOpen && (
        <div
          data-testid="create-room-modal"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#050b09]/82 pointer-events-auto"
          onClick={() => setCreateRoomOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-3xl bg-[#101c18] border-2 border-[#d4af37]/50 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#0b1512]">
              <div className="flex items-center gap-2 text-[#f4d06f] font-display font-bold text-base">
                {creatorVisibility === 'public' ? (
                  <Globe className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Lock className="w-4 h-4 text-[#f4d06f]" />
                )}
                <span>Crear Sala Personalizada</span>
              </div>
              <button
                type="button"
                data-testid="close-create-room-btn"
                onClick={() => setCreateRoomOpen(false)}
                aria-label="Cerrar creador de sala"
                className="p-1.5 rounded-lg text-[#c7c0b3] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto salon-scroll p-4 sm:p-5 space-y-4">
              {/* Visibilidad Pública vs Privada */}
              <div>
                <label className="block text-xs font-bold text-[#c7c0b3] mb-1.5">
                  Visibilidad de la Sala
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    data-testid="creator-visibility-public"
                    onClick={() => setCreatorVisibility('public')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      creatorVisibility === 'public'
                        ? 'bg-emerald-600 border-emerald-300 text-white shadow'
                        : 'bg-[#0c1512] border-white/10 text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    <Globe className="w-4 h-4" />
                    <span>Sala Pública</span>
                  </button>
                  <button
                    type="button"
                    data-testid="creator-visibility-private"
                    onClick={() => setCreatorVisibility('private')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      creatorVisibility === 'private'
                        ? 'bg-[#d4af37] border-[#ffe38a] text-[#111513] shadow'
                        : 'bg-[#0c1512] border-white/10 text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    <Lock className="w-4 h-4" />
                    <span>Sala Privada (Código)</span>
                  </button>
                </div>
              </div>

              {/* Tipo de Partida & Reglas */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCreatorMode('casual')}
                  className={`py-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                    creatorMode === 'casual'
                      ? 'bg-[#f5efe6] text-[#8f1d1d] shadow'
                      : 'bg-[#0c1512] border border-white/10 text-[#c7c0b3]'
                  }`}
                >
                  Partida Clásica
                </button>
                <button
                  type="button"
                  onClick={() => setCreatorMode('ranked')}
                  className={`py-2 rounded-xl text-xs font-extrabold cursor-pointer ${
                    creatorMode === 'ranked'
                      ? 'bg-[#d4af37] text-[#111513] shadow'
                      : 'bg-[#0c1512] border border-white/10 text-[#c7c0b3]'
                  }`}
                >
                  Clasificatoria ELO
                </button>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#c7c0b3] mb-1.5">
                  Cómo Jugar (Modo de Reglas)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {GAME_RULE_VARIANTS.map((rv) => (
                    <button
                      key={rv.id}
                      type="button"
                      onClick={() => setCreatorVariant(rv.id)}
                      className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                        creatorVariant === rv.id
                          ? 'bg-[#d4af37]/20 border-[#f4d06f] text-white'
                          : 'bg-[#0c1512] border-white/10 text-[#c7c0b3] hover:text-white'
                      }`}
                    >
                      <div className="text-xs font-bold">{rv.label}</div>
                      <div className="text-[10px] text-[#f4d06f]">{rv.badge}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Formato & Meta */}
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: '2v2', players: 4 as const, team: true },
                  { label: '3 Jug.', players: 3 as const, team: false },
                  { label: '4 Solo', players: 4 as const, team: false },
                  { label: '1v1', players: 2 as const, team: false },
                ].map((fmt) => {
                  const active = creatorPlayers === fmt.players && creatorTeamMode === fmt.team;
                  return (
                    <button
                      key={fmt.label}
                      type="button"
                      onClick={() => {
                        setCreatorPlayers(fmt.players);
                        setCreatorTeamMode(fmt.team);
                      }}
                      className={`py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                        active
                          ? 'bg-emerald-700 border-emerald-400 text-white'
                          : 'bg-[#0c1512] border-white/10 text-[#c7c0b3]'
                      }`}
                    >
                      {fmt.label}
                    </button>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#c7c0b3] mb-1.5">
                  Meta de Puntos
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {MATCH_TARGET_SCORES.map((pts) => (
                    <button
                      key={pts}
                      type="button"
                      onClick={() => setCreatorTargetScore(pts)}
                      className={`py-2 rounded-xl font-mono-num text-xs font-extrabold cursor-pointer ${
                        creatorTargetScore === pts
                          ? 'bg-[#d4af37] text-[#111513]'
                          : 'bg-[#0c1512] border border-white/10 text-[#c7c0b3]'
                      }`}
                    >
                      {pts} pts
                    </button>
                  ))}
                </div>
              </div>

              {/* Monedas (Elegidas por el creador) */}
              <div className="p-3.5 rounded-2xl bg-[#0c1512] border border-[#d4af37]/30 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#f4d06f] flex items-center gap-1.5">
                    <Coins className="w-4 h-4" />
                    <span>De cuántas monedas</span>
                  </span>
                  <span className="font-mono-num font-extrabold text-emerald-300">
                    Pozo Total: {(creatorAnteCoins * creatorPlayers).toLocaleString('es-ES')}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {COIN_STAKE_PRESETS.map((stake) => (
                    <button
                      key={stake}
                      type="button"
                      data-testid={`creator-stake-${stake}`}
                      onClick={() => setCreatorAnteCoins(stake)}
                      className={`px-2.5 py-1.5 rounded-lg font-mono-num text-xs font-bold cursor-pointer ${
                        creatorAnteCoins === stake
                          ? 'bg-[#d4af37] text-[#111513]'
                          : 'bg-[#15241f] text-[#d5cec2] hover:bg-white/10'
                      }`}
                    >
                      {stake === 0 ? 'Gratis' : stake.toLocaleString('es-ES')}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={25000}
                    step={50}
                    data-testid="creator-custom-coins-input"
                    value={creatorAnteCoins}
                    onChange={(e) =>
                      setCreatorAnteCoins(
                        Math.max(0, Math.min(25000, Number(e.target.value) || 0)),
                      )
                    }
                    className="w-32 px-3 py-2 rounded-xl bg-[#15241f] border border-white/15 font-mono-num text-xs font-bold text-[#f4d06f] focus:outline-none focus:border-[#d4af37]"
                  />
                  <span className="text-[11px] text-[#9c9488]">
                    Tu saldo: <strong className="text-white">{user.coins.toLocaleString('es-ES')}</strong>
                  </span>
                </div>
              </div>

              <input
                type="text"
                data-testid="creator-room-title-input"
                value={creatorTitle}
                onChange={(e) => setCreatorTitle(e.target.value)}
                maxLength={40}
                placeholder="Nombre de la sala (opcional)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0c1512] border border-white/15 text-xs text-white placeholder-[#7f786b] focus:outline-none focus:border-[#d4af37]"
              />
            </div>

            <div className="shrink-0 p-4 border-t border-white/10 bg-[#0b1512] grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="creator-submit-wait-btn"
                onClick={() => {
                  if (creatorAnteCoins > user.coins) {
                    onShowToast('No tienes suficientes monedas para esa apuesta.');
                    return;
                  }
                  setCreateRoomOpen(false);
                  onJoinOrCreateRoom({
                    mode: creatorMode,
                    ruleVariant: creatorVariant,
                    visibility: creatorVisibility,
                    playerCount: creatorPlayers,
                    teamMode: creatorTeamMode,
                    targetScore: creatorTargetScore,
                    anteCoins: creatorAnteCoins,
                    title: creatorTitle.trim() || undefined,
                    autoStart: false,
                  });
                }}
                className="py-3 px-4 rounded-xl bg-gradient-to-b from-[#78db22] to-[#3c8d0b] text-[#081502] font-extrabold text-sm shadow cursor-pointer"
              >
                {creatorVisibility === 'public' ? 'Abrir Sala Pública' : 'Abrir Sala Privada'}
              </button>
              <button
                type="button"
                data-testid="creator-submit-bots-btn"
                onClick={() => {
                  if (creatorAnteCoins > user.coins) {
                    onShowToast('No tienes suficientes monedas para esa apuesta.');
                    return;
                  }
                  setCreateRoomOpen(false);
                  onJoinOrCreateRoom({
                    mode: creatorMode,
                    ruleVariant: creatorVariant,
                    visibility: creatorVisibility,
                    playerCount: creatorPlayers,
                    teamMode: creatorTeamMode,
                    targetScore: creatorTargetScore,
                    anteCoins: creatorAnteCoins,
                    title: creatorTitle.trim() || undefined,
                    autoStart: true,
                  });
                }}
                className="py-3 px-4 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-sm cursor-pointer"
              >
                Iniciar Ya (con Bots)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* FLOATING CHATS BUTTON                                             */}
      {/* ================================================================= */}
      <button
        type="button"
        data-testid="open-chats-btn"
        onClick={() => onOpenChats('global')}
        className="pointer-events-auto fixed right-2.5 sm:right-6 bottom-[calc(68px+env(safe-area-inset-bottom))] z-30 flex items-center gap-1.5 px-3 sm:px-4 py-2 sm:py-2.5 rounded-2xl bg-[#f5b400] hover:bg-[#ffc629] border-2 border-[#fff0b3]/60 text-[#1a1204] font-extrabold text-xs sm:text-sm shadow-2xl active:scale-[0.97] transition-transform cursor-pointer"
      >
        <span>CHATS</span>
        <MessageCircle className="w-4 h-4 fill-current" />
        {unreadChatsCount > 0 && (
          <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-red-600 text-white text-[10px] font-bold">
            {unreadChatsCount}
          </span>
        )}
      </button>

      {/* ================================================================= */}
      {/* PERSISTENT 5-TAB BOTTOM NAVIGATION BAR                            */}
      {/* ================================================================= */}
      <nav
        aria-label="Navegación principal del club"
        className="shrink-0 pointer-events-auto pb-safe bg-gradient-to-t from-[#241108] via-[#361b0e] to-[#4a2614] border-t-2 border-[#d4af37]/45 shadow-2xl px-1 sm:px-4"
      >
        <div className="max-w-3xl mx-auto grid grid-cols-5 items-stretch h-15 sm:h-16">
          {(
            [
              { id: 'eventos', label: 'EVENTOS', Icon: Trophy },
              { id: 'misiones', label: 'MISIONES', Icon: Target, badge: claimableMissionsCount },
              { id: 'inicio', label: 'INICIO', Icon: Award },
              { id: 'puestos', label: 'PUESTOS', Icon: Crown },
              { id: 'social', label: 'SOCIAL', Icon: Users, badge: incomingFriendRequests.length },
            ] as Array<{ id: ClubHubTab; label: string; Icon: typeof Trophy; badge?: number }>
          ).map(({ id, label, Icon, badge }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`nav-tab-${id}`}
                onClick={() => onChangeTab(id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-t-xl transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-b from-[#6e3a1f] to-[#4b2512] text-[#f4d06f] border-x border-t border-[#d4af37]/60 -mt-1.5 pt-1 shadow-lg'
                    : 'text-[#d9cbb8] hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] sm:text-[11px] font-extrabold tracking-tight">
                  {label}
                </span>
                {typeof badge === 'number' && badge > 0 && (
                  <span className="absolute top-1.5 right-2 sm:right-4 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
