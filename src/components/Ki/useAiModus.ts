import { useEffect, useState } from 'react';
import { AI_MODUS_EVENT, getAiModus, setAiModus, type AiModus } from '../../lib/aiModus';

export function useAiModus(): [AiModus, (m: AiModus) => void] {
  const [m, setM] = useState<AiModus>(getAiModus);
  useEffect(() => {
    const neu = () => setM(getAiModus());
    window.addEventListener(AI_MODUS_EVENT, neu);
    return () => window.removeEventListener(AI_MODUS_EVENT, neu);
  }, []);
  return [m, setAiModus];
}
