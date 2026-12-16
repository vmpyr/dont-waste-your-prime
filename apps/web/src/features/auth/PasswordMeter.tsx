// zxcvbn strength meter. The language dictionary is loaded lazily so
// the auth bundle stays small; ZxcvbnFactory scores 0–4 with or without it.
import { useEffect, useState } from 'react';
import { ZxcvbnFactory, type OptionsType } from '@zxcvbn-ts/core';
import { useTranslation } from 'react-i18next';

let factoryPromise: Promise<ZxcvbnFactory> | null = null;

function getFactory(): Promise<ZxcvbnFactory> {
  if (!factoryPromise) {
    factoryPromise = import('@zxcvbn-ts/language-common').then((common) => {
      const options: OptionsType = {
        dictionary: { ...common.dictionary },
        graphs: common.adjacencyGraphs as OptionsType['graphs'],
      };
      return new ZxcvbnFactory(options);
    });
  }
  return factoryPromise;
}

export function PasswordMeter({ password }: { password: string }) {
  const { t } = useTranslation('auth');
  const [score, setScore] = useState(0);

  useEffect(() => {
    if (!password) return;
    let cancelled = false;
    void getFactory().then((factory) => {
      if (cancelled) return;
      setScore(factory.check(password).score);
    });
    return () => {
      cancelled = true;
    };
  }, [password]);

  const filled = password ? score + 1 : 0;
  const level = score <= 1 ? 'au-meter--weak' : score === 2 ? 'au-meter--mid' : '';
  const label = !password ? '' : score <= 1 ? t('meter.weak') : score === 2 ? t('meter.fair') : t('meter.strong');

  return (
    <div className={['au-meter', level].filter(Boolean).join(' ')}>
      <span className="au-meter__segs">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={['au-meter__seg', i < filled && 'is-fill'].filter(Boolean).join(' ')} />
        ))}
      </span>
      <span className="au-meter__label">{label}</span>
    </div>
  );
}