// All-day lane: one cell per day with ad-chips + deadline markers .
import { AllDayChip, DeadlineMarker } from '../block/AllDayChip.tsx';
import type { AllDayItem, DayModel } from '../data.ts';

interface Props {
  days: DayModel[];
  onOpen: (type: 'task' | 'event', id: string) => void;
}

export function AllDayLane({ days, onOpen }: Props) {
  return (
    <div className="cal__allday">
      <div className="cal__gutter-cell" />
      {days.map((day) => {
        const visibleCount = day.allDay.length + day.deadlines.length;
        return (
          <div className="allday-cell" key={day.date}>
            {day.allDay.map((item) => (
              <ChipRow key={`ad-${item.id}`} item={item} onOpen={(id) => onOpen('event', id)} />
            ))}
            {day.deadlines.map((d) => (
              <DeadlineMarker
                key={`dl-${d.id}`}
                title={d.title}
                color={d.color}
                onOpen={() => onOpen('task', d.id)}
              />
            ))}
            {visibleCount > 3 && <span className="allday-cell__plus">+{visibleCount - 3}</span>}
          </div>
        );
      })}
    </div>
  );
}

function ChipRow({ item, onOpen }: { item: AllDayItem; onOpen: (id: string) => void }) {
  return (
    <AllDayChip
      title={item.title}
      icon={item.icon}
      color={item.color}
      projectColor={item.projectColor}
      done={item.done}
      onOpen={() => onOpen(item.id)}
    />
  );
}
