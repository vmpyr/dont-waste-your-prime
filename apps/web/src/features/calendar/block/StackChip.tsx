// "+N" stack chip for hidden overflow lanes .
import { useTranslation } from 'react-i18next';

interface Props {
  count: number;
  onOpen: () => void;
}

export function StackChip({ count, onOpen }: Props) {
  const { t } = useTranslation('calendar');
  return (
    <button
      type="button"
      className="cal-stack"
      aria-label={t('month.more', { count })}
      onClick={onOpen}
    >
      +{count}
    </button>
  );
}
