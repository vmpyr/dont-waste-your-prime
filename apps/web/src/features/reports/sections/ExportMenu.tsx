// Export dropdown (Markdown / JSON) triggering a file download.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalDate } from '@prime/contracts';
import { Button, Icon, Menu, Popover, type MenuItem } from '../../../ui/index.ts';
import { downloadReportExport } from '../useReports.ts';

export function ExportMenu({ weekStart }: { weekStart: LocalDate }) {
  const { t } = useTranslation('reports');
  const [open, setOpen] = useState(false);
  const items: MenuItem[] = [
    {
      id: 'md',
      icon: 'note',
      label: t('exportMarkdown'),
      onSelect: () => {
        setOpen(false);
        void downloadReportExport(weekStart, 'md');
      },
    },
    {
      id: 'json',
      icon: 'code',
      label: t('exportJSON'),
      onSelect: () => {
        setOpen(false);
        void downloadReportExport(weekStart, 'json');
      },
    },
  ];
  return (
    <Popover
      placement="bottom-end"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="secondary">
          {t('export')} <Icon name="chevron-down" />
        </Button>
      }
      content={<Menu items={items} />}
    />
  );
}
