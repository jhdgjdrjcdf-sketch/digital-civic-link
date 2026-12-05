export type SeatStatus = 'available' | 'reserved' | 'mine';

export interface ClassroomSeat {
  id: string;
  room_id: string;
  seat_code: string;
  row_number: number;
  seat_number: number;
  position_x: number;
  position_z: number;
  is_active: boolean;
}

export interface SeatReservation {
  id: string;
  lecture_id: string;
  seat_id: string;
  user_id: string;
  status: 'reserved' | 'cancelled' | 'attended';
}

export interface AcademyAvatar {
  /** URL to a GLB model already stored in an approved public/private asset bucket. */
  modelUrl?: string | null;
  displayName?: string | null;
}

export interface ClassroomSceneProps {
  seats: ClassroomSeat[];
  selectedSeatId: string | null;
  onSeatSelect: (seatId: string) => void;
  avatar?: AcademyAvatar | undefined;
}
