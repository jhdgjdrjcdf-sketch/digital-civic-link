import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ClassroomScene } from './ClassroomScene';
import type { AcademyAvatar, ClassroomSeat } from './types';
import { cancelLectureSeat, getLectureSeats, reserveLectureSeat } from '../../../lib/academy/seat-booking';
import './academy-classroom.css';

interface Props {
  supabase: SupabaseClient;
  lectureId: string;
  lectureTitle: string;
  avatar?: AcademyAvatar;
}

export function AcademyClassroom({ supabase, lectureId, lectureTitle, avatar }: Props) {
  const [seats, setSeats] = useState<ClassroomSeat[]>([]);
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null);
  const [mySeatId, setMySeatId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    const rows = await getLectureSeats(supabase, lectureId);
    setSeats(rows);
    const mine = rows.find((row) => row.reserved_by_me);
    setMySeatId(mine?.id ?? null);
  }, [supabase, lectureId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    refresh().catch((error: Error) => active && setMessage(error.message))
      .finally(() => active && setLoading(false));
    const channel = supabase.channel(`dcl-lecture-seats-${lectureId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dcl_seat_reservations', filter: `lecture_id=eq.${lectureId}` }, () => {
        refresh().catch((error: Error) => setMessage(error.message));
      }).subscribe();
    // RLS intentionally hides other learners' reservation rows; polling the sanitized RPC
    // keeps the public seat map fresh even when another learner's Realtime event is not visible.
    const pollId = window.setInterval(() => {
      refresh().catch((error: Error) => setMessage(error.message));
    }, 15000);
    return () => { active = false; window.clearInterval(pollId); void supabase.removeChannel(channel); };
  }, [supabase, lectureId, refresh]);

  const sceneSeats = useMemo(() => seats.map((seat) => ({
    ...seat,
    position_x: seat.position_x,
    position_z: seat.position_z,
  })), [seats]);
  const selectedSeat = seats.find((seat) => seat.id === selectedSeatId);

  const confirm = async () => {
    if (!selectedSeatId) return;
    setSaving(true); setMessage('');
    try {
      await reserveLectureSeat(supabase, lectureId, selectedSeatId);
      await refresh();
      setMessage('تم حجز المقعد بنجاح.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر إتمام الحجز. حدّث المقاعد وحاول مجدداً.');
      await refresh().catch(() => undefined);
    } finally { setSaving(false); }
  };

  const cancel = async () => {
    setSaving(true); setMessage('');
    try { await cancelLectureSeat(supabase, lectureId); await refresh(); setMessage('تم إلغاء الحجز.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'تعذر إلغاء الحجز.'); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="dcl-academy-panel" role="status">جارٍ تحميل القاعة والمقاعد…</div>;

  return <section className="dcl-academy-classroom" dir="rtl">
    <header className="dcl-classroom-header">
      <div><span className="dcl-eyebrow">DCL ACADEMY · VIRTUAL CLASSROOM</span><h1>{lectureTitle}</h1>
        <p>{avatar?.displayName ? `أهلاً ${avatar.displayName}، اختر مقعدك للدخول إلى المحاضرة.` : 'اختر مقعداً متاحاً لحجز مكانك في المحاضرة.'}</p>
      </div>
      <div className="dcl-seat-count">{seats.filter((s) => s.is_active).length} مقعداً</div>
    </header>
    <div className="dcl-classroom-layout">
      <div className="dcl-scene-wrap"><ClassroomScene seats={sceneSeats} selectedSeatId={selectedSeatId} onSeatSelect={setSelectedSeatId} avatar={avatar} />
        <div className="dcl-scene-caption">اسحب لتدوير القاعة · استخدم عجلة الفأرة للتقريب · انقر على مكتب لاختياره</div>
      </div>
      <aside className="dcl-seat-panel">
        <h2>حجز المقاعد</h2>
        <div className="dcl-legend"><span><i className="available"/>متاح</span><span><i className="mine"/>مقعدك</span><span><i className="taken"/>محجوز</span></div>
        <div className="dcl-seat-grid">
          {seats.map((seat) => {
            const isMine = seat.id === mySeatId;
            const reserved = Boolean((seat as ClassroomSeat & { reservation_status?: string }).reservation_status) && !isMine;
            return <button key={seat.id} type="button" className={`dcl-seat-button ${isMine ? 'mine' : reserved ? 'taken' : 'available'} ${selectedSeatId === seat.id ? 'selected' : ''}`}
              disabled={reserved || !seat.is_active} onClick={() => setSelectedSeatId(seat.id)} aria-pressed={selectedSeatId === seat.id}>
              {seat.seat_code}
            </button>;
          })}
        </div>
        {selectedSeat && <p className="dcl-selected-seat">المقعد المحدد: <strong>{selectedSeat.seat_code}</strong></p>}
        {mySeatId ? <button className="dcl-secondary-action" disabled={saving} onClick={cancel}>إلغاء حجزي</button>
          : <button className="dcl-primary-action" disabled={!selectedSeatId || saving} onClick={confirm}>{saving ? 'جارٍ الحفظ…' : 'تأكيد حجز المقعد'}</button>}
        {message && <p className="dcl-status-message" role="status">{message}</p>}
      </aside>
    </div>
  </section>;
}
