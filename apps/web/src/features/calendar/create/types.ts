// Shared types for the inline-create flow.
export interface CalendarCreateBody {
  spaceId: string;
  title: string;
  startAt?: number;
  endAt?: number;
  estimateMin?: number;
}

export interface CreateTarget {
  date: string;
  fromMin: number;
  toMin: number;
}
