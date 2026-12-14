import { BookOpen, Calendar, Check, Coins, Crown, Gift, Mail, Megaphone, Sparkles, UserCheck, UserX, Users, X } from 'lucide-react';

export interface WelcomeRewardDay {
  day: number;
  coins: number;
  label: string;
  bonusBadge: string;
}

export interface WelcomeStatus {
  claimedCount: number;
  claimedToday: boolean;
  canClaim: boolean;
  nextDay: number;
  daysRemaining: number;
  rewards: readonly WelcomeRewardDay[];
}

export function WelcomeCalendarModal({
  isOpen,
  onClose,
  status,
  onClaim,
  busy,
}: {
  isOpen: boolean;
  onClose: () => void;
  status: WelcomeStatus | null;
  onClaim: () => Promise<void>;
  busy: boolean;
}) {
  if (!isOpen || !status) return null;

  const days = status.rewards;
  const topDays = days.slice(0, 6);
  const grandDay = days[6];

  return (
    <div
      data-testid="welcome-calendar-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#060c0a]/85 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Recompensas de Bienvenida"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-2xl bg-[#19110d] border-2 border-[#d4af37]/60 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative px-5 pt-5 pb-3 bg-gradient-to-b from-[#3c2114] to-[#19110d] border-b border-[#d4af37]/30 text-center">
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar bienvenida"
            className="absolute right-3 top-3 p-2 rounded-full bg-black/35 text-[#e6dfd3] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0d1815]/90 border border-[#d4af37]/40 text-[11px] font-bold text-[#f4d06f] mb-2">
            <Calendar className="w-3.5 h-3.5" />
            <span>{status.daysRemaining} Días Restantes</span>
          </div>
          <h2 className="font-display text-2xl font-extrabold text-[#f4d06f] tracking-wide">
            BIENVENIDA
          </h2>
          <p className="text-xs text-[#dfd5c7] mt-1">
            Inicia sesión a diario para obtener todas las recompensas del Club Imperial.
          </p>
        </div>

        <div className="p-3.5 sm:p-4 space-y-3 bg-[#101c18] overflow-y-auto salon-scroll">
          <div className="grid grid-cols-3 gap-2.5">
            {topDays.map((item) => {
              const isClaimed = item.day <= status.claimedCount;
              const isCurrent = status.canClaim && item.day === status.nextDay;
              return (
                <div
                  key={item.day}
                  className={`relative p-2.5 rounded-xl border text-center flex flex-col items-center justify-between min-h-[104px] transition-colors ${
                    isCurrent
                      ? 'bg-[#213b31] border-[#f4d06f] shadow-[0_0_16px_rgba(244,208,111,0.28)]'
                      : isClaimed
                        ? 'bg-[#0b1311] border-emerald-500/40 opacity-85'
                        : 'bg-[#0d1815] border-white/10'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-black/40 text-[#e6dfd3]">
                    Día {item.day}
                  </div>
                  <div className="my-1.5 flex items-center justify-center">
                    {isClaimed ? (
                      <div className="w-8 h-8 rounded-full bg-emerald-600/25 border border-emerald-400 flex items-center justify-center text-emerald-300">
                        <Check className="w-5 h-5" />
                      </div>
                    ) : item.bonusBadge ? (
                      <Crown className="w-7 h-7 text-[#f4d06f]" />
                    ) : (
                      <Coins className="w-7 h-7 text-[#f4d06f]" />
                    )}
                  </div>
                  <div>
                    <div className="font-mono-num text-sm font-extrabold text-white">
                      {item.coins.toLocaleString('es-ES')}
                    </div>
                    {item.bonusBadge && (
                      <div className="text-[10px] font-bold text-amber-300">{item.bonusBadge}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {grandDay && (
            <div
              className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                status.canClaim && grandDay.day === status.nextDay
                  ? 'bg-[#213b31] border-[#f4d06f] shadow-[0_0_20px_rgba(244,208,111,0.3)]'
                  : grandDay.day <= status.claimedCount
                    ? 'bg-[#0b1311] border-emerald-500/40'
                    : 'bg-gradient-to-r from-[#0e2620] to-[#17332a] border-[#d4af37]/35'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-[#d4af37]/15 border border-[#d4af37]/50 flex items-center justify-center text-[#f4d06f]">
                  {grandDay.day <= status.claimedCount ? (
                    <Check className="w-6 h-6 text-emerald-300" />
                  ) : (
                    <Gift className="w-6 h-6" />
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase text-[#f4d06f]">
                    Día 7 · Gran Premio
                  </div>
                  <div className="font-mono-num text-xl font-extrabold text-white">
                    {grandDay.coins.toLocaleString('es-ES')} monedas
                  </div>
                </div>
              </div>
              <Sparkles className="w-5 h-5 text-[#f4d06f] shrink-0" />
            </div>
          )}

          <button
            type="button"
            data-testid="claim-welcome-btn"
            disabled={!status.canClaim || busy}
            onClick={onClaim}
            className="w-full py-3 rounded-xl bg-[#d4af37] hover:bg-[#e5c24f] disabled:bg-white/10 disabled:text-[#9c9488] text-[#111513] font-bold text-sm transition-colors cursor-pointer"
          >
            {busy
              ? 'Reclamando...'
              : status.canClaim
                ? `Reclamar Día ${status.nextDay}`
                : 'Recompensa de hoy reclamada · Vuelve mañana'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function DominicanRulesModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!isOpen) return null;

  return (
    <div
      data-testid="rules-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#060c0a]/85 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Reglas Dominicanas de Dominó"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-2xl bg-[#101c18] border border-[#d4af37]/45 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 bg-[#0c1512] border-b border-white/10">
          <div className="flex items-center gap-2 text-[#f4d06f] font-semibold">
            <BookOpen className="w-4 h-4" />
            <span>Reglas Dominicanas del Club</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar reglas"
            className="p-1.5 rounded-lg text-[#c7c0b3] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 sm:p-5 space-y-3 text-xs text-[#d5cec2] leading-relaxed overflow-y-auto salon-scroll">
          <div className="p-3 rounded-xl bg-[#15241f] border border-white/10">
            <div className="font-bold text-[#f4d06f] mb-1">1. Salida y Sentido de Juego</div>
            <p>
              Abre el jugador que tenga el <strong className="text-white">Doble 6 (6-6)</strong>. Los turnos corren en sentido antihorario (<strong className="text-white">jugada a la derecha</strong>: Abajo → Derecha → Arriba → Izquierda).
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#15241f] border border-white/10">
            <div className="font-bold text-[#f4d06f] mb-1">2. Pase Corrido (+30 puntos)</div>
            <p>
              Si colocas una ficha y haces pasar a todos los demás jugadores de la mesa hasta volver a tu turno, recibes automáticamente un bono de <strong className="text-emerald-300">+30 puntos</strong>.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-[#15241f] border border-white/10">
            <div className="font-bold text-[#f4d06f] mb-1">3. Capicúa, Tranca y Metas</div>
            <p>
              Cerrar la ronda con una ficha que encaja en ambos extremos otorga <strong className="text-emerald-300">+25 puntos</strong> de Capicúa. En tranca gana quien tenga menos puntos en mano. El primero en alcanzar <strong className="text-white">100, 200 o 500 pts</strong> gana el pozo.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-[#d4af37] text-[#111513] font-bold text-xs hover:bg-[#e5c24f] cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}

export interface InboxFriendRequest {
  uid: string;
  username?: string | null;
  displayName: string;
  avatarUrl: string;
  level: number;
  rankTier: string;
}

export interface InboxRoomInvite {
  id: string;
  roomCode: string;
  fromName: string;
  fromUid: string;
  createdAt: number;
}

export interface ClubNewsItem {
  id: number;
  title: string;
  body: string;
  authorUid: string;
  authorName: string;
  createdAt: string;
}

export function InboxModal({
  isOpen,
  onClose,
  incomingRequests,
  roomInvites,
  clubNews = [],
  onRespondFriend,
  onAcceptRoomInvite,
  onDismissInvite,
}: {
  isOpen: boolean;
  onClose: () => void;
  incomingRequests: InboxFriendRequest[];
  roomInvites: InboxRoomInvite[];
  clubNews?: ClubNewsItem[];
  onRespondFriend: (requesterUid: string, action: 'accept' | 'decline') => Promise<void>;
  onAcceptRoomInvite: (invite: InboxRoomInvite) => void;
  onDismissInvite: (inviteId: string) => void;
}) {
  if (!isOpen) return null;

  return (
    <div
      data-testid="inbox-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#060c0a]/85 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Buzón y Noticias del Club"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[92dvh] flex flex-col rounded-2xl bg-[#101c18] border border-[#d4af37]/45 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="shrink-0 flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 bg-[#0c1512] border-b border-white/10">
          <div className="flex items-center gap-2 text-[#f4d06f] font-semibold">
            <Mail className="w-4 h-4" />
            <span>Buzón y Noticias del Club</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buzón"
            className="p-1.5 rounded-lg text-[#c7c0b3] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 sm:p-4 flex-1 min-h-0 overflow-y-auto salon-scroll space-y-4">
          <div className="space-y-2" data-testid="inbox-news-list">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#f4d06f] uppercase tracking-wider">
              <Megaphone className="w-3.5 h-3.5" />
              <span>Noticias del Administrador ({clubNews.length})</span>
            </div>
            {clubNews.length === 0 ? (
              <div className="py-3 px-3 rounded-xl bg-[#15241f] border border-white/10 text-xs text-[#9c9488]">
                No hay comunicados oficiales publicados por ahora.
              </div>
            ) : (
              clubNews.map((item) => (
                <div
                  key={item.id}
                  data-testid={`inbox-news-item-${item.id}`}
                  className="p-3 rounded-xl bg-gradient-to-br from-[#1d2e26] to-[#111d19] border border-[#d4af37]/35 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold text-white">{item.title}</div>
                    <span className="text-[10px] text-[#f4d06f] font-semibold shrink-0">
                      {new Date(item.createdAt).toLocaleDateString('es-ES', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-[#d5cec2] leading-relaxed whitespace-pre-line">
                    {item.body}
                  </p>
                  <div className="text-[10px] text-emerald-300 font-medium">
                    Por {item.authorName}
                  </div>
                </div>
              ))
            )}
          </div>

          {roomInvites.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#f4d06f] uppercase tracking-wider">
                Invitaciones a Mesa
              </div>
              {roomInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="p-3 rounded-xl bg-[#15241f] border border-emerald-400/35 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {inv.fromName} te invitó a la mesa{' '}
                      <span className="font-mono-num text-[#f4d06f]">{inv.roomCode}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAcceptRoomInvite(inv)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Entrar
                    </button>
                    <button
                      type="button"
                      onClick={() => onDismissInvite(inv.id)}
                      className="p-1.5 rounded-lg bg-white/10 text-[#c7c0b3] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-bold text-[#f4d06f] uppercase tracking-wider">
              Solicitudes de Amistad ({incomingRequests.length})
            </div>
            {incomingRequests.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#9c9488]">
                No tienes solicitudes pendientes. Busca jugadores en la pestaña Social.
              </div>
            ) : (
              incomingRequests.map((req) => (
                <div
                  key={req.uid}
                  className="p-3 rounded-xl bg-[#15241f] border border-white/10 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {req.avatarUrl ? (
                      <img
                        src={req.avatarUrl}
                        alt={req.displayName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover border border-[#d4af37]/60 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-[#0c1512] border border-[#d4af37]/40 flex items-center justify-center text-xs font-bold text-[#f4d06f] shrink-0">
                        {req.displayName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{req.displayName}</div>
                      <div className="text-[11px] text-[#9c9488]">
                        {req.rankTier} · Nv.{req.level}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRespondFriend(req.uid, 'accept')}
                      className="p-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                      title="Aceptar"
                    >
                      <UserCheck className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRespondFriend(req.uid, 'decline')}
                      className="p-2 rounded-lg bg-white/10 hover:bg-red-900/70 text-[#e6dfd3] cursor-pointer"
                      title="Rechazar"
                    >
                      <UserX className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
