# 여섯 심판

AI 여섯 곳이 심판을 보는 브랜드 땅따먹기 게임입니다. GenRank.com 개발·영상 공모전 2027 개발 트랙 출품작입니다.

같은 브랜드라도 GPT는 자주 언급하고 네이버 AI는 거의 언급하지 않을 수 있습니다. 이 차이가 그대로 게임의 전략이 됩니다.

게임: https://sonhyunho0729-art.github.io/six-judges/

## 누가 언제 왜 여나

카페, 신용카드, 항공사 같은 것을 AI에게 추천받는 사람이, 그 답을 믿기 전에 엽니다. AI 한 곳의 답만 보면 다른 AI가 무엇을 추천하는지 알 수 없습니다. 한 판을 두면 그 분야에서 답이 가장 다른 두 AI를 알려 주므로, 어디에 한 번 더 물어볼지 정할 수 있습니다.

## 규칙

1. 육각 보드 10칸에 브랜드 카드를 번갈아 놓습니다.
2. 칸과 칸 사이에는 AI 심판이 앉아 있습니다.
3. 상대 칸과 맞닿게 놓으면 그 심판이 두 브랜드를 비교합니다. 이기면 상대 칸을 가져오고, 한 심판에게라도 지면 방금 놓은 칸을 빼앗깁니다.
4. 먼저 두는 쪽은 1점을 안고 시작하고, 점수가 높은 쪽이 이깁니다. (컴퓨터끼리 둔 시뮬레이션에서 후공이 크게 유리해 넣은 규칙입니다.)

"오늘의 판"은 모두에게 같은 배치가 나오고, 자유 대국 결과를 복사하면 같은 판에 도전할 수 있는 링크가 들어갑니다. (데이터가 갱신되면 카드 구성은 달라질 수 있습니다.)

## GenRank 데이터를 쓰는 방법

- `GET /api/v2/categories/{key}/matrix?language=ko`의 AI별 `mentions ÷ trials`를 카드 능력치로 씁니다.
- 한 판은 한 분야 안에서만 진행합니다. 분야가 다르면 질문도 달라 비교할 수 없기 때문입니다.
- 카드는 AI별 언급률 차이가 큰 브랜드 14개 중에서 10장을 뽑습니다.
- 브랜드별 언급률 차이의 평균으로 답이 가장 다른 AI 한 쌍을 찾습니다. GenRank.com 순위만으로는 보이지 않는 값입니다.
- 분야 페이지(`site/ai/`)와 결과 화면에서 GenRank.com의 해당 분야, 브랜드 페이지로 연결합니다.
- 이번 기간에 측정되지 않은 AI는 심판에서 뺍니다.
- API 키는 GitHub Actions 비밀값에만 있고 브라우저로 나가지 않습니다. 게임은 저장된 데이터만 읽습니다.
- API 호출이 실패하면 지난 데이터를 그대로 쓰고, 화면에 데이터 기간을 표시합니다.

출처: GenRank.com. 언급률은 이 게임이 계산한 값이며 GenRank의 공식 순위가 아닙니다. 품질이나 판매 순위도 아닙니다.

## 실행

```
python scripts/make_demo.py      # 가상 데이터 만들기
python scripts/build_pages.py    # 저장된 데이터로 분야 페이지 다시 만들기
python -m http.server 8000       # http://localhost:8000/site/
python tests/test_fetch.py       # 수집 테스트
```

Windows에서는 `tests\run.ps1`이 모든 테스트를 동시에 실행합니다. 게임 테스트만 보려면 서버를 켠 뒤 `http://localhost:8000/tests/test.html`을 엽니다.
실제 데이터는 환경변수 `GENRANK_API_KEY`를 넣고 `python scripts/fetch_genrank.py`로 받습니다.

## 내 저장소에서 배포하기

1. 저장소를 포크하고 `scripts/build_pages.py`의 `SITE_URL`과 `site/index.html`의 주소를 바꿉니다.
2. Settings > Pages에서 Source를 GitHub Actions로 고릅니다.
3. Settings > Secrets and variables > Actions에 `GENRANK_API_KEY`를 넣습니다.
4. Actions 탭에서 "데이터 갱신과 배포"를 실행합니다. 그 뒤로는 매주 월요일과 수요일에 저절로 갱신됩니다.

## AI 도구 사용

- Claude Code (Claude Opus 5.6): 기획, 코드, 테스트, 문서 작성
- Gemini (Antigravity CLI): 초기 게임 아이디어 제안, 규칙 비평
