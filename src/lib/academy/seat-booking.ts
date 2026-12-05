import type { SupabaseClient } from '@supabase/supabase-js';
import type { ClassroomSeat, SeatReservation } from '../../components/academy/classroom/types';

export async function getLectureSeats(supabase: SupabaseClient, lectureId: string) {
  const { data, error } = await supabase.rpc('dcl_get_lecture_seats', { p_lecture_id: lectureId });
  if (error) throw error;
  return (data ?? []) as Array<ClassroomSeat & { reservation_status: string | null; reserved_by_me: boolean }>;
}

/** Reservation is committed by PostgreSQL; client-side seat state is never authoritative. */
export async function reserveLectureSeat(supabase: SupabaseClient, lectureId: string, seatId: string) {
  const { data, error } = await supabase.rpc('dcl_reserve_lecture_seat', {
    p_lecture_id: lectureId,
    p_seat_id: seatId,
  });
  if (error) throw error;
  return data as SeatReservation;
}

export async function cancelLectureSeat(supabase: SupabaseClient, lectureId: string) {
  const { error } = await supabase.rpc('dcl_cancel_lecture_seat', { p_lecture_id: lectureId });
  if (error) throw error;
}
