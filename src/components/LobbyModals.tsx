import { useEffect, useState } from 'react';
import {
  Ban,
  Camera,
  Coins,
  Crown,
  Eye,
  Flame,
  Globe,
  Lock,
  Megaphone,
  Palette,
  Play,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { ClubNewsItem } from './WelcomeCalendarModal';
import {
  COIN_STAKE_PRESETS,
  DOMINO_SKINS,
  GAME_RULE_VARIANTS,
  MATCH_TARGET_SCORES,
  TABLE_THEMES,
} from '../game/catalog';
import { computeLevelProgress, GameMode, RoomVisibility, RuleVariant } from '../game/dominoEngine';

export interface UserProfile {
  uid: string;
  username?: string | null;
  email: string;
  displayName: string;
  avatarUrl: string;
  coins: number;
  xp: number;
  level: number;
  elo: number;
  rankTier: string;
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
  tournamentsWon: number;
  activeSkin: string;
  unlockedSkins: string[];
  activeTableTheme: string;
  unlockedThemes: string[];
  lastDailyClaim: string;
  role?: 'user' | 'admin' | string;
}

export interface RoomSummary {
  roomCode: string;
  title: string;
  hostName?: string;
  mode: GameMode;
  ruleVariant?: RuleVariant;
  visibility?: RoomVisibility;
  playerCount: 2 | 3 | 4;
  teamMode?: boolean;
  currentPlayers: number;
  anteCoins: number;
  targetScore: number;
}

export interface TournamentItem {
  id: number;
  code: string;
  name: string;
  tier: string;
  entryFee: number;
  prizePool: number;
  maxPlayers: number;
  status: string;
  startsAt?: string | null;
  bracket: {
    rounds: Array<{
      roundNumber: number;
      matches: Array<{
        id: string;
        p1: string | null;
        p2: string | null;
        winner: string | null;
      }>;
    }>;
  };
  entries: Array<{
    userUid: string;
    displayName: string;
    seed: number;
    status?: string;
  }>;
}

export interface LeaderItem {
  uid: string;
  displayName: string;
  avatarUrl: string;
  elo: number;
  rankTier: string;
  level: number;
  wins: number;
  losses: number;
  coins: number;
  bestStreak: number;
  tournamentsWon: number;
}

export type ActiveModalTab = 'rooms' | 'ranked' | 'profile' | 'studio' | 'admin' | null;

interface LobbyModalsProps {
  activeTab: ActiveModalTab;
  onClose: () => void;
  onSwitchTab?: (tab: ActiveModalTab) => void;
  user: UserProfile;
  isAuthenticated: boolean;
  idToken: string | null;
  adminToken: string | null;
  onAdminAuthenticated: (token: string, adminProfile?: UserProfile) => void;
  onSignInGoogle: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onUserUpdated: (u: UserProfile) => void;
  onNewsChanged?: () => void;
  onTournamentsChanged?: () => void;
  onSpectateRoom?: (roomCode: string) => void;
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

export default function LobbyModals({
  activeTab,
  onClose,
  onSwitchTab,
  user,
  isAuthenticated,
  idToken,
  adminToken,
  onAdminAuthenticated,
  onSignInGoogle,
  onSignOut,
  onUserUpdated,
  onNewsChanged,
  onTournamentsChanged,
  onSpectateRoom,
  onJoinOrCreateRoom,
}: LobbyModalsProps) {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [newRoomVisibility, setNewRoomVisibility] = useState<RoomVisibility>('public');
  const [newRoomMode, setNewRoomMode] = useState<GameMode>('casual');
  const [newRoomVariant, setNewRoomVariant] = useState<RuleVariant>('classic');
  const [newRoomPlayers, setNewRoomPlayers] = useState<2 | 3 | 4>(4);
  const [newRoomTeamMode, setNewRoomTeamMode] = useState<boolean>(true);
  const [newRoomTarget, setNewRoomTarget] = useState<number>(100);
  const [newRoomAnte, setNewRoomAnte] = useState<number>(100);
  const [newRoomTitle, setNewRoomTitle] = useState<string>('');

  const [leaders, setLeaders] = useState<LeaderItem[]>([]);
  const [tournaments, setTournaments] = useState<TournamentItem[]>([]);
  const [recentMatches, setRecentMatches] = useState<any[]>([]);
  const [rankedSubTab, setRankedSubTab] = useState<'tournaments' | 'leaderboard'>('tournaments');

  const [editName, setEditName] = useState(user.displayName);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Admin panel states
  const [adminStatus, setAdminStatus] = useState<{
    configured: boolean;
    isAdmin: boolean;
    adminEmail: string;
  } | null>(null);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminOverview, setAdminOverview] = useState<{
    stats: { totalUsers: number; totalMatches: number; totalTournaments: number };
    users: Array<{
      uid: string;
      email: string;
      displayName: string;
      coins: number;
      elo: number;
      level: number;
      rankTier: string;
      role: string;
      isBanned?: boolean;
      banReason?: string;
    }>;
    activeRooms: Array<{
      roomCode: string;
      title: string;
      mode: string;
      visibility?: string;
      playerCount: number;
      teamMode: boolean;
      anteCoins?: number;
      hostName?: string;
      connectedPlayers: number;
      spectatorCount?: number;
      phase: string;
      targetScore: number;
    }>;
    news?: ClubNewsItem[];
    tournaments?: TournamentItem[];
  } | null>(null);
  const [newTournamentName, setNewTournamentName] = useState('Copa Maestros Dominó');
  const [newTournamentTier, setNewTournamentTier] = useState('Oro');
  const [newTournamentFee, setNewTournamentFee] = useState(250);
  const [newTournamentPrize, setNewTournamentPrize] = useState(2500);
  const [newTournamentMaxPlayers, setNewTournamentMaxPlayers] = useState(8);
  const [newTournamentStartsAt, setNewTournamentStartsAt] = useState(() => {
    const d = new Date(Date.now() + 30 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [newsTitle, setNewsTitle] = useState('');
  const [newsBody, setNewsBody] = useState('');

  // Studio states
  const [avatarPrompt, setAvatarPrompt] = useState('Retrato editorial elegante de un maestro de dominó con traje oscuro y fichas doradas, luz cálida');
  const [avatarModel, setAvatarModel] = useState<'nano-banana-2.1' | 'pro-image'>('pro-image');
  const [avatarSize, setAvatarSize] = useState<'1K' | '2K' | '4K'>('1K');
  const [sourceAvatarBase64, setSourceAvatarBase64] = useState<string | null>(null);
  const [generatedAvatarUrl, setGeneratedAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    setEditName(user.displayName);
  }, [user.displayName]);

  useEffect(() => {
    setStatusMessage(null);
    setErrorMessage(null);
    if (activeTab === 'rooms') {
      fetchRooms();
      const timer = window.setInterval(fetchRooms, 3000);
      return () => window.clearInterval(timer);
    } else if (activeTab === 'ranked') {
      fetchRankedData();
    } else if (activeTab === 'profile' && isAuthenticated && idToken) {
      fetchProfileHistory();
    } else if (activeTab === 'admin') {
      fetchAdminData();
    }
  }, [activeTab, isAuthenticated, idToken, adminToken]);

  async function fetchRooms() {
    try {
      const res = await fetch('/api/rooms');
      const data = await res.json();
      if (data.rooms) setRooms(data.rooms);
    } catch {
      // ignore transient
    }
  }

  async function fetchRankedData() {
    try {
      const [lbRes, tRes] = await Promise.all([
        fetch('/api/leaderboard'),
        fetch('/api/tournaments'),
      ]);
      const lbData = await lbRes.json();
      const tData = await tRes.json();
      if (lbData.leaders) setLeaders(lbData.leaders);
      if (tData.tournaments) setTournaments(tData.tournaments);
    } catch {
      setErrorMessage('No se pudieron cargar las clasificaciones.');
    }
  }

  async function fetchProfileHistory() {
    if (!idToken) return;
    try {
      const res = await fetch('/api/profile', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (data.user) onUserUpdated(data.user);
      if (data.recentMatches) setRecentMatches(data.recentMatches);
    } catch {
      // ignore
    }
  }

  function getAdminAuthHeader(): Record<string, string> {
    const token = adminToken || idToken;
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  async function fetchAdminData() {
    try {
      const statusRes = await fetch('/api/admin/status', {
        headers: getAdminAuthHeader(),
      });
      const statusData = await statusRes.json();
      setAdminStatus(statusData);

      if (statusData.isAdmin) {
        const ovRes = await fetch('/api/admin/overview', {
          headers: getAdminAuthHeader(),
        });
        if (ovRes.ok) {
          setAdminOverview(await ovRes.json());
        }
      }
    } catch {
      setErrorMessage('Error cargando estado de administrador.');
    }
  }

  async function handleAdminAuthSubmit(isBootstrap: boolean) {
    setErrorMessage(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const endpoint = isBootstrap ? '/api/admin/bootstrap' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: adminPasscode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error de autenticación admin');
      setAdminPasscode('');
      onAdminAuthenticated(data.adminToken, data.adminProfile);
      setStatusMessage(
        isBootstrap
          ? 'Clave de administrador configurada y sesión iniciada.'
          : 'Sesión de administrador verificada.',
      );
      const ovRes = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${data.adminToken}` },
      });
      if (ovRes.ok) {
        setAdminOverview(await ovRes.json());
      }
      setAdminStatus((prev) => ({
        configured: true,
        isAdmin: true,
        adminEmail: prev?.adminEmail || 'basiliodarlin0@gmail.com',
      }));
    } catch (e: any) {
      setErrorMessage(e.message || 'No se pudo autenticar');
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminUpdateUser(
    targetUid: string,
    patch: { coins?: number; elo?: number; role?: 'user' | 'admin'; isBanned?: boolean; banReason?: string },
  ) {
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(targetUid)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeader() },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error actualizando jugador');
      if (targetUid === user.uid && data.user) {
        onUserUpdated(data.user);
      }
      setStatusMessage(
        patch.isBanned === true
          ? 'Jugador baneado y desconectado.'
          : patch.isBanned === false
            ? 'Jugador desbaneado correctamente.'
            : 'Cuenta actualizada correctamente.',
      );
      await fetchAdminData();
    } catch (e: any) {
      setErrorMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminCloseRoom(roomCode: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/rooms/${encodeURIComponent(roomCode)}`, {
        method: 'DELETE',
        headers: getAdminAuthHeader(),
      });
      if (res.ok) {
        setStatusMessage(`Sala ${roomCode} cerrada.`);
        await fetchAdminData();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminCreateTournament() {
    setBusy(true);
    setErrorMessage(null);
    try {
      const startsAtIso = newTournamentStartsAt
        ? new Date(newTournamentStartsAt).toISOString()
        : undefined;
      const res = await fetch('/api/admin/tournaments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeader() },
        body: JSON.stringify({
          name: newTournamentName,
          tier: newTournamentTier,
          entryFee: newTournamentFee,
          prizePool: newTournamentPrize,
          maxPlayers: newTournamentMaxPlayers,
          startsAt: startsAtIso,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo crear el evento');
      setStatusMessage(`Evento "${data.tournament.name}" publicado.`);
      onTournamentsChanged?.();
      await fetchAdminData();
    } catch (e: any) {
      setErrorMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminDeleteTournament(tournamentId: number) {
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/admin/tournaments/${tournamentId}`, {
        method: 'DELETE',
        headers: getAdminAuthHeader(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo quitar el evento');
      setStatusMessage('Evento eliminado de la lista.');
      onTournamentsChanged?.();
      await fetchAdminData();
    } catch (e: any) {
      setErrorMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminPublishNews(e: React.FormEvent) {
    e.preventDefault();
    if (!newsTitle.trim() || !newsBody.trim()) {
      setErrorMessage('Escribe un título y un mensaje para la noticia.');
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/admin/news', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAdminAuthHeader() },
        body: JSON.stringify({
          title: newsTitle.trim(),
          body: newsBody.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo publicar la noticia');
      setNewsTitle('');
      setNewsBody('');
      setStatusMessage('Noticia enviada en vivo a todos los jugadores del club.');
      onNewsChanged?.();
      await fetchAdminData();
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleAdminDeleteNews(id: number) {
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/admin/news/${id}`, {
        method: 'DELETE',
        headers: getAdminAuthHeader(),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'No se pudo eliminar la noticia');
      }
      setStatusMessage('Noticia eliminada del tablón.');
      onNewsChanged?.();
      await fetchAdminData();
    } catch (err: any) {
      setErrorMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleClaimDaily() {
    if (!isAuthenticated || !idToken) {
      setErrorMessage('Inicia sesión con tu cuenta para guardar monedas diarias.');
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/profile/daily', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error');
      if (data.alreadyClaimed) {
        setStatusMessage('Ya reclamaste tu bono diario hoy. Vuelve mañana.');
      } else {
        onUserUpdated(data.user);
        setStatusMessage(`+${data.bonus} monedas añadidas a tu cuenta.`);
      }
    } catch (e: any) {
      setErrorMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveName() {
    if (!editName.trim() || editName.trim().length < 2) {
      setErrorMessage('El nombre debe tener al menos 2 caracteres.');
      return;
    }
    if (!isAuthenticated || !idToken) {
      onUserUpdated({ ...user, displayName: editName.trim().slice(0, 24) });
      setStatusMessage('Nombre actualizado para esta sesión.');
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ displayName: editName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error');
      onUserUpdated(data.user);
      setStatusMessage('Perfil guardado en PostgreSQL.');
    } catch (e: any) {
      setErrorMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadProfilePhoto(file: File) {
    setErrorMessage(null);
    setBusy(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error('Formato de imagen no compatible.'));
          img.onload = () => {
            const size = 256;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d')!;
            const minSide = Math.min(img.width, img.height);
            const sx = (img.width - minSide) / 2;
            const sy = (img.height - minSide) / 2;
            ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
            resolve(canvas.toDataURL('image/jpeg', 0.86));
          };
          img.src = String(reader.result);
        };
        reader.readAsDataURL(file);
      });

      if (isAuthenticated && idToken) {
        const res = await fetch('/api/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ avatarUrl: dataUrl }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Error guardando foto');
        onUserUpdated(data.user);
        setStatusMessage('Foto de perfil actualizada y guardada.');
      } else {
        onUserUpdated({ ...user, avatarUrl: dataUrl });
        setStatusMessage('Foto de perfil actualizada en tu sesión.');
      }
    } catch (e: any) {
      setErrorMessage(e.message || 'No se pudo cargar la foto de perfil.');
    } finally {
      setBusy(false);
    }
  }

  async function handleBuyOrEquip(kind: 'skin' | 'theme', itemId: string, cost: number) {
    const owned =
      kind === 'skin'
        ? user.unlockedSkins.includes(itemId)
        : user.unlockedThemes.includes(itemId);

    if (!isAuthenticated || !idToken) {
      if (owned) {
        onUserUpdated(
          kind === 'skin'
            ? { ...user, activeSkin: itemId }
            : { ...user, activeTableTheme: itemId },
        );
        setStatusMessage('Estilo equipado en la mesa.');
        return;
      }
      if (user.coins < cost) {
        setErrorMessage('Monedas insuficientes. Gana partidas para conseguir más.');
        return;
      }
      onUserUpdated(
        kind === 'skin'
          ? {
              ...user,
              coins: user.coins - cost,
              unlockedSkins: [...user.unlockedSkins, itemId],
              activeSkin: itemId,
            }
          : {
              ...user,
              coins: user.coins - cost,
              unlockedThemes: [...user.unlockedThemes, itemId],
              activeTableTheme: itemId,
            },
      );
      setStatusMessage('Desbloqueado y equipado.');
      return;
    }

    setBusy(true);
    setErrorMessage(null);
    try {
      if (owned) {
        const res = await fetch('/api/profile', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify(
            kind === 'skin' ? { activeSkin: itemId } : { activeTableTheme: itemId },
          ),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        onUserUpdated(data.user);
        setStatusMessage('Estilo equipado.');
      } else {
        const res = await fetch('/api/shop/buy', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ kind, itemId }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        onUserUpdated(data.user);
        setStatusMessage('Compra completada y equipada.');
      }
    } catch (e: any) {
      setErrorMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleJoinTournament(t: TournamentItem) {
    if (!isAuthenticated || !idToken) {
      setErrorMessage('Inicia sesión con tu cuenta para inscribirte en torneos oficiales.');
      return;
    }
    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/tournaments/${t.id}/join`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.user) onUserUpdated(data.user);
      setStatusMessage(`Inscrito en ${t.name}. ¡Juega tu duelo de cuartos de final!`);
      await fetchRankedData();
    } catch (e: any) {
      setErrorMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateAvatar() {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/ai/avatar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: avatarPrompt,
          modelChoice: avatarModel,
          imageSize: avatarSize,
          base64Image: sourceAvatarBase64 || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error generando imagen');
      setGeneratedAvatarUrl(data.imageUrl);
      setStatusMessage(`Imagen generada (${data.imageSize}). Puedes aplicarla como tu avatar.`);
    } catch (e: any) {
      setErrorMessage(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleApplyAvatar() {
    if (!generatedAvatarUrl) return;
    if (isAuthenticated && idToken) {
      await fetch('/api/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ avatarUrl: generatedAvatarUrl }),
      });
    }
    onUserUpdated({ ...user, avatarUrl: generatedAvatarUrl });
    setStatusMessage('Avatar aplicado a tu perfil.');
  }

  if (!activeTab) return null;

  const levelInfo = computeLevelProgress(user.xp);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-2 sm:p-4 bg-[#070d0b]/85 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Panel del Club de Dominó"
    >
      <div className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-2xl bg-[#101c18] border border-[#d4af37]/30 shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4 border-b border-white/10 bg-[#0c1512]">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <h2 className="font-display text-base sm:text-xl font-semibold text-[#f5efe6] truncate">
              {activeTab === 'rooms' && 'Salas Multijugador Online'}
              {activeTab === 'ranked' && 'Clasificación Ranked y Torneos'}
              {activeTab === 'profile' && 'Perfil de Jugador y Colección'}
              {activeTab === 'studio' && 'Estudio Creativo del Club'}
              {activeTab === 'admin' && 'Panel de Administración del Club'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="p-2 rounded-lg text-[#c7c0b3] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Alerts */}
        {(errorMessage || statusMessage) && (
          <div className="shrink-0 px-4 sm:px-6 pt-2.5">
            {errorMessage && (
              <div className="px-3.5 py-2 rounded-lg bg-red-950/70 border border-red-400/40 text-red-200 text-xs sm:text-sm">
                {errorMessage}
              </div>
            )}
            {statusMessage && (
              <div className="px-3.5 py-2 rounded-lg bg-emerald-950/70 border border-emerald-400/40 text-emerald-200 text-xs sm:text-sm">
                {statusMessage}
              </div>
            )}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto salon-scroll p-3.5 sm:p-6 space-y-5 sm:space-y-6 pb-safe">
          {/* =============================================================== */}
          {/* TAB 1: ONLINE ROOMS */}
          {/* =============================================================== */}
          {activeTab === 'rooms' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Create Room */}
              <div className="p-5 rounded-xl bg-[#15241f] border border-white/10 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#f4d06f] font-semibold">
                    <Plus className="w-4 h-4" />
                    <span>Crear Sala Personalizada</span>
                  </div>
                  <span className="text-[11px] font-mono-num text-emerald-300 font-bold">
                    Pozo: {(newRoomAnte * newRoomPlayers).toLocaleString('es-ES')}
                  </span>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs text-[#b8b0a2] mb-1.5">Visibilidad</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setNewRoomVisibility('public')}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                          newRoomVisibility === 'public'
                            ? 'bg-emerald-600 text-white shadow'
                            : 'bg-[#0c1512] text-[#d5cec2] hover:bg-white/10'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>Sala Pública</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewRoomVisibility('private')}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                          newRoomVisibility === 'private'
                            ? 'bg-[#d4af37] text-[#111513] shadow'
                            : 'bg-[#0c1512] text-[#d5cec2] hover:bg-white/10'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Sala Privada</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-[#b8b0a2] mb-1.5">Tipo de Partida</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setNewRoomMode('casual')}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                          newRoomMode === 'casual'
                            ? 'bg-[#d4af37] text-[#111513]'
                            : 'bg-[#0c1512] text-[#d5cec2] hover:bg-white/10'
                        }`}
                      >
                        Clásica
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewRoomMode('ranked')}
                        className={`px-3 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                          newRoomMode === 'ranked'
                            ? 'bg-[#d4af37] text-[#111513]'
                            : 'bg-[#0c1512] text-[#d5cec2] hover:bg-white/10'
                        }`}
                      >
                        Clasificatoria ELO
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-[#b8b0a2] mb-1.5">Modo de Reglas</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {GAME_RULE_VARIANTS.map((rv) => (
                        <button
                          key={rv.id}
                          type="button"
                          onClick={() => setNewRoomVariant(rv.id)}
                          className={`px-2.5 py-2 rounded-lg text-left text-xs transition-colors cursor-pointer border ${
                            newRoomVariant === rv.id
                              ? 'bg-[#d4af37]/20 border-[#f4d06f] text-white font-semibold'
                              : 'bg-[#0c1512] border-white/10 text-[#d5cec2] hover:bg-white/10'
                          }`}
                        >
                          <div className="font-bold">{rv.shortLabel}</div>
                          <div className="text-[10px] text-[#f4d06f]">{rv.badge}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-[#b8b0a2] mb-1.5">Formato de Mesa</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setNewRoomPlayers(4);
                          setNewRoomTeamMode(true);
                        }}
                        className={`px-3 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                          newRoomPlayers === 4 && newRoomTeamMode
                            ? 'bg-[#d4af37] text-[#111513] font-semibold'
                            : 'bg-[#0c1512] text-[#d5cec2] hover:bg-white/10'
                        }`}
                      >
                        En Parejas (2 vs 2)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewRoomPlayers(3);
                          setNewRoomTeamMode(false);
                        }}
                        className={`px-3 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                          newRoomPlayers === 3
                            ? 'bg-[#d4af37] text-[#111513] font-semibold'
                            : 'bg-[#0c1512] text-[#d5cec2] hover:bg-white/10'
                        }`}
                      >
                        3 Jugadores (Pozo)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewRoomPlayers(4);
                          setNewRoomTeamMode(false);
                        }}
                        className={`px-3 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                          newRoomPlayers === 4 && !newRoomTeamMode
                            ? 'bg-[#d4af37] text-[#111513] font-semibold'
                            : 'bg-[#0c1512] text-[#d5cec2] hover:bg-white/10'
                        }`}
                      >
                        4 Jugadores (Solo)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setNewRoomPlayers(2);
                          setNewRoomTeamMode(false);
                        }}
                        className={`px-3 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                          newRoomPlayers === 2
                            ? 'bg-[#d4af37] text-[#111513] font-semibold'
                            : 'bg-[#0c1512] text-[#d5cec2] hover:bg-white/10'
                        }`}
                      >
                        1 vs 1 (Pozo)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[#b8b0a2] mb-1.5">Meta de Puntos</label>
                      <div className="grid grid-cols-4 gap-1">
                        {MATCH_TARGET_SCORES.map((pts) => (
                          <button
                            key={pts}
                            type="button"
                            onClick={() => setNewRoomTarget(pts)}
                            className={`px-2 py-2 rounded-lg text-xs font-mono-num cursor-pointer ${
                              newRoomTarget === pts
                                ? 'bg-[#d4af37] text-[#111513] font-semibold'
                                : 'bg-[#0c1512] text-[#d5cec2] hover:bg-white/10'
                            }`}
                          >
                            {pts}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-[#b8b0a2] mb-1.5">
                        Monedas por Jugador
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={25000}
                        step={50}
                        value={newRoomAnte}
                        onChange={(e) =>
                          setNewRoomAnte(Math.max(0, Math.min(25000, Number(e.target.value) || 0)))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#0c1512] border border-white/15 text-xs font-mono-num text-[#f4d06f] font-bold focus:outline-none focus:border-[#d4af37]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {COIN_STAKE_PRESETS.map((stake) => (
                      <button
                        key={stake}
                        type="button"
                        onClick={() => setNewRoomAnte(stake)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-mono-num cursor-pointer ${
                          newRoomAnte === stake
                            ? 'bg-[#d4af37] text-[#111513] font-bold'
                            : 'bg-[#0c1512] text-[#c7c0b3] hover:bg-white/10'
                        }`}
                      >
                        {stake === 0 ? 'Gratis' : stake.toLocaleString('es-ES')}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    value={newRoomTitle}
                    onChange={(e) => setNewRoomTitle(e.target.value)}
                    maxLength={40}
                    placeholder="Nombre de sala opcional (ej. Mesa Dominicana Pro)"
                    className="w-full px-3 py-2 rounded-lg bg-[#0c1512] border border-white/15 text-xs text-white placeholder-[#7f786b] focus:outline-none focus:border-[#d4af37]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onJoinOrCreateRoom({
                        mode: newRoomMode,
                        ruleVariant: newRoomVariant,
                        visibility: newRoomVisibility,
                        playerCount: newRoomPlayers,
                        teamMode: newRoomTeamMode,
                        targetScore: newRoomTarget,
                        anteCoins: newRoomAnte,
                        title: newRoomTitle.trim() || undefined,
                        autoStart: false,
                      });
                      onClose();
                    }}
                    className="px-4 py-2.5 rounded-lg bg-[#d4af37] text-[#111513] font-semibold text-sm hover:bg-[#e5c24f] transition-colors cursor-pointer"
                  >
                    {newRoomVisibility === 'public' ? 'Abrir Sala Pública' : 'Abrir Sala Privada'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onJoinOrCreateRoom({
                        mode: newRoomMode,
                        ruleVariant: newRoomVariant,
                        visibility: newRoomVisibility,
                        playerCount: newRoomPlayers,
                        teamMode: newRoomTeamMode,
                        targetScore: newRoomTarget,
                        anteCoins: newRoomAnte,
                        title: newRoomTitle.trim() || undefined,
                        autoStart: true,
                      });
                      onClose();
                    }}
                    className="px-4 py-2.5 rounded-lg bg-white/10 text-[#f5efe6] font-medium text-sm hover:bg-white/15 transition-colors cursor-pointer"
                  >
                    Jugar Ya (con Bots)
                  </button>
                </div>
              </div>

              {/* Join Room */}
              <div className="p-5 rounded-xl bg-[#15241f] border border-white/10 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[#f4d06f] font-semibold">
                    <Users className="w-4 h-4" />
                    <span>Salas Públicas y Código</span>
                  </div>
                  <button
                    type="button"
                    onClick={fetchRooms}
                    aria-label="Actualizar salas"
                    className="p-1.5 rounded-md text-[#b8b0a2] hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Código ej. DOM-4F8A"
                    aria-label="Código de sala"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#0c1512] border border-white/15 text-sm text-white placeholder-[#7f786b] focus:outline-none focus:border-[#d4af37]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!joinCode.trim()) return;
                      onJoinOrCreateRoom({
                        mode: 'private',
                        playerCount: 4,
                        roomCode: joinCode.trim(),
                        joinOnly: true,
                        autoStart: false,
                      });
                      onClose();
                    }}
                    className="px-4 py-2 rounded-lg bg-[#d4af37] text-[#111513] font-semibold text-sm hover:bg-[#e5c24f] cursor-pointer"
                  >
                    Entrar
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[#0c1512] border border-[#d4af37]/25 text-xs">
                  <div className="min-w-0">
                    <div className="text-[#f4d06f] font-semibold">Enlace para invitar jugadores</div>
                    <div className="text-[#9c9488] truncate">{window.location.origin}</div>
                  </div>
                  <button
                    type="button"
                    data-testid="copy-club-url-btn"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(window.location.origin);
                        setStatusMessage('Enlace del club copiado para compartir con otros jugadores.');
                      } catch {
                        setStatusMessage(`Comparte este enlace: ${window.location.origin}`);
                      }
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-800/80 hover:bg-emerald-700 text-emerald-100 font-semibold cursor-pointer"
                  >
                    Copiar Link
                  </button>
                </div>

                <div className="space-y-2 max-h-64 overflow-y-auto salon-scroll">
                  {rooms.length === 0 ? (
                    <p className="text-sm text-[#9c9488] py-6 text-center">
                      No hay salas públicas esperando jugadores ahora. Crea una Sala Pública para que aparezca aquí.
                    </p>
                  ) : (
                    rooms.map((r) => (
                      <div
                        key={r.roomCode}
                        className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[#0c1512] border border-white/10"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {r.title}{' '}
                            <span className="text-[#f4d06f] font-mono-num ml-1">{r.roomCode}</span>
                          </div>
                          <div className="text-xs text-[#9c9488] tabular-nums">
                            {r.hostName ? `${r.hostName} · ` : ''}
                            {r.teamMode ? '2v2 · ' : `${r.playerCount}J · `}
                            {r.currentPlayers}/{r.playerCount} · Meta {r.targetScore} pts ·{' '}
                            {r.anteCoins === 0 ? 'Gratis' : `${r.anteCoins} monedas`}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onJoinOrCreateRoom({
                              mode: r.mode,
                              ruleVariant: r.ruleVariant,
                              visibility: r.visibility ?? 'public',
                              playerCount: r.playerCount,
                              teamMode: r.teamMode,
                              roomCode: r.roomCode,
                              joinOnly: true,
                              autoStart: false,
                            });
                            onClose();
                          }}
                          className="shrink-0 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          Unirse
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 2: RANKED & TOURNAMENTS */}
          {/* =============================================================== */}
          {activeTab === 'ranked' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-1 p-1 bg-[#0c1512] rounded-lg border border-white/10">
                  <button
                    type="button"
                    onClick={() => setRankedSubTab('tournaments')}
                    className={`px-4 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      rankedSubTab === 'tournaments'
                        ? 'bg-[#d4af37] text-[#111513]'
                        : 'text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    Torneos Activos
                  </button>
                  <button
                    type="button"
                    onClick={() => setRankedSubTab('leaderboard')}
                    className={`px-4 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      rankedSubTab === 'leaderboard'
                        ? 'bg-[#d4af37] text-[#111513]'
                        : 'text-[#c7c0b3] hover:text-white'
                    }`}
                  >
                    Top Ranked ELO
                  </button>
                </div>

                <div className="text-sm text-[#c7c0b3] tabular-nums">
                  Tu Rango: <strong className="text-[#f4d06f]">{user.rankTier}</strong> ·{' '}
                  <span className="font-mono-num">{user.elo} ELO</span>
                </div>
              </div>

              {rankedSubTab === 'tournaments' ? (
                <div className="space-y-5">
                  {tournaments.length === 0 ? (
                    <div className="p-8 rounded-xl bg-[#15241f] border border-white/10 text-center text-sm text-[#b8b0a2]">
                      No hay eventos publicados por los administradores en este momento.
                    </div>
                  ) : (
                    tournaments.map((t) => {
                    const isJoined = t.entries.some((e) => e.userUid === user.uid);
                    const scheduledLabel = t.startsAt
                      ? new Date(t.startsAt).toLocaleString('es-ES', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Por confirmar';
                    return (
                      <div
                        key={t.id}
                        className="p-5 rounded-xl bg-[#15241f] border border-white/10 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div>
                            <h3 className="font-display text-lg font-semibold text-white">
                              {t.name}
                            </h3>
                            <p className="text-xs text-[#b8b0a2] tabular-nums">
                              Categoría {t.tier} · Inscripción {t.entryFee} monedas · Premio {t.prizePool} monedas · {t.entries.length}/{t.maxPlayers} inscritos · Solo reales (sin bots)
                            </p>
                            <p className="text-[11px] text-emerald-300 mt-0.5 font-medium">
                              Inicio programado: {scheduledLabel}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {!isJoined ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleJoinTournament(t)}
                                className="px-4 py-2 rounded-lg bg-[#d4af37] text-[#111513] font-semibold text-xs hover:bg-[#e5c24f] cursor-pointer disabled:opacity-50"
                              >
                                Inscribirse ({t.entryFee})
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  onJoinOrCreateRoom({
                                    mode: 'tournament',
                                    tournamentId: t.id,
                                    playerCount: 2,
                                    targetScore: t.tier === 'Diamante' ? 200 : 100,
                                    autoStart: false,
                                    title: t.name,
                                  });
                                  onClose();
                                }}
                                className="px-4 py-2 rounded-lg bg-emerald-600 text-white font-semibold text-xs hover:bg-emerald-500 cursor-pointer flex items-center gap-1.5"
                              >
                                <Play className="w-3.5 h-3.5" />
                                <span>Entrar al Evento</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Bracket preview */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-white/10">
                          {t.bracket.rounds.map((r) => (
                            <div key={r.roundNumber} className="space-y-2">
                              <div className="text-xs font-semibold text-[#f4d06f]">
                                {r.roundNumber === 1
                                  ? 'Cuartos de Final'
                                  : r.roundNumber === 2
                                    ? 'Semifinal'
                                    : 'Gran Final'}
                              </div>
                              {r.matches.map((m) => (
                                <div
                                  key={m.id}
                                  className="p-2.5 rounded-lg bg-[#0c1512] border border-white/10 text-xs space-y-1"
                                >
                                  <div className="flex justify-between text-[#e6dfd3]">
                                    <span>{m.p1 || 'Por definir'}</span>
                                  </div>
                                  <div className="h-[1px] bg-white/10" />
                                  <div className="flex justify-between text-[#b8b0a2]">
                                    <span>{m.p2 || 'Por definir'}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }))}
                </div>
              ) : (
                <div className="rounded-xl bg-[#15241f] border border-white/10 overflow-hidden">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-[#0c1512] text-xs text-[#b8b0a2] border-b border-white/10">
                      <tr>
                        <th className="py-3 px-4">#</th>
                        <th className="py-3 px-4">Jugador</th>
                        <th className="py-3 px-4">Rango</th>
                        <th className="py-3 px-4 text-right">ELO</th>
                        <th className="py-3 px-4 text-right">Victorias</th>
                        <th className="py-3 px-4 text-right">Nivel</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {leaders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-[#9c9488]">
                            Inicia sesión y juega partidas Ranked para aparecer en la clasificación global.
                          </td>
                        </tr>
                      ) : (
                        leaders.map((l, idx) => (
                          <tr key={l.uid} className="hover:bg-white/5">
                            <td className="py-3 px-4 font-mono-num text-[#f4d06f]">{idx + 1}</td>
                            <td className="py-3 px-4 font-medium text-white">{l.displayName}</td>
                            <td className="py-3 px-4 text-[#d5cec2]">{l.rankTier}</td>
                            <td className="py-3 px-4 text-right font-mono-num text-white">{l.elo}</td>
                            <td className="py-3 px-4 text-right font-mono-num text-emerald-300">
                              {l.wins} / {l.wins + l.losses}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-num text-[#c7c0b3]">
                              Nv.{l.level}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 3: PROFILE & SHOP */}
          {/* =============================================================== */}
          {activeTab === 'profile' && (
            <div className="space-y-6">
              {/* Account Header */}
              <div className="p-5 rounded-xl bg-[#15241f] border border-white/10 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <label className="relative group cursor-pointer shrink-0" title="Cambiar foto de perfil">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.displayName}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-[#d4af37]"
                      />
                    ) : (
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#0c1512] border-2 border-[#d4af37] flex items-center justify-center text-xl font-display font-bold text-[#f4d06f]">
                        {user.displayName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#d4af37] text-[#111513] border-2 border-[#15241f] flex items-center justify-center shadow group-hover:scale-105 transition-transform">
                      <Camera className="w-3.5 h-3.5" />
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      data-testid="profile-photo-input"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleUploadProfilePhoto(file);
                      }}
                    />
                  </label>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        aria-label="Nombre de jugador"
                        className="px-2.5 py-1 rounded-md bg-[#0c1512] border border-white/15 text-sm font-semibold text-white w-40 sm:w-44"
                      />
                      <button
                        type="button"
                        onClick={handleSaveName}
                        disabled={busy}
                        className="px-3 py-1 rounded-md bg-white/10 hover:bg-white/20 text-xs font-medium text-white cursor-pointer"
                      >
                        Guardar
                      </button>
                      <label className="px-2.5 py-1 rounded-md bg-[#d4af37]/20 hover:bg-[#d4af37]/30 border border-[#d4af37]/40 text-xs font-medium text-[#f4d06f] cursor-pointer flex items-center gap-1">
                        <Upload className="w-3 h-3" />
                        <span>Subir Foto</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleUploadProfilePhoto(file);
                          }}
                        />
                      </label>
                    </div>
                    <div className="text-xs text-[#b8b0a2] tabular-nums">
                      {user.username ? <span className="text-[#f4d06f] font-semibold">@{user.username} · </span> : null}
                      Nivel {levelInfo.level} · {user.rankTier} ({user.elo} ELO) · Racha actual {user.streak}
                    </div>
                    <div className="w-56 h-2 rounded-full bg-[#0c1512] overflow-hidden">
                      <div
                        className="h-full bg-[#d4af37] transition-all"
                        style={{ width: `${levelInfo.progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleClaimDaily}
                    disabled={busy}
                    className="px-4 py-2 rounded-lg bg-[#d4af37] text-[#111513] font-semibold text-xs hover:bg-[#e5c24f] cursor-pointer flex items-center gap-1.5"
                  >
                    <Coins className="w-4 h-4" />
                    <span>Bono Diario</span>
                  </button>

                  {onSwitchTab && (
                    <button
                      type="button"
                      onClick={() => onSwitchTab('admin')}
                      className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 border border-[#d4af37]/30 text-xs text-[#f4d06f] font-semibold cursor-pointer flex items-center gap-1.5"
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>Panel Admin</span>
                    </button>
                  )}

                  {isAuthenticated && (
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-[#e6dfd3] cursor-pointer"
                    >
                      Cerrar Sesión
                    </button>
                  )}
                </div>
              </div>

              {/* Stats Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#15241f] border border-white/10">
                  <div className="text-xs text-[#9c9488]">Monedas</div>
                  <div className="font-mono-num text-xl font-bold text-[#f4d06f]">{user.coins}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#15241f] border border-white/10">
                  <div className="text-xs text-[#9c9488]">Victorias / Partidas</div>
                  <div className="font-mono-num text-xl font-bold text-white">
                    {user.wins} / {user.wins + user.losses}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#15241f] border border-white/10">
                  <div className="text-xs text-[#9c9488]">Mejor Racha</div>
                  <div className="font-mono-num text-xl font-bold text-emerald-300">{user.bestStreak}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#15241f] border border-white/10">
                  <div className="text-xs text-[#9c9488]">Torneos Ganados</div>
                  <div className="font-mono-num text-xl font-bold text-white">{user.tournamentsWon}</div>
                </div>
              </div>

              {/* Skins Shop */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#f4d06f] flex items-center gap-2">
                  <Palette className="w-4 h-4" />
                  <span>Colección Exclusiva de Fichas</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {DOMINO_SKINS.map((skin) => {
                    const owned = user.unlockedSkins.includes(skin.id);
                    const equipped = user.activeSkin === skin.id;
                    return (
                      <div
                        key={skin.id}
                        className="p-4 rounded-xl bg-[#15241f] border border-white/10 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="w-11 h-[76px] rounded-md border-2 flex flex-col items-center justify-between p-1.5 shrink-0 shadow-md"
                            style={{
                              background: `linear-gradient(155deg, ${skin.bodyColor} 0%, ${skin.bodyColorEnd} 100%)`,
                              borderColor: skin.accentColor,
                            }}
                          >
                            <div className="grid grid-cols-2 gap-1">
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: skin.pipColor }} />
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: skin.pipColor }} />
                            </div>
                            <span className="w-full h-[2px] rounded-full" style={{ backgroundColor: skin.accentColor }} />
                            <div className="grid grid-cols-2 gap-1">
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: skin.pipColor }} />
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: skin.pipColor }} />
                            </div>
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-white">{skin.name}</span>
                              <span className="px-1.5 py-0.5 rounded bg-[#0c1512] border border-white/10 text-[10px] font-semibold text-[#f4d06f]">
                                {skin.tierLabel}
                              </span>
                            </div>
                            <div className="text-xs text-[#9c9488] mt-0.5">{skin.description}</div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={equipped || busy}
                          onClick={() => handleBuyOrEquip('skin', skin.id, skin.cost)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold font-mono-num shrink-0 cursor-pointer flex items-center gap-1 ${
                            equipped
                              ? 'bg-emerald-700/50 text-emerald-200 cursor-default'
                              : owned
                                ? 'bg-white/15 text-white hover:bg-white/25'
                                : 'bg-[#d4af37] text-[#111513] hover:bg-[#e5c24f]'
                          }`}
                        >
                          {equipped ? (
                            'Equipada'
                          ) : owned ? (
                            'Equipar'
                          ) : (
                            <>
                              <Coins className="w-3.5 h-3.5" />
                              <span>{skin.cost.toLocaleString('es-ES')}</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Table Themes Shop */}
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#f4d06f] flex items-center gap-2">
                  <Crown className="w-4 h-4" />
                  <span>Mesas y Salones Privados</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {TABLE_THEMES.map((theme) => {
                    const owned = user.unlockedThemes.includes(theme.id);
                    const equipped = user.activeTableTheme === theme.id;
                    return (
                      <div
                        key={theme.id}
                        className="p-4 rounded-xl bg-[#15241f] border border-white/10 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className="w-12 h-10 rounded-lg border-2 p-1 shrink-0 shadow-md"
                            style={{
                              backgroundColor: theme.woodColor,
                              borderColor: theme.woodColorDark,
                            }}
                          >
                            <div
                              className="w-full h-full rounded border"
                              style={{
                                background: `radial-gradient(circle, ${theme.feltColor} 0%, ${theme.feltColorEdge} 100%)`,
                                borderColor: theme.trimColor,
                              }}
                            />
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-semibold text-white">{theme.name}</span>
                              <span className="px-1.5 py-0.5 rounded bg-[#0c1512] border border-white/10 text-[10px] font-semibold text-[#f4d06f]">
                                {theme.tierLabel}
                              </span>
                            </div>
                            <div className="text-xs text-[#9c9488] mt-0.5">{theme.description}</div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={equipped || busy}
                          onClick={() => handleBuyOrEquip('theme', theme.id, theme.cost)}
                          className={`w-full py-1.5 rounded-lg text-xs font-semibold font-mono-num cursor-pointer flex items-center justify-center gap-1 ${
                            equipped
                              ? 'bg-emerald-700/50 text-emerald-200 cursor-default'
                              : owned
                                ? 'bg-white/15 text-white hover:bg-white/25'
                                : 'bg-[#d4af37] text-[#111513] hover:bg-[#e5c24f]'
                          }`}
                        >
                          {equipped ? (
                            'Activa'
                          ) : owned ? (
                            'Seleccionar'
                          ) : (
                            <>
                              <Coins className="w-3.5 h-3.5" />
                              <span>{theme.cost.toLocaleString('es-ES')} monedas</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Recent Matches */}
              {recentMatches.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#f4d06f] flex items-center gap-2">
                    <Trophy className="w-4 h-4" />
                    <span>Últimas Partidas Guardadas</span>
                  </h3>
                  <div className="space-y-1.5">
                    {recentMatches.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between px-4 py-2.5 rounded-lg bg-[#0c1512] border border-white/10 text-xs"
                      >
                        <span className={m.isWinner ? 'text-emerald-300 font-semibold' : 'text-[#b8b0a2]'}>
                          {m.isWinner ? 'Victoria' : 'Derrota'} · {m.mode.toUpperCase()} · Sala {m.roomCode}
                        </span>
                        <span className="font-mono-num text-[#e6dfd3]">
                          {m.score} pts · Pozo {m.potCoins}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 4: CLUB STUDIO (NANO BANANA / PRO IMAGE)                    */}
          {/* =============================================================== */}
          {activeTab === 'studio' && (
            <div className="max-w-xl mx-auto">
              {/* Avatar / Emblem Image Creator & Editor */}
              <div className="p-5 rounded-xl bg-[#15241f] border border-white/10 space-y-4">
                <div className="flex items-center gap-2 text-[#f4d06f] font-semibold">
                  <Sparkles className="w-4 h-4" />
                  <span>Estudio de Avatar y Emblema</span>
                </div>

                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAvatarModel('pro-image')}
                      className={`px-3 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                        avatarModel === 'pro-image'
                          ? 'bg-[#d4af37] text-[#111513]'
                          : 'bg-[#0c1512] text-[#d5cec2]'
                      }`}
                    >
                      Pro Image (Alta Calidad)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAvatarModel('nano-banana-2.1')}
                      className={`px-3 py-2 rounded-lg text-xs font-medium cursor-pointer ${
                        avatarModel === 'nano-banana-2.1'
                          ? 'bg-[#d4af37] text-[#111513]'
                          : 'bg-[#0c1512] text-[#d5cec2]'
                      }`}
                    >
                      Nano Banana 2.1 (Crear/Editar)
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs text-[#b8b0a2] mb-1">Resolución de Imagen</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['1K', '2K', '4K'] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => setAvatarSize(sz)}
                          className={`py-1.5 rounded-lg text-xs font-mono-num font-semibold cursor-pointer ${
                            avatarSize === sz
                              ? 'bg-[#d4af37] text-[#111513]'
                              : 'bg-[#0c1512] text-[#d5cec2]'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs text-[#b8b0a2] mb-1">
                      Imagen Base Opcional (para editar)
                    </label>
                    <label className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0c1512] border border-white/15 text-xs text-[#d5cec2] cursor-pointer hover:border-[#d4af37]">
                      <Upload className="w-4 h-4 text-[#f4d06f]" />
                      <span>{sourceAvatarBase64 ? 'Imagen cargada lista para editar' : 'Subir imagen base...'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => setSourceAvatarBase64(String(reader.result));
                          reader.readAsDataURL(file);
                        }}
                      />
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs text-[#b8b0a2] mb-1">Descripción / Edición</label>
                    <textarea
                      rows={2}
                      value={avatarPrompt}
                      onChange={(e) => setAvatarPrompt(e.target.value)}
                      className="w-full p-2.5 rounded-lg bg-[#0c1512] border border-white/15 text-xs text-white focus:outline-none focus:border-[#d4af37]"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleGenerateAvatar}
                    className="w-full py-2.5 rounded-lg bg-[#d4af37] text-[#111513] font-semibold text-sm hover:bg-[#e5c24f] cursor-pointer disabled:opacity-50"
                  >
                    {busy ? 'Generando...' : `Generar Imagen (${avatarSize})`}
                  </button>

                  {generatedAvatarUrl && (
                    <div className="flex items-center gap-4 pt-2">
                      <img
                        src={generatedAvatarUrl}
                        alt="Avatar generado"
                        className="w-20 h-20 rounded-xl object-cover border border-[#d4af37]"
                      />
                      <button
                        type="button"
                        onClick={handleApplyAvatar}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                      >
                        Usar como Mi Avatar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 5: ADMINISTRATOR DASHBOARD                                  */}
          {/* =============================================================== */}
          {activeTab === 'admin' && (
            <div className="space-y-6" data-testid="admin-panel-view">
              {!adminStatus && !adminToken && user.role !== 'admin' ? (
                <div className="max-w-md mx-auto p-6 rounded-xl bg-[#15241f] border border-[#d4af37]/35 text-center text-xs text-[#c7c0b3]">
                  Verificando configuración de administrador...
                </div>
              ) : !adminStatus?.isAdmin && !adminToken && user.role !== 'admin' ? (
                <div className="max-w-md mx-auto p-6 rounded-xl bg-[#15241f] border border-[#d4af37]/35 space-y-4">
                  <div className="flex items-center gap-2.5 text-[#f4d06f] font-semibold">
                    <Shield className="w-5 h-5" />
                    <span>
                      {!adminStatus?.configured
                        ? 'Activar Administrador Principal'
                        : 'Acceso Administrador'}
                    </span>
                  </div>
                  <p className="text-xs text-[#c7c0b3]">
                    Administración del club ({adminStatus?.adminEmail || 'basiliodarlin0@gmail.com'}).{' '}
                    {!adminStatus?.configured
                      ? 'Crea tu clave secreta de administrador (mínimo 6 caracteres).'
                      : 'Ingresa la clave de administrador para gestionar salas, jugadores y torneos.'}
                  </p>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAdminAuthSubmit(Boolean(adminStatus && !adminStatus.configured));
                    }}
                    className="space-y-3"
                  >
                    <input
                      type="password"
                      value={adminPasscode}
                      onChange={(e) => setAdminPasscode(e.target.value)}
                      placeholder={
                        !adminStatus?.configured
                          ? 'Nueva clave de administrador...'
                          : 'Clave de administrador...'
                      }
                      data-testid="admin-passcode-input"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#0c1512] border border-white/15 text-sm text-white focus:outline-none focus:border-[#d4af37]"
                    />
                    <button
                      type="submit"
                      disabled={busy || adminPasscode.length < 4}
                      data-testid="admin-auth-submit"
                      className="w-full py-2.5 rounded-lg bg-[#d4af37] text-[#111513] font-bold text-sm hover:bg-[#e5c24f] cursor-pointer disabled:opacity-50"
                    >
                      {!adminStatus?.configured
                        ? 'Guardar Clave y Entrar como Admin'
                        : 'Entrar al Panel Admin'}
                    </button>
                  </form>
                </div>
              ) : (
                <div className="space-y-6" data-testid="admin-dashboard-view">
                  {/* Stats Overview */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#15241f] border border-white/10">
                      <div className="text-xs text-[#9c9488]">Usuarios Club</div>
                      <div className="font-mono-num text-2xl font-bold text-white">
                        {adminOverview?.stats.totalUsers ?? 1}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#15241f] border border-white/10">
                      <div className="text-xs text-[#9c9488]">Partidas Totales</div>
                      <div className="font-mono-num text-2xl font-bold text-[#f4d06f]">
                        {adminOverview?.stats.totalMatches ?? 0}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#15241f] border border-white/10">
                      <div className="text-xs text-[#9c9488]">Torneos</div>
                      <div className="font-mono-num text-2xl font-bold text-emerald-300">
                        {adminOverview?.stats.totalTournaments ?? 0}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#15241f] border border-white/10">
                      <div className="text-xs text-[#9c9488]">Salas Activas</div>
                      <div className="font-mono-num text-2xl font-bold text-white">
                        {adminOverview?.activeRooms.length ?? 0}
                      </div>
                    </div>
                  </div>

                  {/* Admin Club News Broadcast */}
                  <div
                    data-testid="admin-news-card"
                    className="p-4 rounded-xl bg-[#15241f] border border-[#d4af37]/35 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#f4d06f]">
                        <Megaphone className="w-4 h-4" />
                        <span>Noticias para Todos los Jugadores</span>
                      </div>
                      <span className="text-[11px] text-emerald-300 font-medium">
                        Llega en vivo y al buzón
                      </span>
                    </div>

                    <form onSubmit={handleAdminPublishNews} className="space-y-2.5">
                      <input
                        type="text"
                        required
                        maxLength={90}
                        data-testid="admin-news-title"
                        value={newsTitle}
                        onChange={(e) => setNewsTitle(e.target.value)}
                        placeholder="Título de la noticia (ej. Torneo Especial de Viernes)"
                        className="w-full px-3 py-2 rounded-lg bg-[#0c1512] border border-white/15 text-xs text-white placeholder-[#7f786b] focus:outline-none focus:border-[#d4af37]"
                      />
                      <textarea
                        rows={2}
                        required
                        maxLength={800}
                        data-testid="admin-news-body"
                        value={newsBody}
                        onChange={(e) => setNewsBody(e.target.value)}
                        placeholder="Escribe el anuncio que recibirán todos los jugadores..."
                        className="w-full px-3 py-2 rounded-lg bg-[#0c1512] border border-white/15 text-xs text-white placeholder-[#7f786b] focus:outline-none focus:border-[#d4af37]"
                      />
                      <button
                        type="submit"
                        disabled={busy || newsTitle.trim().length < 3 || newsBody.trim().length < 3}
                        data-testid="admin-news-submit"
                        className="px-4 py-2 rounded-lg bg-[#d4af37] hover:bg-[#e5c24f] disabled:opacity-50 text-[#111513] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Enviar Noticia a Todos</span>
                      </button>
                    </form>

                    {adminOverview?.news && adminOverview.news.length > 0 && (
                      <div
                        data-testid="admin-news-list"
                        className="space-y-1.5 max-h-40 overflow-y-auto salon-scroll pt-2 border-t border-white/10"
                      >
                        {adminOverview.news.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-start justify-between gap-2 p-2.5 rounded-lg bg-[#0c1512] border border-white/10 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-white truncate">{item.title}</div>
                              <div className="text-[11px] text-[#b8b0a2] line-clamp-2">{item.body}</div>
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              data-testid={`admin-delete-news-${item.id}`}
                              onClick={() => handleAdminDeleteNews(item.id)}
                              aria-label="Eliminar noticia"
                              className="p-1.5 rounded bg-red-950/70 hover:bg-red-900 text-red-200 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Active Rooms (Spectate / Close) + Admin Events Management */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-[#15241f] border border-white/10 space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-[#f4d06f]">Salas Online en Vivo</h3>
                        <button
                          type="button"
                          onClick={fetchAdminData}
                          data-testid="admin-refresh-btn"
                          className="p-1 rounded text-[#b8b0a2] hover:text-white cursor-pointer"
                          aria-label="Actualizar panel admin"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {(!adminOverview || adminOverview.activeRooms.length === 0) ? (
                        <p className="text-xs text-[#9c9488]">No hay salas abiertas en este momento.</p>
                      ) : (
                        <div className="space-y-2 max-h-60 overflow-y-auto salon-scroll">
                          {adminOverview.activeRooms.map((r) => (
                            <div
                              key={r.roomCode}
                              data-testid={`admin-room-row-${r.roomCode}`}
                              className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#0c1512] border border-white/10 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-white truncate">
                                  {r.roomCode} · {r.teamMode ? 'Parejas 2v2' : `${r.playerCount}J`}
                                  {r.visibility === 'private' ? ' · Privada' : ''}
                                </div>
                                <div className="text-[11px] text-[#9c9488] truncate">
                                  {r.connectedPlayers}/{r.playerCount} jug · {r.anteCoins ?? 500} monedas · {r.phase}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  data-testid={`admin-spectate-room-${r.roomCode}`}
                                  onClick={() => {
                                    onSpectateRoom?.(r.roomCode);
                                    onClose();
                                  }}
                                  className="px-2.5 py-1 rounded bg-emerald-700/80 hover:bg-emerald-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>Espectar</span>
                                </button>
                                <button
                                  type="button"
                                  data-testid={`admin-close-room-${r.roomCode}`}
                                  onClick={() => handleAdminCloseRoom(r.roomCode)}
                                  className="px-2.5 py-1 rounded bg-red-900/70 hover:bg-red-800 text-red-100 text-[11px] cursor-pointer"
                                >
                                  Cerrar
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="p-4 rounded-xl bg-[#15241f] border border-white/10 space-y-3">
                      <h3 className="text-sm font-semibold text-[#f4d06f]">Gestionar Eventos</h3>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          data-testid="admin-event-name"
                          value={newTournamentName}
                          onChange={(e) => setNewTournamentName(e.target.value)}
                          placeholder="Nombre del evento"
                          className="col-span-2 px-3 py-1.5 rounded-lg bg-[#0c1512] border border-white/15 text-xs text-white"
                        />
                        <div>
                          <label className="block text-[10px] text-[#9c9488] mb-0.5">Categoría</label>
                          <select
                            data-testid="admin-event-tier"
                            value={newTournamentTier}
                            onChange={(e) => setNewTournamentTier(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0c1512] border border-white/15 text-xs text-white"
                          >
                            <option value="Bronce">Bronce</option>
                            <option value="Plata">Plata</option>
                            <option value="Oro">Oro</option>
                            <option value="Platino">Platino</option>
                            <option value="Diamante">Diamante</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#9c9488] mb-0.5">Jugadores (Cupo)</label>
                          <input
                            type="number"
                            min={2}
                            max={64}
                            data-testid="admin-event-maxplayers"
                            value={newTournamentMaxPlayers}
                            onChange={(e) =>
                              setNewTournamentMaxPlayers(
                                Math.max(2, Math.min(64, Number(e.target.value) || 2)),
                              )
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0c1512] border border-white/15 text-xs font-mono-num text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#9c9488] mb-0.5">Entrada (monedas)</label>
                          <input
                            type="number"
                            min={0}
                            step={50}
                            data-testid="admin-event-fee"
                            value={newTournamentFee}
                            onChange={(e) =>
                              setNewTournamentFee(Math.max(0, Number(e.target.value) || 0))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0c1512] border border-white/15 text-xs font-mono-num text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#9c9488] mb-0.5">Premio (monedas)</label>
                          <input
                            type="number"
                            min={0}
                            step={100}
                            data-testid="admin-event-prize"
                            value={newTournamentPrize}
                            onChange={(e) =>
                              setNewTournamentPrize(Math.max(0, Number(e.target.value) || 0))
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0c1512] border border-white/15 text-xs font-mono-num text-[#f4d06f]"
                          />
                        </div>
                        <div className="col-span-2">
                          <label className="block text-[10px] text-[#9c9488] mb-0.5">
                            Fecha y Hora de Inicio (Solo jugadores reales)
                          </label>
                          <input
                            type="datetime-local"
                            data-testid="admin-event-datetime"
                            value={newTournamentStartsAt}
                            onChange={(e) => setNewTournamentStartsAt(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#0c1512] border border-white/15 text-xs font-mono-num text-white"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        data-testid="admin-event-submit"
                        onClick={handleAdminCreateTournament}
                        className="w-full py-2 rounded-lg bg-[#d4af37] text-[#111513] font-semibold text-xs hover:bg-[#e5c24f] cursor-pointer"
                      >
                        Publicar Evento ({newTournamentMaxPlayers} jug · Premio {newTournamentPrize.toLocaleString('es-ES')})
                      </button>

                      {adminOverview?.tournaments && adminOverview.tournaments.length > 0 && (
                        <div
                          data-testid="admin-events-list"
                          className="space-y-1.5 max-h-40 overflow-y-auto salon-scroll pt-2 border-t border-white/10"
                        >
                          {adminOverview.tournaments.map((t) => (
                            <div
                              key={t.id}
                              data-testid={`admin-event-row-${t.id}`}
                              className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[#0c1512] border border-white/10 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-white truncate">{t.name}</div>
                                <div className="text-[11px] text-[#9c9488] font-mono-num">
                                  Premio {t.prizePool.toLocaleString('es-ES')} · {t.entries.length}/{t.maxPlayers} jug
                                  {t.startsAt
                                    ? ` · ${new Date(t.startsAt).toLocaleString('es-ES', {
                                        day: '2-digit',
                                        month: '2-digit',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}`
                                    : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={busy}
                                data-testid={`admin-delete-event-${t.id}`}
                                onClick={() => handleAdminDeleteTournament(t.id)}
                                className="px-2.5 py-1 rounded bg-red-950/80 hover:bg-red-900 text-red-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Quitar</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Users Management Table */}
                  <div className="rounded-xl bg-[#15241f] border border-white/10 overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-[#0c1512] text-[#9c9488] border-b border-white/10">
                        <tr>
                          <th className="py-2.5 px-3">Usuario</th>
                          <th className="py-2.5 px-3">Estado</th>
                          <th className="py-2.5 px-3 text-right">Monedas</th>
                          <th className="py-2.5 px-3 text-right">ELO</th>
                          <th className="py-2.5 px-3 text-right">Acciones Admin</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8">
                        {(adminOverview?.users || []).map((u) => {
                          const canBanTarget = u.uid !== 'admin_imperial' && u.uid !== user.uid;
                          return (
                            <tr key={u.uid} data-testid={`admin-user-row-${u.uid}`} className="hover:bg-white/5">
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-white">{u.displayName}</div>
                                <div className="text-[11px] text-[#9c9488]">{u.email}</div>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      u.role === 'admin'
                                        ? 'bg-[#d4af37]/25 text-[#f4d06f]'
                                        : 'bg-white/10 text-[#d5cec2]'
                                    }`}
                                  >
                                    {u.role.toUpperCase()}
                                  </span>
                                  {u.isBanned && (
                                    <span
                                      data-testid={`admin-user-banned-badge-${u.uid}`}
                                      className="px-2 py-0.5 rounded bg-red-900/80 text-red-100 text-[10px] font-bold"
                                    >
                                      BANEADO
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-[#f4d06f]">
                                {u.coins.toLocaleString('es-ES')}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono-num text-white">{u.elo}</td>
                              <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleAdminUpdateUser(u.uid, { coins: u.coins + 1000 })}
                                  className="px-2 py-1 rounded bg-emerald-700/60 hover:bg-emerald-600 text-white text-[11px] cursor-pointer"
                                >
                                  +1.000
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleAdminUpdateUser(u.uid, {
                                      role: u.role === 'admin' ? 'user' : 'admin',
                                    })
                                  }
                                  className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[#e6dfd3] text-[11px] cursor-pointer"
                                >
                                  {u.role === 'admin' ? 'Quitar Admin' : 'Hacer Admin'}
                                </button>
                                {canBanTarget && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    data-testid={`admin-ban-user-${u.uid}`}
                                    onClick={() =>
                                      handleAdminUpdateUser(u.uid, {
                                        isBanned: !u.isBanned,
                                        banReason: !u.isBanned
                                          ? 'Baneado por incumplimiento de normas del club'
                                          : '',
                                      })
                                    }
                                    className={`px-2 py-1 rounded text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                      u.isBanned
                                        ? 'bg-emerald-800/80 hover:bg-emerald-700 text-emerald-100'
                                        : 'bg-red-900/80 hover:bg-red-800 text-red-100'
                                    }`}
                                  >
                                    {u.isBanned ? (
                                      <>
                                        <UserCheck className="w-3 h-3" />
                                        <span>Desbanear</span>
                                      </>
                                    ) : (
                                      <>
                                        <Ban className="w-3 h-3" />
                                        <span>Banear</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
