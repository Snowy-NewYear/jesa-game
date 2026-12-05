// 전 부치기 마당(눈꽃마을 3×3 맵 4번 칸)의 미니게임 「제사상 훔쳐 먹기」만 여는 진입점.
// 마을 minigames/games.js 에서 MINIGAMES.jeon = '<이 페이지 주소>' 로 iframe 연결하면,
// '한옥마을로 돌아가기'가 마을 약속대로 parent.postMessage({sv:1,type:'exit'}) 를 보낸다.
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { JesaGame } from './jesa';
import './app.css';

const inVillage = (() => {
  try {
    return window.parent !== window;
  } catch {
    return true;
  }
})();

function JesaOnly() {
  const [toast, setToast] = useState<string | null>(null);
  const handleReturnToVillage = () => {
    if (inVillage) {
      window.parent.postMessage({ sv: 1, type: 'exit' }, '*');
      return;
    }
    setToast('한옥마을은 마을 화면에서 열어 주세요');
    window.setTimeout(() => setToast(null), 1800);
  };
  return (
    <>
      <JesaGame onReturnToVillage={handleReturnToVillage} />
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
    <JesaOnly />
  </StrictMode>,
);
