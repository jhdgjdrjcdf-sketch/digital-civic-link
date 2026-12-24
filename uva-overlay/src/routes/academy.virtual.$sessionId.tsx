import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { Room, RoomEvent, Track } from 'livekit-client';
import { io, type Socket } from 'socket.io-client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, AudioLines, Hand, MessageCircle, Mic, MicOff, Monitor, PhoneOff, Settings2, Users, Volume2 } from 'lucide-react';
import { toast } from 'sonner';

import { supabase } from '@/integrations/supabase/client';
import { useSession } from '@/lib/auth';
import '../../services/virtual-academy/classroom/src/classroom.css';

export const Route = createFileRoute('/academy/virtual/$sessionId')({ component: VirtualClassroomPage });

type Participant = { user_id: string; display_name: string; role: 'student' | 'instructor'; hand_raised: boolean; mic_allowed: boolean };
type SessionData = { id: string; courseId: string; title: string; status: string };
type ChatItem = { id: string; displayName: string; message: string; sentAt: string };

const apiBase = (import.meta.env.VITE_VIRTUAL_ACADEMY_API_URL || '').replace(/\/$/, '');

function VirtualClassroomPage() {
  const { sessionId } = Route.useParams();
  const navigate = useNavigate();
  const { data: appSession, isPending: authPending } = useSession();
  const containerRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<Socket | null>(null);
  const roomRef = useRef<Room | null>(null);
  const engineRef = useRef<{ dispose: () => Promise<void>; setView: (mode: string) => void; setQuality: (level: string) => void } | null>(null);
  const [sessionInfo, setSessionInfo] = useState<SessionData | null>(null);
  const [role, setRole] = useState<'student' | 'instructor'>('student');
  const [roster, setRoster] = useState<Participant[]>([]);
  const [chat, setChat] = useState<ChatItem[]>([]);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('connecting');
  const [busy, setBusy] = useState(true);
  const [micEnabled, setMicEnabled] = useState(false);
  const [canPublish, setCanPublish] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showRoster, setShowRoster] = useState(false);
  const [viewMode, setViewMode] = useState<'third-person' | 'first-person'>('third-person');
  const [engineError, setEngineError] = useState<string | null>(null);

  useEffect(() => {
    if (!appSession?.access_token || !containerRef.current) return;
    let active = true;
    let socket: Socket | null = null;
    let room: Room | null = null;
    let engine: { dispose: () => Promise<void>; setView: (mode: string) => void; setQuality: (level: string) => void } | null = null;
    const authorization = { Authorization: `Bearer ${appSession.access_token}` };

    async function start() {
      setBusy(true);
      try {
        if (!apiBase) throw new Error('VITE_VIRTUAL_ACADEMY_API_URL is not configured.');
        const response = await fetch(`${apiBase}/api/virtual-academy/sessions/${sessionId}`, { headers: authorization });
        const details = await response.json();
        if (!response.ok) throw new Error(details.error || 'Could not authorize this class.');
        if (!active) return;
        setSessionInfo(details.session);
        setRole(details.role);
        setRoster(details.roster || []);
        setCanPublish(details.role === 'instructor' || details.participant?.mic_allowed === true);

        const tokenResponse = await fetch(`${apiBase}/api/virtual-academy/sessions/${sessionId}/livekit-token`, { method: 'POST', headers: authorization });
        const tokenPayload = await tokenResponse.json();
        if (!tokenResponse.ok) throw new Error(tokenPayload.error || 'Could not authorize LiveKit audio.');

        socket = io(apiBase, {
          transports: ['websocket', 'polling'],
          // Socket.IO calls this callback for the initial handshake and every reconnect,
          // so token refresh completes before the server authentication middleware runs.
          auth: (callback) => {
            void supabase.auth.getSession().then(({ data: latest }) => {
              callback({ accessToken: latest.session?.access_token || appSession.access_token, sessionId });
            }).catch(() => callback({ accessToken: appSession.access_token, sessionId }));
          },
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelayMax: 5000,
        });
        socketRef.current = socket;
        socket.on('connect', () => setStatus('connected'));
        socket.on('session:status', (change: { status: string }) => {
          setSessionInfo((current) => current ? { ...current, status: change.status } : current);
          if (change.status === 'ended') navigate({ to: '/academy' });
        });
        socket.on('session:error', (payload: { message: string }) => toast.error(payload.message || 'Session connection was rejected.'));
        socket.on('disconnect', () => setStatus('reconnecting'));
        socket.on('connect_error', (error) => { setStatus('reconnecting'); toast.error(error.message); });
        socket.on('players:snapshot', (items: Array<{ id: string; displayName: string; role: string; handRaised?: boolean; micAllowed?: boolean }>) => {
          setRoster((items || []).map((person) => ({
            user_id: person.id, display_name: person.displayName, role: person.role as Participant['role'],
            hand_raised: Boolean(person.handRaised), mic_allowed: Boolean(person.micAllowed),
          })));
        });
        socket.on('player:joined', (person: { userId: string; displayName: string; role: string }) => {
          setRoster((current) => current.some((item) => item.user_id === person.userId) ? current : [...current, {
            user_id: person.userId, display_name: person.displayName, role: person.role as Participant['role'], hand_raised: false, mic_allowed: false,
          }]);
        });
        socket.on('player:left', (person: { userId: string }) => {
          setRoster((current) => current.filter((item) => item.user_id !== person.userId));
        });
        socket.on('chat:message', (item: ChatItem) => setChat((current) => [...current.slice(-99), item]));
        socket.on('participant:microphone-permission', (item: { userId: string; allowed: boolean }) => {
          if (item.userId === appSession.user.id) {
            setCanPublish(item.allowed);
            if (!item.allowed) {
              void roomRef.current?.localParticipant.setMicrophoneEnabled(false).then(() => setMicEnabled(false)).catch(() => setMicEnabled(false));
            }
          }
          setRoster((current) => current.map((person) => person.user_id === item.userId ? { ...person, mic_allowed: item.allowed } : person));
        });
        socket.on('participant:hand-raised', (item: { userId: string }) => setRoster((current) => current.map((person) => person.user_id === item.userId ? { ...person, hand_raised: true } : person)));

        room = new Room({ adaptiveStream: true, dynacast: true });
        roomRef.current = room;
        room.on(RoomEvent.TrackSubscribed, (track) => {
          if (track.kind !== Track.Kind.Audio || !audioRef.current) return;
          const element = track.attach();
          audioRef.current.appendChild(element);
        });
        room.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()));
        room.on(RoomEvent.Reconnecting, () => setStatus('reconnecting'));
        room.on(RoomEvent.Reconnected, () => setStatus('connected'));
        room.on(RoomEvent.Disconnected, () => {
          if (!active) return;
          setStatus('reconnecting');
          void (async () => {
            try {
              const { data: latest } = await supabase.auth.getSession();
              const freshTokenResponse = await fetch(`${apiBase}/api/virtual-academy/sessions/${sessionId}/livekit-token`, {
                method: 'POST', headers: { Authorization: `Bearer ${latest.session?.access_token || ''}` },
              });
              const freshToken = await freshTokenResponse.json();
              if (!freshTokenResponse.ok) throw new Error(freshToken.error || 'Audio session could not reconnect.');
              if (active) await room?.connect(freshToken.url, freshToken.token);
              if (active) setCanPublish(Boolean(freshToken.canPublish));
            } catch (error) {
              if (active) { setStatus('error'); toast.error(error instanceof Error ? error.message : 'Audio reconnection failed.'); }
            }
          })();
        });
        await room.connect(tokenPayload.url, tokenPayload.token);
        if (!active) return;
        setCanPublish(Boolean(tokenPayload.canPublish));

        const { mountUniversalClassroom } = await import('../../services/virtual-academy/classroom/src/engine.js');
        if (!containerRef.current || !socket) throw new Error('Classroom container is unavailable.');
        engine = await mountUniversalClassroom({
          container: containerRef.current,
          socket,
          user: { id: appSession.user.id, displayName: details.roster?.find((person: Participant) => person.user_id === appSession.user.id)?.display_name || 'Student' },
          assetBase: '/academy-assets',
          onQualityChange: () => undefined,
          onEngineError: (text: string | null) => setEngineError(text),
          onInteraction: (event: { type?: string; label?: string }) => {
            if (event?.type === 'presentation-screen') setShowChat(false);
            else toast(event?.label || 'Classroom object');
          },
        });
        engineRef.current = engine;
        setStatus('connected');
      } catch (error) {
        if (active) {
          setStatus('error');
          toast.error(error instanceof Error ? error.message : 'Could not enter this classroom.');
        }
      } finally {
        if (active) setBusy(false);
      }
    }
    void start();

    return () => {
      active = false;
      socket?.emit('participant:leave');
      socket?.disconnect();
      room?.removeAllListeners();
      void room?.disconnect();
      void engine?.dispose();
      socketRef.current = null;
      roomRef.current = null;
      engineRef.current = null;
    };
  }, [appSession?.access_token, appSession?.user.id, sessionId]);

  async function toggleMicrophone() {
    const room = roomRef.current;
    if (!room) return;
    if (!micEnabled && !canPublish) {
      toast.error('اطلب من المدرّس السماح بفتح الميكروفون أولاً.');
      return;
    }
    try {
      // Microphone permission is requested only by this explicit user action.
      await room.localParticipant.setMicrophoneEnabled(!micEnabled);
      setMicEnabled(!micEnabled);
    } catch {
      toast.error('تعذر تشغيل الميكروفون. تحقق من إذن المتصفح أو إعدادات الجهاز.');
    }
  }

  async function enableAudioPlayback() {
    try { await roomRef.current?.startAudio(); toast.success('تم تفعيل صوت المحاضرة.'); }
    catch { toast.error('اضغط على زر تشغيل الصوت مرة أخرى بعد التفاعل مع الصفحة.'); }
  }

  async function raiseHand() {
    try {
      const { data } = await supabase.auth.getSession();
      const response = await fetch(`${apiBase}/api/virtual-academy/sessions/${sessionId}/raise-hand`, {
        method: 'POST', headers: { Authorization: `Bearer ${data.session?.access_token || ''}` },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      toast.success('تم رفع اليد.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'تعذر رفع اليد.'); }
  }

  function sendMessage(event: FormEvent) {
    event.preventDefault();
    const value = message.trim();
    if (!value || value.length > 500) return;
    socketRef.current?.emit('chat:message', { message: value });
    setMessage('');
  }

  async function setParticipantMic(userId: string, allowed: boolean) {
    try {
      const { data } = await supabase.auth.getSession();
      const response = await fetch(`${apiBase}/api/virtual-academy/sessions/${sessionId}/participants/${userId}/microphone`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
        body: JSON.stringify({ allowed }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'تعذر تغيير صلاحية الميكروفون.'); }
  }

  async function changeSessionStatus(next: 'live' | 'ended') {
    try {
      const { data } = await supabase.auth.getSession();
      const response = await fetch(`${apiBase}/api/virtual-academy/sessions/${sessionId}/status`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
        body: JSON.stringify({ status: next }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setSessionInfo((current) => current ? { ...current, status: next } : current);
      if (next === 'ended') navigate({ to: '/academy' });
    } catch (error) { toast.error(error instanceof Error ? error.message : 'تعذر تحديث المحاضرة.'); }
  }

  function changeView() {
    const next = viewMode === 'third-person' ? 'first-person' : 'third-person';
    setViewMode(next);
    engineRef.current?.setView(next);
  }

  if (authPending) return <main className="uva-page"><div className="uva-loading" role="status">جارٍ التحقق من حسابك…</div></main>;
  if (!appSession) return <main className="uva-page"><section className="uva-error"><h1>يلزم تسجيل الدخول</h1><p>استخدم حساب Digital Civic Link الحالي للانضمام إلى المحاضرة.</p><Link to="/auth">تسجيل الدخول</Link></section></main>;
  if (busy) return <main className="uva-page"><div className="uva-loading" role="status">جارٍ تجهيز القاعة الافتراضية…</div></main>;
  if (status === 'error') return <main className="uva-page"><section className="uva-error"><h1>تعذر دخول القاعة</h1><p>تحقق من تسجيل الدخول وصلاحية التسجيل في الدورة ثم حاول مجدداً.</p><button onClick={() => navigate({ to: '/academy' })}>العودة إلى الأكاديمية</button></section></main>;

  return (
    <main className="uva-page" dir="rtl">
      <header className="uva-topbar">
        <button className="uva-icon-button" aria-label="العودة إلى الأكاديمية" onClick={() => navigate({ to: '/academy' })}><ArrowLeft size={20} /></button>
        <div className="uva-class-title"><strong>{sessionInfo?.title || 'Universal Virtual Academy'}</strong><span>{status === 'connected' ? 'متصل' : 'إعادة الاتصال'} · {Math.max(1, roster.length)} مشارك</span></div>
        {role === 'instructor' ? <button className="uva-primary-button" onClick={() => changeSessionStatus(sessionInfo?.status === 'live' ? 'ended' : 'live')}>{sessionInfo?.status === 'live' ? 'إنهاء المحاضرة' : 'بدء المحاضرة'}</button> : null}
      </header>

      {engineError ? <div className="uva-alert" role="alert">{engineError}</div> : null}
      <div className="uva-workspace">
        <section className="uva-scene-panel" aria-label="المشهد ثلاثي الأبعاد">
          <div ref={containerRef} className="uva-scene-host" />
          <div className="uva-scene-toolbar">
            <button onClick={changeView}><Monitor size={17} /> {viewMode === 'third-person' ? 'منظور أول' : 'منظور ثالث'}</button>
            <button onClick={() => engineRef.current?.setQuality('low')}><Settings2 size={17} /> جودة منخفضة</button>
            <button onClick={() => engineRef.current?.setQuality('medium')}>متوسطة</button>
            <button onClick={() => engineRef.current?.setQuality('high')}>عالية</button>
          </div>
        </section>
        <aside className="uva-side-panel">
          <div className="uva-controls-grid">
            <button className={micEnabled ? 'uva-control is-active' : 'uva-control'} onClick={toggleMicrophone} disabled={!canPublish && !micEnabled}><Mic size={19} /> {micEnabled ? 'كتم الميكروفون' : 'تشغيل الميكروفون'}</button>
            <button className="uva-control" onClick={enableAudioPlayback}><Volume2 size={19} /> تشغيل صوت المحاضرة</button>
            <button className="uva-control" onClick={raiseHand}><Hand size={19} /> رفع اليد</button>
            <button className="uva-control" onClick={() => setShowChat((value) => !value)}><MessageCircle size={19} /> المحادثة</button>
            <button className="uva-control" onClick={() => setShowRoster((value) => !value)}><Users size={19} /> الطلاب ({Math.max(1, roster.length)})</button>
            <button className="uva-control uva-leave" onClick={() => navigate({ to: '/academy' })}><PhoneOff size={19} /> مغادرة القاعة</button>
          </div>
          <div ref={audioRef} className="uva-audio-output" aria-label="صوت المشاركين" />
          {showRoster ? <section className="uva-panel-card"><h2>المشاركون</h2>{roster.map((person) => <div className="uva-roster-row" key={person.user_id}><span>{person.display_name}{person.hand_raised ? ' ✋' : ''}</span>{role === 'instructor' && person.role !== 'instructor' ? <button onClick={() => setParticipantMic(person.user_id, !person.mic_allowed)}>{person.mic_allowed ? <MicOff size={15} /> : <Mic size={15} />} {person.mic_allowed ? 'منع' : 'السماح'}</button> : <small>{person.mic_allowed ? 'يمكنه التحدث' : 'مستمع'}</small>}</div>)}</section> : null}
          {showChat ? <section className="uva-panel-card uva-chat-card"><h2>محادثة المحاضرة</h2><div className="uva-chat-list" aria-live="polite">{chat.map((item) => <p key={item.id}><strong>{item.displayName}</strong><span>{item.message}</span></p>)}</div><form onSubmit={sendMessage}><input value={message} onChange={(event) => setMessage(event.target.value)} maxLength={500} placeholder="اكتب رسالة…" aria-label="رسالة المحادثة" /><button type="submit">إرسال</button></form></section> : null}
          <p className="uva-hint"><AudioLines size={15} /> لا يطلب الموقع الميكروفون قبل الضغط على زر تشغيل الميكروفون.</p>
        </aside>
      </div>
      <footer className="uva-footer">Universal Virtual Academy · Digital Civic Link</footer>
    </main>
  );
}
