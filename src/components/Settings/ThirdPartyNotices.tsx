// Lizenztexte der mitgelieferten Fremdbestandteile (scripts/drittlizenzen.mjs).
// Der Text wird erst beim Aufklappen geladen und steckt als eigener Baustein im
// Bundle — so ist er auch in der iOS-App und ohne Dateizugriff lesbar.
import { useState } from 'react';
import { useTranslation } from '../../i18n';

export default function ThirdPartyNotices() {
  const { t } = useTranslation();
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const toggle = () => {
    setOpen(!open);
    if (text === null) void import('../../../THIRD_PARTY_NOTICES.txt?raw').then((m) => setText(m.default));
  };

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="bc-btn-soft text-xs"
      >
        {t('settings.about.notices', 'Third-party licences')}
      </button>
      {open && text !== null && (
        <pre
          tabIndex={0}
          aria-label={t('settings.about.notices', 'Third-party licences')}
          className="mt-3 overflow-auto whitespace-pre-wrap break-words border border-bc-border text-xs text-bc-muted"
          style={{ maxHeight: '320px', padding: '12px', borderRadius: 'var(--radius-bc-m)' }}
        >
          {text}
        </pre>
      )}
    </div>
  );
}
