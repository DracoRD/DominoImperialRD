import { useEffect, useRef, useState } from 'react';
import { Globe, Lock, MessageCircle, Send, UserPlus, X } from 'lucide-react';

export interface ChatMessageItem {
  id: number;
  channelType: string;
  senderUid: string;
  senderName: string;
  senderAvatar: string;
  senderLevel: number;
  recipientUid?: string | null;
  text: string;
  createdAt: string;
}

export interface ChatConversationItem {
  uid: string;
  username?: string | null;
  displayName: string;
  avatarUrl: string;
  level: number;
  rankTier: string;
  isOnline: boolean;
  lastMessage: string;
  lastSenderUid: string;
  lastMessageAt: string;
}

export interface FriendQuickItem {
  uid: string;
  displayName: string;
  avatarUrl: string;
  level: number;
  rankTier: string;
  isOnline?: boolean;
}

export default function ChatHubModal({
  isOpen,
  onClose,
  idToken,
  myUid,
  initialTab,
  initialPeer,
  friends,
  globalMessages,
  privateMessagesByPeer,
  onGlobalMessageSent,
  onPrivateMessagesLoaded,
  onPrivateMessageSent,
  onInspectPlayer,
}: {
  isOpen: boolean;
  onClose: () => void;
  idToken: string | null;
  myUid: string;
  initialTab: 'global' | 'private';
  initialPeer: FriendQuickItem | null;
  friends: FriendQuickItem[];
  globalMessages: ChatMessageItem[];
  privateMessagesByPeer: Record<string, ChatMessageItem[]>;
  onGlobalMessageSent: (msg: ChatMessageItem) => void;
  onPrivateMessagesLoaded: (peerUid: string, msgs: ChatMessageItem[]) => void;
  onPrivateMessageSent: (peerUid: string, msg: ChatMessageItem) => void;
  onInspectPlayer: (base: {
    uid: string;
    displayName: string;
    avatarUrl?: string;
    elo: number;
    rankTier: string;
    level: number;
  }) => void;
}) {
  const [tab, setTab] = useState<'global' | 'private'>(initialTab);
  const [conversations, setConversations] = useState<ChatConversationItem[]>([]);
  const [selectedPeer, setSelectedPeer] = useState<FriendQuickItem | null>(initialPeer);
  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const onPrivateMessagesLoadedRef = useRef(onPrivateMessagesLoaded);
  onPrivateMessagesLoadedRef.current = onPrivateMessagesLoaded;

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    if (initialPeer) {
      setSelectedPeer(initialPeer);
    }
  }, [isOpen, initialTab, initialPeer]);

  useEffect(() => {
    if (!isOpen || !idToken) return;
    let cancelled = false;
    async function loadConversations() {
      try {
        const res = await fetch('/api/chat/conversations', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = await res.json();
        if (!cancelled && res.ok && Array.isArray(data.conversations)) {
          setConversations(data.conversations);
          if (!selectedPeer && data.conversations.length > 0) {
            setSelectedPeer(data.conversations[0]);
          }
        }
      } catch {
        // ignore transient
      }
    }
    loadConversations();
    return () => {
      cancelled = true;
    };
  }, [isOpen, idToken]);

  useEffect(() => {
    if (!isOpen || !idToken || tab !== 'private' || !selectedPeer) return;
    const peerUid = selectedPeer.uid;
    let cancelled = false;
    async function loadThread() {
      try {
        const res = await fetch(`/api/chat/private/${encodeURIComponent(peerUid)}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        const data = await res.json();
        if (!cancelled && res.ok && Array.isArray(data.messages)) {
          onPrivateMessagesLoadedRef.current(peerUid, data.messages);
        }
      } catch {
        // ignore
      }
    }
    loadThread();
    return () => {
      cancelled = true;
    };
  }, [isOpen, idToken, tab, selectedPeer]);

  useEffect(() => {
    if (!isOpen) return;
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOpen, tab, globalMessages.length, selectedPeer?.uid, privateMessagesByPeer]);

  if (!isOpen) return null;

  const activeMessages =
    tab === 'global'
      ? globalMessages
      : selectedPeer
        ? privateMessagesByPeer[selectedPeer.uid] || []
        : [];

  // Merge existing conversations + friends without duplicates
  const peerOptions: FriendQuickItem[] = [];
  const seen = new Set<string>();
  if (selectedPeer && !seen.has(selectedPeer.uid)) {
    seen.add(selectedPeer.uid);
    peerOptions.push(selectedPeer);
  }
  for (const c of conversations) {
    if (!seen.has(c.uid)) {
      seen.add(c.uid);
      peerOptions.push(c);
    }
  }
  for (const f of friends) {
    if (!seen.has(f.uid)) {
      seen.add(f.uid);
      peerOptions.push(f);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!idToken || !composerText.trim() || sending) return;
    if (tab === 'private' && !selectedPeer) {
      setErrorMsg('Selecciona un amigo o jugador para chatear en privado.');
      return;
    }

    setSending(true);
    setErrorMsg(null);
    try {
      const url =
        tab === 'global'
          ? '/api/chat/global'
          : `/api/chat/private/${encodeURIComponent(selectedPeer!.uid)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ text: composerText.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.message) {
        setErrorMsg(data.error || 'No se pudo enviar el mensaje.');
        return;
      }
      setComposerText('');
      if (tab === 'global') {
        onGlobalMessageSent(data.message);
      } else {
        onPrivateMessageSent(selectedPeer!.uid, data.message);
      }
    } catch {
      setErrorMsg('Error de conexión al enviar mensaje.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      data-testid="chat-hub-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-[#060c0a]/82 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Centro de Chats"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl h-[88dvh] sm:h-[78dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#101c18] border border-[#d4af37]/45 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-3 sm:px-5 py-3 bg-[#0c1512] border-b border-white/10">
          <div className="flex items-center gap-1.5 text-[#f4d06f] font-semibold text-sm sm:text-base min-w-0">
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span className="truncate">Chats</span>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#070e0c] border border-white/10">
            <button
              type="button"
              data-testid="chat-tab-global"
              onClick={() => setTab('global')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'global'
                  ? 'bg-[#d4af37] text-[#111513]'
                  : 'text-[#c7c0b3] hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Global</span>
            </button>
            <button
              type="button"
              data-testid="chat-tab-private"
              onClick={() => setTab('private')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                tab === 'private'
                  ? 'bg-[#d4af37] text-[#111513]'
                  : 'text-[#c7c0b3] hover:text-white'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Privado</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar chats"
            className="p-2 rounded-lg text-[#c7c0b3] hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Private Peer Selector Strip */}
        {tab === 'private' && (
          <div className="px-4 py-2.5 bg-[#0d1714] border-b border-white/10 flex items-center gap-2 overflow-x-auto salon-scroll">
            {peerOptions.length === 0 ? (
              <div className="text-xs text-[#9c9488] flex items-center gap-1.5 py-1">
                <UserPlus className="w-3.5 h-3.5 text-[#f4d06f]" />
                <span>Agrega amigos o abre el perfil de un jugador en Social para chatear en privado.</span>
              </div>
            ) : (
              peerOptions.map((peer) => {
                const active = selectedPeer?.uid === peer.uid;
                return (
                  <button
                    key={peer.uid}
                    type="button"
                    onClick={() => setSelectedPeer(peer)}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#d4af37]/20 border-[#f4d06f] text-[#f4d06f]'
                        : 'bg-[#09120f] border-white/10 text-[#d5cec2] hover:border-white/25'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        peer.isOnline ? 'bg-emerald-400' : 'bg-white/25'
                      }`}
                    />
                    <span>{peer.displayName}</span>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* Messages Feed */}
        <div className="flex-1 overflow-y-auto salon-scroll p-4 space-y-3 bg-[#0a1310]">
          {tab === 'private' && !selectedPeer ? (
            <div className="h-full flex items-center justify-center text-center text-xs text-[#9c9488] px-6">
              Selecciona una conversación arriba o entra a Social → Jugadores y toca "Mensaje" en cualquier perfil.
            </div>
          ) : activeMessages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center text-xs text-[#9c9488] px-6">
              {tab === 'global'
                ? 'Aún no hay mensajes en el chat global. ¡Saluda al club!'
                : `Inicia una conversación privada con ${selectedPeer?.displayName}.`}
            </div>
          ) : (
            activeMessages.map((m) => {
              const isMine = m.senderUid === myUid;
              const timeStr = new Date(m.createdAt).toLocaleTimeString('es-ES', {
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <div
                  key={m.id}
                  className={`flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  {!isMine && (
                    <button
                      type="button"
                      onClick={() =>
                        onInspectPlayer({
                          uid: m.senderUid,
                          displayName: m.senderName,
                          avatarUrl: m.senderAvatar,
                          elo: 1000,
                          rankTier: 'Club',
                          level: m.senderLevel,
                        })
                      }
                      className="shrink-0 cursor-pointer"
                      title={`Ver perfil de ${m.senderName}`}
                    >
                      {m.senderAvatar ? (
                        <img
                          src={m.senderAvatar}
                          alt={m.senderName}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-full object-cover border border-[#d4af37]/50"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-[#152620] border border-[#d4af37]/40 flex items-center justify-center text-[10px] font-bold text-[#f4d06f]">
                          {m.senderName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </button>
                  )}

                  <div
                    className={`max-w-[78%] px-3.5 py-2 rounded-2xl text-xs space-y-0.5 ${
                      isMine
                        ? 'bg-emerald-800/85 border border-emerald-400/35 text-white rounded-br-sm'
                        : 'bg-[#15241f] border border-white/10 text-[#f5efe6] rounded-bl-sm'
                    }`}
                  >
                    {!isMine && (
                      <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#f4d06f]">
                        <span>{m.senderName}</span>
                        <span className="text-[#9c9488] font-normal">Nv.{m.senderLevel}</span>
                      </div>
                    )}
                    <div className="leading-relaxed break-words">{m.text}</div>
                    <div className="text-[10px] text-white/50 text-right tabular-nums">{timeStr}</div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={feedEndRef} />
        </div>

        {errorMsg && (
          <div className="px-4 py-2 bg-red-950/80 border-t border-red-400/35 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="shrink-0 p-2.5 sm:p-3 pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:pb-3 bg-[#0c1512] border-t border-white/10 flex items-center gap-2"
        >
          <input
            type="text"
            data-testid="chat-input"
            value={composerText}
            onChange={(e) => setComposerText(e.target.value)}
            placeholder={
              tab === 'global'
                ? 'Escribe un mensaje en el chat global...'
                : selectedPeer
                  ? `Mensaje privado para ${selectedPeer.displayName}...`
                  : 'Elige un jugador primero...'
            }
            disabled={tab === 'private' && !selectedPeer}
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#070e0c] border border-white/15 text-xs sm:text-sm text-white placeholder-[#7f786b] focus:outline-none focus:border-[#d4af37] disabled:opacity-50"
          />
          <button
            type="submit"
            data-testid="chat-send-btn"
            disabled={sending || !composerText.trim() || (tab === 'private' && !selectedPeer)}
            className="px-4 py-2.5 rounded-xl bg-[#d4af37] hover:bg-[#e5c24f] disabled:opacity-45 text-[#111513] font-bold text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Enviar</span>
          </button>
        </form>
      </div>
    </div>
  );
}
