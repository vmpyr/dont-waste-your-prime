import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Textarea } from './Textarea.tsx';
import { MarkdownView } from './MarkdownView.tsx';

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

/** Autosizing markdown textarea + Edit/Preview toggle (no toolbar). */
export function MarkdownEditor({ value, onChange, placeholder }: MarkdownEditorProps) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || preview) return;
    el.style.height = '0px';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, preview]);

  return (
    <div className="mdedit">
      <div className="mdedit__bar">
        <button
          className={['btn', 'btn--ghost', 'btn--sm', !preview && 'is-active'].filter(Boolean).join(' ')}
          onClick={() => setPreview(false)}
        >
          {t('ui.markdown.edit')}
        </button>
        <button
          className={['btn', 'btn--ghost', 'btn--sm', preview && 'is-active'].filter(Boolean).join(' ')}
          onClick={() => setPreview(true)}
        >
          {t('ui.markdown.preview')}
        </button>
      </div>
      {preview ? (
        <MarkdownView source={value} />
      ) : (
        <Textarea
          ref={ref}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          rows={3}
        />
      )}
    </div>
  );
}