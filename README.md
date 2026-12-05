# 제사상 훔쳐 먹기

눈꽃마을 3×3 맵 4번 칸(전 부치기 마당)의 미니게임이에요.
엄마가 전을 부치는 동안 제사상 음식을 몰래 먹어요. 시간은 120초예요.

- 엄마의 부채꼴 시야와 바로 옆 인기척을 피해서 먹어요.
- 점수는 음식이 놓인 방향에 따라 달라요: 북 > 동(왼쪽) > 남 > 서(오른쪽).
- 60초부터는 아빠가 들어와 과일을 깎은 뒤 한 번 채우러 와요.
- 200점을 넘기면 숨겨진 엔딩이 있어요.

플레이: https://snowy-newyear.github.io/jesa-game/

## 마을에 연결하기

마을 `minigames/games.js` 에서 `MINIGAMES.jeon = 'https://snowy-newyear.github.io/jesa-game/'` 로 iframe 연결하면,
'한옥마을로 돌아가기' 버튼이 `parent.postMessage({ sv: 1, type: 'exit' })` 를 보내요.

## 개발

```bash
npm install
npm run dev     # 개발 서버
npm test        # 테스트
npm run build   # dist/ 로 빌드
```

main 에 푸시하면 GitHub Actions 가 GitHub Pages 로 배포해요.
