// 「엄마 몰래 전 집어먹기」만 단독으로 여는 진입점 (친구에게 보내는 링크용). 메뉴가 있는 전체 앱은 main.tsx.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { JeonGame } from './jeon';
import './app.css';

// 눈꽃마을 iframe 안에서 열렸으면 '마을로 돌아가기'가 마을 약속대로 parent.postMessage({sv:1,type:'exit'}) 를 보낸다.
const inVillage = (() => {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
})();

function JeonOnly() {
  const [toast, setToast] = useState<string | null>(null);
  const handleReturnToVillage = () => {
    // 마을이 받으면 게임 창이 닫히고, 마을이 아니면(단독 페이지) 안내만 뜬다
    if (inVillage) window.parent.postMessage({ sv: 1, type: 'exit' }, '*');
    setToast('마을은 마을 화면에서 열어 주세요');
    window.setTimeout(() => setToast(null), 1800);
  };
  return (
    <>
      <JeonGame onReturnToVillage={handleReturnToVillage} />
      {toast && (
        <div className="app-toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <JeonOnly />
  </StrictMode>,
);
